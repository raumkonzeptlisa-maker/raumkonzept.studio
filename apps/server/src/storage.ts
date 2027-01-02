import { randomUUID } from 'node:crypto';
import { createReadStream } from 'node:fs';
import { mkdir, open, readFile, rename, rm } from 'node:fs/promises';
import path from 'node:path';
import type { Readable } from 'node:stream';

/** Inhalte nach Studio und Fingerabdruck. Bewusst schmal, damit ein S3-Speicher sie erfüllen kann. */
export abstract class ContentStorage {
  abstract put(orgId: string, sha256: string, content: Uint8Array): Promise<void>;
  abstract read(orgId: string, sha256: string): Promise<Uint8Array>;
  abstract stream(orgId: string, sha256: string): Readable;
  /** Was es nicht gibt, gilt als entfernt. */
  abstract remove(orgId: string, sha256: string): Promise<void>;
  abstract removeOrg(orgId: string): Promise<void>;
}

export class FolderStorage extends ContentStorage {
  constructor(private readonly folder: string) {
    super();
  }

  /** Schreibt daneben und benennt dann um. Ein Abbruch hinterlässt nie einen halben Inhalt. */
  async put(orgId: string, sha256: string, content: Uint8Array): Promise<void> {
    const target = this.pathOf(orgId, sha256);
    await mkdir(path.dirname(target), { recursive: true, mode: 0o700 });
    const temporary = `${target}.${randomUUID()}.teil`;
    try {
      const file = await open(temporary, 'wx', 0o600);
      try {
        await file.writeFile(content);
        await file.sync();
      } finally {
        await file.close();
      }
      await rename(temporary, target);
    } catch (error) {
      await rm(temporary, { force: true });
      throw error;
    }
  }

  read(orgId: string, sha256: string): Promise<Uint8Array> {
    return readFile(this.pathOf(orgId, sha256));
  }

  stream(orgId: string, sha256: string): Readable {
    return createReadStream(this.pathOf(orgId, sha256));
  }

  remove(orgId: string, sha256: string): Promise<void> {
    return rm(this.pathOf(orgId, sha256), { force: true });
  }

  removeOrg(orgId: string): Promise<void> {
    return rm(path.join(this.folder, checked(orgId, /^[0-9a-f-]{36}$/)), {
      recursive: true,
      force: true,
    });
  }

  private pathOf(orgId: string, sha256: string): string {
    const name = checked(sha256, /^[0-9a-f]{64}$/);
    return path.join(this.folder, checked(orgId, /^[0-9a-f-]{36}$/), name.slice(0, 2), name);
  }
}

/** Letzte Schranke vor dem Dateisystem. Die Adressen sind an dieser Stelle schon geprüft. */
function checked(value: string, form: RegExp): string {
  if (!form.test(value)) throw new Error('Unzulässiger Name für den Dateispeicher.');
  return value;
}
