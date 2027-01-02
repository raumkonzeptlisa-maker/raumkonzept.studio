import {
  anyRecordSchema,
  appointmentFieldsSchema,
  entrySchema,
  keysOf,
  openDocument,
  taskFieldsSchema,
  type OpenResult,
  type ProjectDocument,
  FILE_LIMITS,
  mediaTypeOf,
  projectFileSchema,
  totalSize,
} from '@interior-studio/core';
import { strFromU8, strToU8, unzipSync } from 'fflate';
import * as z from 'zod';
import { NO_ATTACHMENTS, type Attachments } from '../files';
import { sha256Hex } from '../hash';
import { writeZip, type ZipEntry } from './zip';

/**
 * Das Dateiformat `.istudio` (Spezifikation v0.4.1, Abschnitt 4): ein ZIP-Archiv mit lesbarem JSON.
 * Aufgaben, Termine und die Liste der Dateien stehen in `planning.json`, die Inhalte darunter in
 * `blobs/`. Ältere Programmversionen nennen beides beim Import, übernehmen es aber nicht.
 */
export const FORMAT_VERSION = 1;
export const FILE_EXTENSION = '.istudio';

const MANIFEST = 'manifest.json';
const DOCUMENT = 'document.json';
const PLANNING = 'planning.json';
/** Fassung 2 enthält auch Kalkulation und Angebote. Ohne sie bleibt es bei Fassung 1. */
const PLANNING_VERSION = 2;
const blobPath = (sha256: string) => `blobs/${sha256.slice(0, 2)}/${sha256}`;
const MIB = 2 ** 20;
/** Grenzen gegen manipulierte Dateien. Ein Dokument mit 10.000 Möbeln hat rund 4 MB. */
const LIMITS = { file: 256 * MIB, entry: 128 * MIB, entries: 10_000 };
/** So viel wird beim Lesen auf einmal ausgepackt. */
const BATCH = 32 * MIB;

const manifestSchema = z.object({
  format: z.literal('istudio'),
  formatVersion: z.int().positive(),
  projectId: z.string(),
  documentHash: z.string(),
  planningHash: z.string().optional(),
});

const planningSchema = z.strictObject({
  version: z.union([z.literal(1), z.literal(PLANNING_VERSION)]),
  tasks: z.array(entrySchema(taskFieldsSchema)),
  appointments: z.array(entrySchema(appointmentFieldsSchema)),
  records: z.array(anyRecordSchema).max(10_000).optional(),
  files: z.array(projectFileSchema).max(FILE_LIMITS.count),
});

export async function writeContainer(
  document: ProjectDocument,
  info: { appVersion: string; savedAt: string },
  { tasks, appointments, records, files, contents }: Attachments = NO_ATTACHMENTS,
): Promise<Blob> {
  const content = encodeJson(document);
  const planning =
    tasks.length + appointments.length + records.length + files.length > 0
      ? encodeJson({
          version: records.length > 0 ? PLANNING_VERSION : 1,
          tasks,
          appointments,
          ...(records.length > 0 && { records }),
          files,
        })
      : undefined;
  const hashes = [...new Set(files.map(({ sha256 }) => sha256))];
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
    ...(planning && { planningHash: `sha256:${await sha256Hex(planning)}` }),
    blobCount: hashes.length,
  };
  const entries: ZipEntry[] = [
    { name: MANIFEST, content: encodeJson(manifest), compress: true },
    { name: DOCUMENT, content, compress: true },
  ];
  if (planning) entries.push({ name: PLANNING, content: planning, compress: true });
  for (const sha256 of hashes) {
    const blob = contents.get(sha256);
    if (!blob) throw new Error(`Der Inhalt ${sha256} fehlt.`);
    entries.push({ name: blobPath(sha256), content: blob, compress: false });
  }
  const file = await writeZip(entries);

  // Selbsttest: Eine Datei, die sich nicht wieder lesen lässt, darf nicht als Sicherung gelten.
  const check = await readContainer(file);
  if (check.status !== 'ok') throw new Error(`Selbsttest fehlgeschlagen: ${check.status}`);
  return file;
}

export type ContainerResult =
  | (Extract<OpenResult, { status: 'ok' }> & {
      attachments: Attachments;
      /** Bestandteile, die diese Programmversion nicht kennt und nicht übernimmt. */
      ignored: string[];
    })
  | Exclude<OpenResult, { status: 'ok' }>
  | { status: 'not-istudio' | 'too-large' | 'unsafe-path' | 'damaged' };

/** Liest eine fremde Datei. Wirft nie, sondern nennt den Grund. */
export async function readContainer(file: Blob): Promise<ContainerResult> {
  if (file.size > LIMITS.file) return { status: 'too-large' };
  const bytes = new Uint8Array(await file.arrayBuffer());

  let refused: 'too-large' | 'unsafe-path' | undefined;
  const sizes = new Map<string, number>();
  let count = 0;
  let parts: Record<string, Uint8Array>;
  try {
    parts = unzipSync(bytes, {
      filter({ name, originalSize }) {
        count += 1;
        sizes.set(name, originalSize);
        if (!isSafePath(name)) refused ??= 'unsafe-path';
        else if (count > LIMITS.entries) refused ??= 'too-large';
        const wanted = name === MANIFEST || name === DOCUMENT || name === PLANNING;
        if (wanted && originalSize > LIMITS.entry) refused ??= 'too-large';
        return wanted && refused === undefined;
      },
    });
  } catch {
    return { status: 'not-istudio' };
  }
  if (refused) return { status: refused };

  const rawManifest = parts[MANIFEST];
  const content = parts[DOCUMENT];
  if (!rawManifest) return { status: 'not-istudio' };
  const manifest = manifestSchema.safeParse(parseJson(rawManifest));
  if (!manifest.success) return { status: 'not-istudio' };
  const { formatVersion, documentHash, planningHash, projectId } = manifest.data;
  if (formatVersion > FORMAT_VERSION) return { status: 'too-new', version: formatVersion };

  if (!content || !(await matches(content, documentHash))) return { status: 'damaged' };
  const opened = openDocument(parseJson(content));
  if (opened.status !== 'ok') return opened;
  if (opened.document.projectId !== projectId) return { status: 'damaged' };

  let attachments = NO_ATTACHMENTS;
  if (planningHash !== undefined) {
    const planning = parts[PLANNING];
    if (!planning || !(await matches(planning, planningHash))) return { status: 'damaged' };
    const result = await readAttachments(parseJson(planning), projectId, bytes, sizes);
    if ('status' in result) return result;
    attachments = result;
  }
  const known = new Set([MANIFEST, DOCUMENT, ...[...attachments.contents.keys()].map(blobPath)]);
  if (planningHash !== undefined) known.add(PLANNING);
  const ignored = [...sizes.keys()].filter((name) => !known.has(name) && !name.endsWith('/'));
  return { ...opened, attachments, ignored };
}

async function readAttachments(
  planning: unknown,
  projectId: string,
  bytes: Uint8Array,
  sizes: ReadonlyMap<string, number>,
): Promise<
  Attachments | { status: 'damaged' | 'too-large' } | { status: 'too-new'; version: number }
> {
  const version = z.object({ version: z.int() }).safeParse(planning).data?.version ?? 0;
  if (version > PLANNING_VERSION) return { status: 'too-new', version };
  const parsed = planningSchema.safeParse(planning);
  if (!parsed.success) return { status: 'damaged' };
  const { tasks, appointments, records = [], files } = parsed.data;
  const owners = [...[...tasks, ...appointments].map(({ fields }) => fields), ...files];
  // Artikel und Preise der ganzen Bibliothek gehören nicht in die Datei eines Projekts.
  if (records.some(({ kind, fields }) => keysOf(kind, fields).project !== projectId))
    return { status: 'damaged' };
  if (owners.some((owner) => owner.projectId !== projectId)) return { status: 'damaged' };
  if (![tasks, appointments, records, files].every(hasUniqueIds)) return { status: 'damaged' };
  if (totalSize(files) > FILE_LIMITS.project) return { status: 'too-large' };

  const contents = new Map<string, Blob>();
  const waiting = new Map(files.map((file) => [blobPath(file.sha256), file]));
  // Die Größen stehen im Verzeichnis der Datei. Was nicht passt, wird gar nicht erst ausgepackt.
  for (const { sha256, size } of files) {
    if (sizes.get(blobPath(sha256)) !== size) return { status: 'damaged' };
  }
  while (waiting.size > 0) {
    let batch = 0;
    let unpacked: Record<string, Uint8Array>;
    try {
      unpacked = unzipSync(bytes, {
        filter({ name, originalSize }) {
          if (waiting.get(name)?.size !== originalSize) return false;
          if (batch > 0 && batch + originalSize > BATCH) return false;
          batch += originalSize;
          return true;
        },
      });
    } catch {
      return { status: 'damaged' };
    }
    for (const [path, part] of Object.entries(unpacked)) {
      const file = waiting.get(path);
      if (!file || !(await matches(part, `sha256:${file.sha256}`))) return { status: 'damaged' };
      const type = mediaTypeOf(file.name) ?? '';
      contents.set(file.sha256, new Blob([part as Uint8Array<ArrayBuffer>], { type }));
      waiting.delete(path);
    }
  }
  return { tasks, appointments, records, files, contents };
}

const hasUniqueIds = (entries: readonly { id: string }[]) =>
  new Set(entries.map(({ id }) => id)).size === entries.length;

const matches = async (bytes: Uint8Array, hash: string) =>
  `sha256:${await sha256Hex(bytes as Uint8Array<ArrayBuffer>)}` === hash;

const encodeJson = (value: unknown) =>
  strToU8(JSON.stringify(value, null, 2)) as Uint8Array<ArrayBuffer>;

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
