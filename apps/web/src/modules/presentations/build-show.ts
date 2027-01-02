import {
  showOf,
  type Presentation,
  type PresentationItem,
  type ProjectDocument,
  type Sender,
  type Show,
} from '@interior-studio/core';
import type { ProjectFiles } from '@interior-studio/io';
import { paintBoard } from '@/modules/boards/board-image';
import { readProjectImage } from '@/modules/boards/use-images';

/** So breit oder hoch wird ein Bild höchstens. Genug für einen großen Bildschirm. */
const LONGEST = 2400;

export interface ShowImage {
  content: Blob;
  pixels: [number, number];
}
export interface BuiltShow {
  show: Show;
  images: ReadonlyMap<string, ShowImage>;
  /** Seiten, deren Bild fehlt oder beschädigt ist. */
  missing: string[];
}

/**
 * Schreibt ein Bild neu als JPEG. Dabei fallen auch versteckte Angaben weg, etwa der Aufnahmeort
 * eines Fotos.
 */
export async function toJpeg(
  picture: Blob | HTMLCanvasElement,
  longest = LONGEST,
): Promise<ShowImage | undefined> {
  const bitmap = await createImageBitmap(picture).catch(() => undefined);
  if (!bitmap) return undefined;
  const scale = Math.min(1, longest / Math.max(bitmap.width, bitmap.height));
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.round(bitmap.width * scale));
  canvas.height = Math.max(1, Math.round(bitmap.height * scale));
  const context = canvas.getContext('2d')!;
  context.fillStyle = '#ffffff';
  context.fillRect(0, 0, canvas.width, canvas.height);
  context.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  bitmap.close();
  const jpeg = await new Promise<Blob | null>((done) => canvas.toBlob(done, 'image/jpeg', 0.88));
  return jpeg ? { content: jpeg, pixels: [canvas.width, canvas.height] } : undefined;
}

async function hashOf(content: Blob): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-256', await content.arrayBuffer());
  return Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, '0')).join('');
}

/** Alles, was eine Präsentation zeigt, aus dem jetzigen Stand des Projekts. */
export async function buildShow(
  files: ProjectFiles,
  project: ProjectDocument,
  presentation: Presentation,
  sender: Sender | undefined,
): Promise<BuiltShow> {
  const read = (sha256: string) => readProjectImage(files, project.projectId, sha256);
  const images = new Map<string, ShowImage>();
  const missing: string[] = [];
  const pictureOf = async ({ boardId, sha256 }: PresentationItem) => {
    const board = boardId === undefined ? undefined : project.entities.boards[boardId];
    if (board) return paintBoard(board, read);
    return sha256 === undefined ? undefined : read(sha256);
  };
  const show = await showOf(project, presentation, sender, async (item) => {
    const picture = await pictureOf(item);
    const image = picture && (await toJpeg(picture));
    if (!image) {
      missing.push(item.title || 'Seite ohne Titel');
      return undefined;
    }
    const sha256 = await hashOf(image.content);
    images.set(sha256, image);
    const [width, height] = image.pixels;
    return { sha256, width, height };
  });
  return { show, images, missing };
}
