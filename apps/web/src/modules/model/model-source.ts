import { readModel } from '@interior-studio/render/model';
import type { MeshSetup } from '@interior-studio/render/mesh-file';
import { readSolids } from '@/platform/exchange';
import type { OpenedMesh } from './MeshImportDialog';

/** Ein geprüftes Modell als GLB-Datei. */
export interface ReadyModel {
  /** Ohne Endung. */
  name: string;
  content: Blob;
  /** Breite, Tiefe und Höhe in Millimetern. */
  size: [number, number, number];
}

const baseOf = (name: string) => name.replace(/\.[^.]+$/, '');

/** Erst prüfen, dann aufnehmen: Ein unbrauchbares Modell wird nirgends gespeichert. */
async function ready(name: string, content: Blob): Promise<ReadyModel> {
  const { size } = await readModel(await content.arrayBuffer());
  return { name: baseOf(name), content, size: [...size] };
}

/** Namen der Teile, denen die App ein eigenes Material geben kann. */
export const partNamesOf = async (content: Blob): Promise<string[]> =>
  (await readModel(await content.arrayBuffer())).parts.map(({ name }) => name);

/**
 * Liest ein Modell samt zugehöriger Bilder. Nennt das Format Einheit und Lage nicht verlässlich,
 * kommt es geöffnet zurück, und die Person bestätigt beides.
 */
export async function openModelFiles(
  files: readonly File[],
): Promise<{ ready: ReadyModel } | { opened: OpenedMesh }> {
  const glb = files.find(({ name }) => /\.glb$/i.test(name));
  if (glb) return { ready: await ready(glb.name, glb) };
  // Die Leser für andere Programme sind groß und laden erst, wenn jemand sie braucht.
  const { meshFormatOf, openMeshFile, rawMeshesToGlb } =
    await import('@interior-studio/render/mesh-file');
  const step = files.find(({ name }) => /\.(step|stp)$/i.test(name));
  if (step) {
    const content = await rawMeshesToGlb(await readSolids(step));
    return { ready: await ready(step.name, new Blob([content])) };
  }
  const main = files.find(({ name }) => meshFormatOf(name));
  if (!main)
    throw new Error(
      'Darin ist kein Modell. Möglich sind GLB, GLTF, OBJ, STL, FBX, DAE, 3DS und STEP.',
    );
  return { opened: { name: main.name, file: await openMeshFile(files) } };
}

/** Wandelt ein geöffnetes Modell mit der bestätigten Einheit und Lage um. */
export async function acceptOpened(
  { name, file }: OpenedMesh,
  setup: MeshSetup,
): Promise<ReadyModel> {
  const { meshFileToGlb } = await import('@interior-studio/render/mesh-file');
  return ready(name, new Blob([await meshFileToGlb(file, setup)]));
}
