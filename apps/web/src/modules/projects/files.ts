import { FILE_LIMITS, FileError, mediaTypeOf, type ProjectFile } from '@interior-studio/io';
import { messageOf } from '@/app/texts';

const MB = 2 ** 20;
const number = new Intl.NumberFormat('de-DE', { maximumFractionDigits: 1 });

export const formatSize = (bytes: number): string =>
  bytes < MB ? `${number.format(Math.ceil(bytes / 1024))} KB` : `${number.format(bytes / MB)} MB`;

const REASONS: Record<FileError['code'], string> = {
  type: 'Diese Art von Datei nimmt die App nicht auf.',
  name: 'Der Name ist zu lang.',
  'file-size': `Die Datei ist größer als ${formatSize(FILE_LIMITS.file)}.`,
  'project-size': `Alle Dateien eines Projekts dürfen zusammen höchstens ${formatSize(FILE_LIMITS.project)} haben, sonst ließe es sich nicht mehr als Datei sichern.`,
  count: `Ein Projekt fasst höchstens ${FILE_LIMITS.count} Dateien.`,
  damaged: 'Der gespeicherte Inhalt fehlt oder ist beschädigt.',
};

export function fileFailure(error: unknown): string {
  if (error instanceof FileError) return REASONS[error.code];
  if (error instanceof DOMException && error.name === 'QuotaExceededError') {
    return 'Der Speicherplatz auf diesem Gerät reicht nicht.';
  }
  return messageOf(error);
}

/** Alle Fassungen einer Datei, die neueste zuerst. */
export interface FileGroup {
  name: string;
  latest: ProjectFile;
  older: ProjectFile[];
}

const collator = new Intl.Collator('de', { numeric: true, sensitivity: 'base' });

export function groupFiles(files: readonly ProjectFile[]): FileGroup[] {
  const groups = new Map<string, ProjectFile[]>();
  for (const file of files) groups.set(file.name, [...(groups.get(file.name) ?? []), file]);
  return [...groups]
    .flatMap(([name, versions]) => {
      const [latest, ...older] = versions.sort((a, b) => b.version - a.version);
      return latest ? [{ name, latest, older }] : [];
    })
    .sort((a, b) => collator.compare(a.name, b.name));
}

/** Diese Bilder zeigt jeder Browser an. Alles andere lässt sich nur sichern. */
export const hasPreview = (name: string): boolean =>
  ['image/jpeg', 'image/png', 'image/webp'].includes(mediaTypeOf(name) ?? '');

/** Ältere Fassungen bekommen beim Sichern ihre Nummer in den Namen. */
export const savedName = ({ name, version }: ProjectFile, latest: boolean): string =>
  latest ? name : name.replace(/(\.[^.]+)$/, ` (Fassung ${version})$1`);
