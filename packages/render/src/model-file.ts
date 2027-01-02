import type { LevelPlan, Point3 } from '@interior-studio/core';
import {
  Box3,
  Group,
  LoadingManager,
  Mesh,
  SRGBColorSpace,
  Vector3,
  type Material,
  type MeshStandardMaterial,
  type Object3D,
} from 'three';
import { GLTFExporter } from 'three/examples/jsm/exporters/GLTFExporter.js';
import { GLTFLoader, type GLTF } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { METRE } from './camera';
import { SceneModel, type SceneOptions } from './scene-model';

/** Ab hier wird die Ansicht auf üblichen Rechnern zäh (Budget aus Dokument 5.8). */
export const MAX_TRIANGLES = 1_000_000;

/** Warum sich eine Modelldatei nicht nutzen lässt. Die Texte dazu stehen in der App. */
export class ModelError extends Error {
  override name = 'ModelError';
  constructor(
    readonly code: 'not-glb' | 'external' | 'compressed' | 'too-detailed' | 'empty' | 'damaged',
  ) {
    super(code);
  }
}

const MAGIC = 0x46546c67;
const JSON_CHUNK = 0x4e4f534a;

interface Gltf {
  extensionsRequired?: string[];
  buffers?: { uri?: string }[];
  images?: { uri?: string }[];
}
/** Prüft die Datei, bevor eine Bibliothek sie verarbeitet. Nachgeladen wird grundsätzlich nichts. */
function inspect(bytes: ArrayBuffer): void {
  const view = new DataView(bytes);
  if (bytes.byteLength < 20 || view.getUint32(0, true) !== MAGIC || view.getUint32(4, true) !== 2)
    throw new ModelError('not-glb');
  const length = view.getUint32(12, true);
  if (view.getUint32(16, true) !== JSON_CHUNK || 20 + length > bytes.byteLength)
    throw new ModelError('damaged');
  let content: Gltf;
  try {
    content = JSON.parse(new TextDecoder().decode(new Uint8Array(bytes, 20, length))) as Gltf;
  } catch {
    throw new ModelError('damaged');
  }
  const linked = [content.buffers, content.images].some(
    (list) =>
      list !== undefined &&
      (!Array.isArray(list) || list.some(({ uri }) => uri !== undefined && !/^data:/i.test(uri))),
  );
  if (linked) throw new ModelError('external');
  const packed = /draco|meshopt|basisu/i;
  if (content.extensionsRequired?.some((name) => packed.test(name)))
    throw new ModelError('compressed');
}

const trianglesOf = (object: Object3D): number => {
  let count = 0;
  object.traverse((item) => {
    if (!(item instanceof Mesh)) return;
    count += (item.geometry.index ?? item.geometry.getAttribute('position')).count / 3;
  });
  return count;
};

/**
 * Liest ein GLB-Modell. Ergebnis ist ein Objekt in Metern, mittig auf dem Boden, samt seinen Maßen
 * in Millimetern als Breite, Tiefe und Höhe.
 */
export async function readModel(
  bytes: ArrayBuffer,
): Promise<{ object: Object3D; size: Point3; parts: ModelPart[] }> {
  inspect(bytes);
  const manager = new LoadingManager();
  // Eingebettete Bilder kommen als blob: oder data:. Alles andere wäre ein Zugriff nach außen.
  manager.setURLModifier((url) => {
    if (!/^(blob|data):/i.test(url)) throw new ModelError('external');
    return url;
  });
  let scene: Object3D;
  let parts: ModelPart[];
  try {
    const file = await new GLTFLoader(manager).parseAsync(bytes, '');
    ({ scene } = file);
    parts = nameParts(file);
  } catch (error) {
    if (error instanceof ModelError) throw error;
    throw new ModelError('damaged');
  }
  if (trianglesOf(scene) > MAX_TRIANGLES) throw new ModelError('too-detailed');
  // Lichter und Kameras aus der Datei würden die eigene Ansicht verändern.
  const extra: Object3D[] = [];
  scene.traverse((item) => {
    if ('isLight' in item || 'isCamera' in item) extra.push(item);
  });
  extra.forEach((item) => item.removeFromParent());

  const box = new Box3().setFromObject(scene, true);
  const size = box.getSize(new Vector3());
  if (box.isEmpty() || ![size.x, size.y, size.z].every(Number.isFinite))
    throw new ModelError('empty');
  const center = box.getCenter(new Vector3());
  scene.position.sub(new Vector3(center.x, box.min.y, center.z));
  const object = new Group();
  object.add(scene);
  // Ein Bild oder Teppich kann in einer Richtung keine Ausdehnung haben, ein Körper braucht eine.
  const measured = [size.x, size.z, size.y].map((value) => Math.max(1, value / METRE)) as Point3;
  object.userData.size = measured;
  object.userData.parts = parts;
  return { object, size: measured.map((value) => Math.round(value * 10) / 10) as Point3, parts };
}

/** Die Teile eines gelesenen Modells, in der Reihenfolge der Datei. */
export const partsOfModel = (object: Object3D): readonly ModelPart[] =>
  (object.userData.parts as ModelPart[] | undefined) ?? [];

/** Ein Teil des Modells mit eigenem Material in der Datei, zum Beispiel „Stoff“. */
export interface ModelPart {
  name: string;
  /** Farbe in der Datei. */
  color: string;
  /** Ob die Datei dafür ein Bild mitbringt. */
  image: boolean;
}

/**
 * Gibt jedem Material der Datei einen eindeutigen Namen. Er hängt nur an der Datei und gilt darum
 * auf jedem Gerät gleich. Mehrere Varianten desselben Materials bleiben ein Teil.
 */
function nameParts({ scene, parser }: GLTF): ModelPart[] {
  const listed = (parser.json as { materials?: { name?: unknown }[] }).materials ?? [];
  const taken = new Set<string>();
  const names = listed.map(({ name }, index) => {
    const plain = typeof name === 'string' ? name.trim().slice(0, 80) : '';
    const wanted = plain === '' || plain === '__proto__' ? `Teil ${index + 1}` : plain;
    let free = wanted;
    for (let number = 2; taken.has(free); number += 1) free = `${wanted} (${number})`;
    taken.add(free);
    return free;
  });
  const found = new Map<string, ModelPart>();
  scene.traverse((item) => {
    if (!(item instanceof Mesh)) return;
    const mesh = item as Mesh;
    for (const material of Array.isArray(mesh.material) ? mesh.material : [mesh.material]) {
      const index = parser.associations.get(material)?.materials;
      const name = (index === undefined ? undefined : names[index]) ?? 'Ohne Material';
      material.name = name;
      const { color, map } = material as MeshStandardMaterial;
      if (!found.has(name))
        found.set(name, { name, color: `#${color.getHexString()}`, image: map !== null });
    }
  });
  return [...found.values()];
}

/** GLB, OBJ und USDZ in Metern mit y nach oben, STL in Millimetern mit z nach oben. */
export type ModelFormat = 'glb' | 'obj' | 'stl' | 'usdz';

/** Schreibt das Geschoss als Modelldatei, mit Namen an den Teilen. */
export async function writeModel(
  plan: LevelPlan,
  options: Pick<SceneOptions, 'hidden' | 'models' | 'cut' | 'materials' | 'images'>,
  nameOf: (kind: string, id: string | undefined) => string,
  format: ModelFormat = 'glb',
): Promise<Uint8Array<ArrayBuffer>> {
  const scene = new SceneModel();
  scene.update(plan, options);
  const root = new Group();
  root.name = plan.level.name;
  for (const node of [...scene.root.children]) {
    if (!node.visible) continue;
    const copy = node.clone();
    const { kind, id } = node.userData as { kind: string; id?: string };
    copy.name = nameOf(kind, id);
    copy.userData = {};
    const model = copy.children.length > 1 && copy.children.some(({ name }) => name === '');
    for (const child of [...copy.children]) {
      // Kanten und der unsichtbare Griffquader gehören nur zur Ansicht.
      if (child.name === 'edges' || (model && child.name === 'target')) copy.remove(child);
      else if (child.name === 'target') child.name = copy.name;
    }
    root.add(copy);
  }
  try {
    return await write(root, format);
  } finally {
    scene.dispose();
  }
}

async function write(root: Group, format: ModelFormat): Promise<Uint8Array<ArrayBuffer>> {
  switch (format) {
    case 'glb': {
      const options = { binary: true, onlyVisible: true };
      const result = await new GLTFExporter().parseAsync(root, options);
      return new Uint8Array(result as ArrayBuffer);
    }
    case 'usdz': {
      const { USDZExporter } = await import('three/examples/jsm/exporters/USDZExporter.js');
      return new Uint8Array(await new USDZExporter().parseAsync(root));
    }
    case 'stl': {
      const { STLExporter } = await import('three/examples/jsm/exporters/STLExporter.js');
      root.rotation.x = Math.PI / 2;
      root.scale.setScalar(1 / METRE);
      root.updateMatrixWorld(true);
      const { buffer, byteOffset, byteLength } = new STLExporter().parse(root, { binary: true });
      return new Uint8Array(buffer as ArrayBuffer, byteOffset, byteLength);
    }
    case 'obj': {
      const { OBJExporter } = await import('three/examples/jsm/exporters/OBJExporter.js');
      const { strToU8, zipSync } = await import('three/examples/jsm/libs/fflate.module.js');
      const library = nameMaterials(root);
      root.updateMatrixWorld(true);
      const content = `mtllib modell.mtl\n${new OBJExporter().parse(root)}`;
      return new Uint8Array(
        zipSync({ 'modell.obj': strToU8(content), 'modell.mtl': strToU8(library) }),
      );
    }
  }
}

/** OBJ kennt Farben nur über eine zweite Datei. Gleiche Farben teilen sich einen Eintrag. */
function nameMaterials(root: Group): string {
  const known = new Map<string, string>();
  const named = (material: Material): Material => {
    const { color, opacity } = material as MeshStandardMaterial;
    const copy = material.clone();
    copy.name = `farbe-${color.getHexString()}${opacity < 1 ? `-${Math.round(opacity * 100)}` : ''}`;
    const { r, g, b } = color.getRGB({ r: 0, g: 0, b: 0 }, SRGBColorSpace);
    const kd = [r, g, b].map((value) => value.toFixed(4)).join(' ');
    known.set(copy.name, `newmtl ${copy.name}\nKd ${kd}\nd ${opacity.toFixed(2)}\n`);
    return copy;
  };
  root.traverse((item) => {
    if (!(item instanceof Mesh)) return;
    const mesh = item as Mesh;
    mesh.material = Array.isArray(mesh.material) ? mesh.material.map(named) : named(mesh.material);
  });
  return [...known.values()].join('\n');
}
