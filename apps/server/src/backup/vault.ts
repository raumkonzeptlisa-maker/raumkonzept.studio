import { createCipheriv, createDecipheriv, createHmac, hkdfSync, randomBytes } from 'node:crypto';
import { createReadStream, createWriteStream } from 'node:fs';
import { mkdir, open, rename, rm } from 'node:fs/promises';
import path from 'node:path';
import { pipeline as chain, type Readable } from 'node:stream';
import { pipeline } from 'node:stream/promises';

const MAGIC = Buffer.from('ISTUDIO-SICHERUNG-1\n');
const IV = 12;
const TAG = 16;
const START = MAGIC.length + IV;

export class DamagedBackupError extends Error {
  constructor(name: string, options?: ErrorOptions) {
    super(`${name} ist beschädigt, oder der Schlüssel passt nicht.`, options);
  }
}

/**
 * Verschlüsselte Dateien (AES-256-GCM). Der Name geht in die Prüfung ein, vertauschte Dateien
 * fallen damit auf.
 */
export class Vault {
  private readonly key: Buffer;
  private readonly nameKey: Buffer;

  constructor(secret: string) {
    const derive = (use: string) =>
      Buffer.from(hkdfSync('sha256', Buffer.from(secret, 'hex'), '', `istudio-backup-${use}`, 32));
    this.key = derive('inhalt');
    this.nameKey = derive('name');
  }

  /** Ein Name, der ohne den Schlüssel nichts verrät. */
  nameFor(text: string): string {
    return createHmac('sha256', this.nameKey).update(text).digest('hex');
  }

  /** Schreibt daneben und benennt erst um, wenn alles auf der Platte ist. */
  async write(file: string, source: Iterable<Uint8Array> | AsyncIterable<Uint8Array>) {
    await mkdir(path.dirname(file), { recursive: true, mode: 0o700 });
    const temporary = `${file}.${randomBytes(6).toString('hex')}.teil`;
    const iv = randomBytes(IV);
    const cipher = createCipheriv('aes-256-gcm', this.key, iv).setAAD(aadOf(file));
    async function* content() {
      yield Buffer.concat([MAGIC, iv]);
      for await (const part of source) yield cipher.update(part);
      yield Buffer.concat([cipher.final(), cipher.getAuthTag()]);
    }
    try {
      await pipeline(
        content,
        createWriteStream(temporary, { flags: 'wx', mode: 0o600, flush: true }),
      );
      await rename(temporary, file);
    } catch (error) {
      await rm(temporary, { force: true });
      throw error;
    }
  }

  /**
   * Liefert den Inhalt fortlaufend. Erst wenn der Strom ohne Fehler endet, ist er geprüft. Wer
   * vorher etwas übernimmt, muss es dann noch zurücknehmen können.
   */
  async read(file: string): Promise<Readable> {
    const name = path.basename(file);
    const handle = await open(file, 'r');
    let size: number;
    const head = Buffer.alloc(START);
    const tag = Buffer.alloc(TAG);
    try {
      size = (await handle.stat()).size;
      if (size < START + TAG) throw new DamagedBackupError(name);
      await handle.read(head, 0, START, 0);
      await handle.read(tag, 0, TAG, size - TAG);
    } finally {
      await handle.close();
    }
    if (!head.subarray(0, MAGIC.length).equals(MAGIC)) throw new DamagedBackupError(name);
    const decipher = createDecipheriv('aes-256-gcm', this.key, head.subarray(MAGIC.length), {
      authTagLength: TAG,
    })
      .setAAD(aadOf(file))
      .setAuthTag(tag);
    // `end` zählt mit. Bei leerem Inhalt läge es vor dem Anfang.
    if (size === START + TAG) return chain(emptyStream, decipher, () => undefined);
    return chain(
      createReadStream(file, { start: START, end: size - TAG - 1 }),
      decipher,
      () => undefined,
    );
  }

  async readAll(file: string): Promise<Buffer> {
    const parts: Buffer[] = [];
    try {
      for await (const part of await this.read(file)) parts.push(part as Buffer);
    } catch (error) {
      if (error instanceof DamagedBackupError || isMissing(error)) throw error;
      throw new DamagedBackupError(path.basename(file), { cause: error });
    }
    return Buffer.concat(parts);
  }
}

async function* emptyStream(): AsyncGenerator<Buffer> {}

const aadOf = (file: string) => Buffer.from(path.basename(file));

export const isMissing = (error: unknown): boolean =>
  (error as NodeJS.ErrnoException | undefined)?.code === 'ENOENT';
