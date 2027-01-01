import { openDocument, type OpenResult, type ProjectDocument } from '@interior-studio/core';
import { strFromU8, strToU8, unzipSync, zipSync } from 'fflate';
import * as z from 'zod';
import { sha256Hex } from '../hash';

/**
 * Das Dateiformat `.istudio` (Spezifikation v0.4.1, Abschnitt 4): ein ZIP-Archiv mit lesbarem JSON.
 * Katalog, Bilder und Modelle kommen dazu, sobald Projekte sie enthalten können.
 */
export const FORMAT_VERSION = 1;
export const FILE_EXTENSION = '.istudio';

const MANIFEST = 'manifest.json';
const DOCUMENT = 'document.json';
const MIB = 2 ** 20;
/** Grenzen gegen manipulierte Dateien. Ein Dokument mit 10.000 Möbeln hat rund 4 MB. */
const LIMITS = { file: 256 * MIB, entry: 128 * MIB, entries: 10_000 };

const manifestSchema = z.object({
  format: z.literal('istudio'),
  formatVersion: z.int().positive(),
  projectId: z.string(),
  documentHash: z.string(),
});

export async function writeContainer(
  document: ProjectDocument,
  info: { appVersion: string; savedAt: string },
): Promise<Uint8Array<ArrayBuffer>> {
  const content = strToU8(JSON.stringify(document, null, 2)) as Uint8Array<ArrayBuffer>;
  const manifest = {
    format: 'istudio',
    formatVersion: FORMAT_VERSION,
    schemaVersion: document.schemaVersion,
    requiredFeatures: document.requiredFeatures,
    projectId: document.projectId,
    revision: document.revision,
    appVersion: info.appVersion,
    createdAt: document.entities.projects[document.projectId]?.createdAt,
    savedAt: info.savedAt,
    documentHash: `sha256:${await sha256Hex(content)}`,
    blobCount: 0,
  };
  const bytes = zipSync({
    [MANIFEST]: strToU8(JSON.stringify(manifest, null, 2)),
    [DOCUMENT]: content,
  }) as Uint8Array<ArrayBuffer>;

  // Selbsttest: Eine Datei, die sich nicht wieder lesen lässt, darf nicht als Sicherung gelten.
  const check = await readContainer(bytes);
  if (check.status !== 'ok') throw new Error(`Selbsttest fehlgeschlagen: ${check.status}`);
  return bytes;
}

export type ContainerResult =
  | (Extract<OpenResult, { status: 'ok' }> & {
      /** Bestandteile, die diese Programmversion nicht kennt und nicht übernimmt. */
      ignored: string[];
    })
  | Exclude<OpenResult, { status: 'ok' }>
  | { status: 'not-istudio' | 'too-large' | 'unsafe-path' | 'damaged' };

/** Liest eine fremde Datei. Wirft nie, sondern nennt den Grund. */
export async function readContainer(bytes: Uint8Array): Promise<ContainerResult> {
  if (bytes.length > LIMITS.file) return { status: 'too-large' };

  let refused: 'too-large' | 'unsafe-path' | undefined;
  const names: string[] = [];
  let files: Record<string, Uint8Array>;
  try {
    files = unzipSync(bytes, {
      filter({ name, originalSize }) {
        names.push(name);
        if (!isSafePath(name)) refused ??= 'unsafe-path';
        else if (names.length > LIMITS.entries) refused ??= 'too-large';
        const wanted = name === MANIFEST || name === DOCUMENT;
        if (wanted && originalSize > LIMITS.entry) refused ??= 'too-large';
        return wanted && refused === undefined;
      },
    });
  } catch {
    return { status: 'not-istudio' };
  }
  if (refused) return { status: refused };

  const rawManifest = files[MANIFEST];
  const content = files[DOCUMENT];
  if (!rawManifest) return { status: 'not-istudio' };
  const manifest = manifestSchema.safeParse(parseJson(rawManifest));
  if (!manifest.success) return { status: 'not-istudio' };
  const { formatVersion, documentHash, projectId } = manifest.data;
  if (formatVersion > FORMAT_VERSION) return { status: 'too-new', version: formatVersion };

  if (!content) return { status: 'damaged' };
  const hash = `sha256:${await sha256Hex(new Uint8Array(content))}`;
  if (hash !== documentHash) return { status: 'damaged' };

  const opened = openDocument(parseJson(content));
  if (opened.status !== 'ok') return opened;
  if (opened.document.projectId !== projectId) return { status: 'damaged' };
  const ignored = names.filter(
    (name) => name !== MANIFEST && name !== DOCUMENT && !name.endsWith('/'),
  );
  return { ...opened, ignored };
}

function parseJson(bytes: Uint8Array): unknown {
  try {
    return JSON.parse(strFromU8(bytes));
  } catch {
    return undefined;
  }
}

/** Nur relative Pfade innerhalb des Archivs. */
function isSafePath(name: string): boolean {
  return !/^\/|^[a-z]:|\\|\0/i.test(name) && !name.split('/').includes('..');
}

/** Dateiname, der unter Windows und macOS gültig ist. */
export function containerFileName(number: string, title: string): string {
  return safeFileName(`${number} ${title}`, FILE_EXTENSION);
}

export function safeFileName(text: string, extension: string): string {
  const name = Array.from(text, (char) => (char < ' ' || '<>:"/\\|?*'.includes(char) ? '-' : char))
    .join('')
    .slice(0, 100)
    .replace(/[. ]+$/, '');
  return `${name}${extension}`;
}
