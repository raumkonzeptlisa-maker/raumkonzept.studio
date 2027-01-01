import { execFileSync } from 'node:child_process';
import { createHmac } from 'node:crypto';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { expect } from '@playwright/test';

export const SERVER_FOLDER = path.join(import.meta.dirname, '.daten');

/** Führt einen Befehl auf dem Server aus, wie es die Anleitung beschreibt. */
export function command(...args: string[]): string {
  return execFileSync(
    process.execPath,
    [
      `--env-file=${path.join(SERVER_FOLDER, 'umgebung.env')}`,
      '--import',
      'tsx',
      'src/cli.ts',
      ...args,
    ],
    { cwd: path.join(import.meta.dirname, '../../apps/server'), encoding: 'utf8' },
  );
}

export const linkIn = (text: string) => /#\/(?:einladung|passwort)\/\S+/.exec(text)?.[0] ?? '';

/** Wartet auf die E-Mail mit diesem Betreff und liefert den Link darin. */
export async function mailedLink(to: string, subject: string): Promise<string> {
  const folder = path.join(SERVER_FOLDER, 'post');
  let link = '';
  await expect
    .poll(() => {
      // Den Ordner gibt es erst ab der ersten E-Mail. Ein Fehler hier würde das Warten abbrechen.
      if (!existsSync(folder)) return '';
      const mail = readdirSync(folder)
        .sort()
        .map((file) => readFileSync(path.join(folder, file), 'utf8'))
        .filter((text) => text.startsWith(`An: ${to}\nBetreff: ${subject}`))
        .at(-1);
      return (link = linkIn(mail ?? ''));
    })
    .not.toBe('');
  return link;
}

/** Der Code, den eine Authenticator-App zu diesem Schlüssel gerade anzeigt (RFC 6238). */
export function totp(secret: string): string {
  const bits = [...secret]
    .map((char) => 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567'.indexOf(char).toString(2).padStart(5, '0'))
    .join('');
  const key = Buffer.from((bits.match(/.{8}/g) ?? []).map((byte) => parseInt(byte, 2)));
  const counter = Buffer.alloc(8);
  counter.writeBigUInt64BE(BigInt(Math.floor(Date.now() / 30_000)));
  const hash = createHmac('sha1', key).update(counter).digest();
  const offset = (hash.at(-1) ?? 0) & 15;
  return String((hash.readUInt32BE(offset) & 0x7fffffff) % 1_000_000).padStart(6, '0');
}
