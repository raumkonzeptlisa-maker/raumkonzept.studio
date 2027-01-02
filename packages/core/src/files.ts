import * as z from 'zod';

const MIB = 2 ** 20;
/** So bleibt ein volles Projekt unter der Grenze für den Import und lässt sich immer sichern. */
export const FILE_LIMITS = { file: 25 * MIB, project: 200 * MIB, count: 2000 };

/** Was sich aufbewahren lässt. Programme und Skripte stehen bewusst nicht darin. */
const MEDIA_TYPES: Record<string, string> = {
  pdf: 'application/pdf',
  jpg: 'image/jpeg',
  jpeg: 'image/jpeg',
  png: 'image/png',
  webp: 'image/webp',
  gif: 'image/gif',
  heic: 'image/heic',
  heif: 'image/heif',
  tif: 'image/tiff',
  tiff: 'image/tiff',
  bmp: 'image/bmp',
  docx: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  xlsx: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  pptx: 'application/vnd.openxmlformats-officedocument.presentationml.presentation',
  doc: 'application/msword',
  xls: 'application/vnd.ms-excel',
  ppt: 'application/vnd.ms-powerpoint',
  odt: 'application/vnd.oasis.opendocument.text',
  ods: 'application/vnd.oasis.opendocument.spreadsheet',
  odp: 'application/vnd.oasis.opendocument.presentation',
  txt: 'text/plain',
  csv: 'text/csv',
  dxf: 'image/vnd.dxf',
  dwg: 'image/vnd.dwg',
  skp: 'application/vnd.sketchup.skp',
  ifc: 'application/x-step',
  glb: 'model/gltf-binary',
  zip: 'application/zip',
};
export const FILE_EXTENSIONS = Object.keys(MEDIA_TYPES);
const extensionOf = (name: string) => /\.([^.]+)$/.exec(name)?.[1]?.toLowerCase() ?? '';

/** Die Art folgt allein aus der Endung. Was eine fremde Datei über sich behauptet, zählt nicht. */
export const mediaTypeOf = (name: string): string | undefined => {
  const extension = extensionOf(name);
  return Object.hasOwn(MEDIA_TYPES, extension) ? MEDIA_TYPES[extension] : undefined;
};

/** Eine Fassung einer Datei im Projekt. Der Inhalt liegt getrennt unter seinem Fingerabdruck. */
export const projectFileSchema = z.strictObject({
  id: z.uuid(),
  projectId: z.uuid(),
  name: z
    .string()
    .min(1)
    .max(200)
    .refine((name) => mediaTypeOf(name) !== undefined),
  /** Gleicher Name, neue Fassung: 1, 2, 3 … */
  version: z.int().positive(),
  sha256: z.string().regex(/^[0-9a-f]{64}$/),
  size: z.int().min(0).max(FILE_LIMITS.file),
  addedAt: z.iso.datetime(),
});
export type ProjectFile = z.infer<typeof projectFileSchema>;

/** Gleiche Inhalte belegen den Platz nur einmal. */
export const totalSize = (files: readonly Pick<ProjectFile, 'sha256' | 'size'>[]): number =>
  [...new Map(files.map(({ sha256, size }) => [sha256, size])).values()].reduce(
    (sum, size) => sum + size,
    0,
  );
