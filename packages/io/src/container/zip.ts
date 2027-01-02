import { deflateSync, ZipPassThrough } from 'fflate';

export interface ZipEntry {
  name: string;
  content: Blob | Uint8Array<ArrayBuffer>;
  /** Fotos und PDF-Dateien sind schon verpackt, ein zweites Mal kostet nur Zeit. */
  compress: boolean;
}

/** 1. Januar 1980: Die Zeiten stehen im Manifest, hier müssen sie nur gültig sein. */
const DATE = 0x0021;
/** Bit 11: Die Namen sind UTF-8. */
const UTF8 = 0x0800;
const VERSION = 20;

/**
 * Schreibt ein ZIP-Archiv und hält dabei nur die Datei im Speicher, die gerade an der Reihe ist.
 * `zipSync` bräuchte das Doppelte der ganzen Datei am Stück. Gelesen wird weiter mit fflate.
 */
export async function writeZip(entries: readonly ZipEntry[]): Promise<Blob> {
  const parts: Blob[] = [];
  const directory: Uint8Array<ArrayBuffer>[] = [];
  let offset = 0;
  for (const { name, content, compress } of entries) {
    const raw = content instanceof Blob ? new Uint8Array(await content.arrayBuffer()) : content;
    const data = compress ? (deflateSync(raw) as Uint8Array<ArrayBuffer>) : raw;
    const encoded = new TextEncoder().encode(name);
    const common = [
      u16(VERSION),
      u16(UTF8),
      u16(compress ? 8 : 0),
      u16(0),
      u16(DATE),
      u32(crc32(raw)),
      u32(data.length),
      u32(raw.length),
      u16(encoded.length),
      u16(0),
    ];
    const header = join([u32(0x04034b50), ...common, encoded]);
    // Der Browser darf diese Teile auslagern, der Arbeitsspeicher ist danach wieder frei.
    parts.push(new Blob([header, data]));
    directory.push(
      join([u32(0x02014b50), u16(VERSION), ...common, u16(0), u16(0), u16(0), u32(0), u32(offset)]),
      encoded,
    );
    offset += header.length + data.length;
  }
  const central = join(directory);
  const count = u16(entries.length);
  const end = [u32(0x06054b50), u16(0), u16(0), count, count, u32(central.length), u32(offset)];
  return new Blob([...parts, central, join([...end, u16(0)])], { type: 'application/zip' });
}

function crc32(bytes: Uint8Array): number {
  const sum = new ZipPassThrough('');
  sum.ondata = () => undefined;
  sum.push(bytes, true);
  return sum.crc;
}

const number = (value: number, length: 2 | 4): Uint8Array<ArrayBuffer> =>
  Uint8Array.from({ length }, (_, index) => (value >>> (8 * index)) & 0xff);
const u16 = (value: number) => number(value, 2);
const u32 = (value: number) => number(value, 4);

function join(parts: readonly Uint8Array<ArrayBuffer>[]): Uint8Array<ArrayBuffer> {
  const all = new Uint8Array(parts.reduce((sum, part) => sum + part.length, 0));
  let at = 0;
  for (const part of parts) {
    all.set(part, at);
    at += part.length;
  }
  return all;
}
