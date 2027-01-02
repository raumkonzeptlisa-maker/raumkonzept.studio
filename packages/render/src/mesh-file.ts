import type { Point3 } from '@interior-studio/core';
import {
  Box3,
  BufferAttribute,
  BufferGeometry,
  Color,
  DoubleSide,
  Group,
  LoadingManager,
  Matrix3,
  Matrix4,
  Mesh,
  MeshStandardMaterial,
  SkinnedMesh,
  Vector2,
  Vector3,
  type Material,
  type Object3D,
  type Texture,
} from 'three';
import { GLTFExporter } from 'three/examples/jsm/exporters/GLTFExporter.js';
import { mergeVertices, toCreasedNormals } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { METRE } from './camera';
import { MAX_TRIANGLES, ModelError } from './model-file';

/** Formate, aus denen ein Modell werden kann. GLB gehört nicht dazu, das nutzt die App selbst. */
export const MESH_FORMATS = ['obj', 'stl', 'fbx', 'dae', '3ds', 'gltf'] as const;
export type MeshFormat = (typeof MESH_FORMATS)[number];
export type UpAxis = 'y' | 'z';

export interface MeshFile {
  object: Object3D;
  triangles: number;
  /** Millimeter je Einheit, falls die Datei es sagt. Sonst fragt die App nach. */
  unit: number | undefined;
  /** Welche Achse nach oben zeigt, falls die Datei es sagt. */
  up: UpAxis | undefined;
  /** Dateien, auf die das Modell verweist und die fehlen, zum Beispiel Bilder. */
  missing: string[];
}

const extensionOf = (name: string) => /\.([^.]+)$/.exec(name)?.[1]?.toLowerCase() ?? '';
const baseName = (path: string) =>
  path
    .replace(/[?#].*$/, '')
    .split(/[\\/]/)
    .at(-1)!
    .toLowerCase();
export const meshFormatOf = (name: string): MeshFormat | undefined =>
  MESH_FORMATS.find((format) => format === extensionOf(name));

/** Steht für fehlende Bilder: ein einzelner durchsichtiger Bildpunkt. */
const NOTHING =
  'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==';
const PICTURES_TIMEOUT = 30_000;

/**
 * Liest ein Modell aus einem anderen Programm. Zur Modelldatei dürfen Bilder und Materialdateien
 * gehören. Nachgeladen wird nichts, auch wenn das Modell Adressen im Netz nennt.
 */
export async function openMeshFile(files: readonly File[]): Promise<MeshFile> {
  const main = files.find(({ name }) => meshFormatOf(name));
  if (!main) throw new ModelError('not-glb');
  const urls = new Map(
    files.filter((file) => file !== main).map((file) => [baseName(file.name), file] as const),
  );
  const created: string[] = [];
  const missing = new Set<string>();
  const manager = new LoadingManager();
  manager.setURLModifier((url) => {
    if (/^(blob|data):/i.test(url)) return url;
    const name = baseName(decodeSafe(url));
    const file = urls.get(name);
    if (!file) {
      missing.add(name);
      return NOTHING;
    }
    const address = URL.createObjectURL(file);
    created.push(address);
    return address;
  });
  let pending = 0;
  let settled: (() => void) | undefined;
  const { itemStart, itemEnd } = manager;
  manager.itemStart = (url) => {
    pending += 1;
    itemStart(url);
  };
  manager.itemEnd = (url) => {
    pending -= 1;
    itemEnd(url);
    if (pending === 0) settled?.();
  };
  try {
    const read = await parse(main, meshFormatOf(main.name)!, files, manager);
    // Bilder lädt der Browser nebenher. Erst danach ist das Modell vollständig.
    if (pending > 0)
      await new Promise<void>((resolve) => {
        settled = resolve;
        setTimeout(resolve, PICTURES_TIMEOUT);
      });
    let triangles = 0;
    read.object.traverse((item) => {
      if (!(item instanceof Mesh)) return;
      const geometry = item.geometry as BufferGeometry;
      triangles += (geometry.index ?? geometry.getAttribute('position'))?.count / 3 || 0;
    });
    if (triangles < 1) throw new ModelError('empty');
    if (triangles > MAX_TRIANGLES) throw new ModelError('too-detailed');
    return { ...read, triangles: Math.round(triangles), missing: [...missing].sort() };
  } catch (error) {
    throw error instanceof ModelError ? error : new ModelError('damaged');
  } finally {
    for (const address of created) URL.revokeObjectURL(address);
  }
}

const decodeSafe = (url: string) => {
  try {
    return decodeURIComponent(url);
  } catch {
    return url;
  }
};

async function parse(
  main: File,
  format: MeshFormat,
  files: readonly File[],
  manager: LoadingManager,
): Promise<Pick<MeshFile, 'object' | 'unit' | 'up'>> {
  const bytes = await main.arrayBuffer();
  const text = () => new TextDecoder().decode(bytes);
  switch (format) {
    case 'obj': {
      const { OBJLoader } = await import('three/examples/jsm/loaders/OBJLoader.js');
      const loader = new OBJLoader(manager);
      const library = files.find(({ name }) => extensionOf(name) === 'mtl');
      if (library) {
        const { MTLLoader } = await import('three/examples/jsm/loaders/MTLLoader.js');
        const materials = new MTLLoader(manager).parse(await library.text(), '');
        materials.preload();
        loader.setMaterials(materials);
      }
      return { object: loader.parse(text()), unit: undefined, up: undefined };
    }
    case 'stl': {
      const { STLLoader } = await import('three/examples/jsm/loaders/STLLoader.js');
      const geometry = new STLLoader(manager).parse(bytes);
      return { object: new Mesh(geometry), unit: undefined, up: undefined };
    }
    case 'fbx': {
      const { FBXLoader } = await import('three/examples/jsm/loaders/FBXLoader.js');
      const object = new FBXLoader(manager).parse(bytes, '');
      // Die Datei zählt in Zentimetern je Einheit. Die Achse hat der Leser schon gedreht.
      const factor = object.userData.unitScaleFactor as unknown;
      return { object, unit: typeof factor === 'number' ? factor * 10 : 10, up: 'y' };
    }
    case 'dae': {
      const { ColladaLoader } = await import('three/examples/jsm/loaders/ColladaLoader.js');
      const result = new ColladaLoader(manager).parse(text(), '');
      if (!result) throw new ModelError('damaged');
      // Einheit und Achse hat der Leser schon umgerechnet.
      return { object: result.scene, unit: 1000, up: 'y' };
    }
    case '3ds': {
      const { TDSLoader } = await import('three/examples/jsm/loaders/TDSLoader.js');
      return { object: new TDSLoader(manager).parse(bytes, ''), unit: undefined, up: undefined };
    }
    case 'gltf': {
      const { GLTFLoader } = await import('three/examples/jsm/loaders/GLTFLoader.js');
      const { scene } = await new GLTFLoader(manager).parseAsync(text(), '');
      return { object: scene, unit: 1000, up: 'y' };
    }
  }
}

export interface MeshSetup {
  /** Millimeter je Einheit der Datei. */
  unit: number;
  up: UpAxis;
  /** Drehung um die Hochachse in Grad, falls vorn nicht dort ist, wo die App es erwartet. */
  turn?: number;
}

/** Die wahrscheinliche Einheit und Lage, wenn die Datei dazu schweigt. */
export function guessSetup(file: MeshFile, format: MeshFormat): MeshSetup {
  // OBJ kommt meist aus Modellierprogrammen, STL und 3DS aus Programmen mit Z nach oben.
  const up = file.up ?? (format === 'obj' ? 'y' : 'z');
  if (file.unit !== undefined) return { unit: file.unit, up };
  const largest = Math.max(...sizeOf(file, { unit: 1, up }));
  return { unit: largest <= 10 ? 1000 : largest < 100 ? 10 : 1, up };
}

/** Breite, Tiefe und Höhe in Millimetern. */
export function sizeOf({ object }: MeshFile, { unit, up }: MeshSetup): Point3 {
  const size = new Box3().setFromObject(object, true).getSize(new Vector3());
  const [x, y, z] = [size.x * unit, size.y * unit, size.z * unit];
  return up === 'y' ? [x, z, y] : [x, y, z];
}

/** Wandelt das Modell in eine GLB-Datei in Metern um, mit der die App arbeitet. */
export async function meshFileToGlb(
  { object }: MeshFile,
  { unit, up, turn = 0 }: MeshSetup,
): Promise<Uint8Array<ArrayBuffer>> {
  const matrix = new Matrix4().makeScale(unit * METRE, unit * METRE, unit * METRE);
  if (turn !== 0) matrix.multiply(new Matrix4().makeRotationY((turn * Math.PI) / 180));
  if (up === 'z') matrix.multiply(new Matrix4().makeRotationX(-Math.PI / 2));
  const root = new Group();
  for (const mesh of flatten(object, matrix)) root.add(mesh);
  return toGlb(root);
}

/** Dreiecke aus einem CAD- oder Gebäudemodell, in Millimetern und mit Z nach oben. */
export interface RawMesh {
  name: string;
  /** Drei Zahlen je Ecke. */
  positions: Float32Array;
  normals?: Float32Array;
  indices: Uint32Array;
  /** Rot, Grün, Blau und Deckkraft von 0 bis 1. */
  color: [number, number, number, number];
}
export async function rawMeshesToGlb(meshes: readonly RawMesh[]): Promise<Uint8Array<ArrayBuffer>> {
  const root = new Group();
  const count = meshes.reduce((sum, { indices }) => sum + indices.length / 3, 0);
  if (count === 0) throw new ModelError('empty');
  if (count > MAX_TRIANGLES) throw new ModelError('too-detailed');
  for (const { name, positions, normals, indices, color } of meshes) {
    const geometry = new BufferGeometry();
    geometry.setAttribute('position', new BufferAttribute(positions, 3));
    geometry.setIndex(new BufferAttribute(indices, 1));
    if (normals) geometry.setAttribute('normal', new BufferAttribute(normals, 3));
    else geometry.computeVertexNormals();
    geometry.rotateX(-Math.PI / 2).scale(METRE, METRE, METRE);
    const [r, g, b, opacity] = color;
    const material = new MeshStandardMaterial({
      color: new Color().setRGB(r, g, b, 'srgb'),
      roughness: 0.6,
      metalness: 0,
      side: DoubleSide,
      opacity,
      transparent: opacity < 1,
    });
    const mesh = new Mesh(geometry, material);
    mesh.name = name;
    root.add(mesh);
  }
  return toGlb(root);
}

async function toGlb(root: Group): Promise<Uint8Array<ArrayBuffer>> {
  const options = { binary: true, maxTextureSize: 2048 };
  const result = await new GLTFExporter().parseAsync(root, options);
  root.traverse((item) => {
    if (item instanceof Mesh) (item.geometry as BufferGeometry).dispose();
  });
  return new Uint8Array(result as ArrayBuffer);
}

/** Feld, das beim Füllen wächst. */
class Numbers {
  private data = new Float32Array(3072);
  private length = 0;
  push(...values: number[]): void {
    if (this.length + values.length > this.data.length) {
      const larger = new Float32Array(this.data.length * 2);
      larger.set(this.data);
      this.data = larger;
    }
    this.data.set(values, this.length);
    this.length += values.length;
  }
  result = () => this.data.slice(0, this.length);
}
interface Bucket {
  material: MeshStandardMaterial;
  position: Numbers;
  normal: Numbers;
  uv: Numbers;
  color: Numbers;
}

/**
 * Löst Verschachtelung, Gelenke und Gruppen auf: ein Netz je Material. Linien, Lichter und Kameras
 * fallen weg.
 */
function flatten(object: Object3D, matrix: Matrix4): Mesh[] {
  const root = new Group();
  root.applyMatrix4(matrix);
  root.add(object);
  root.updateMatrixWorld(true);
  const buckets = new Map<string, Bucket>();
  root.traverseVisible((item) => {
    if (item instanceof Mesh) collect(item, buckets);
  });
  root.remove(object);
  return [...buckets.values()].map(({ material, position, normal, uv, color }) => {
    let geometry = new BufferGeometry();
    const set = (name: string, values: Numbers, size: number) =>
      geometry.setAttribute(name, new BufferAttribute(values.result(), size));
    set('position', position, 3);
    if (withPictures(material)) set('uv', uv, 2);
    if (material.vertexColors) set('color', color, 3);
    if (normal.result().some((value) => value !== 0)) set('normal', normal, 3);
    else geometry = toCreasedNormals(geometry, Math.PI / 6);
    return new Mesh(mergeVertices(geometry, 1e-6), material);
  });
}

function collect(mesh: Mesh, buckets: Map<string, Bucket>): void {
  const geometry = mesh.geometry as BufferGeometry;
  const position = geometry.getAttribute('position');
  if (!position) return;
  const [normal, uv, color, index] = [
    geometry.getAttribute('normal'),
    geometry.getAttribute('uv'),
    geometry.getAttribute('color'),
    geometry.index,
  ];
  const turn = new Matrix3().getNormalMatrix(mesh.matrixWorld);
  // Gespiegelte Teile hätten sonst ihre Innenseite außen.
  const order = mesh.matrixWorld.determinant() < 0 ? [0, 2, 1] : [0, 1, 2];
  const count = index?.count ?? position.count;
  const materials = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
  const groups =
    Array.isArray(mesh.material) && geometry.groups.length > 0
      ? geometry.groups
      : [{ start: 0, count, materialIndex: 0 }];
  const at = new Vector3();
  for (const { start, count: size, materialIndex = 0 } of groups) {
    const original = materials[materialIndex] ?? materials[0];
    if (!original || !original.visible) continue;
    const key = `${original.uuid}:${uv ? 1 : 0}:${color ? 1 : 0}`;
    const bucket = buckets.get(key) ?? {
      material: standard(original, uv !== undefined, color !== undefined),
      position: new Numbers(),
      normal: new Numbers(),
      uv: new Numbers(),
      color: new Numbers(),
    };
    buckets.set(key, bucket);
    for (let first = start; first + 2 < Math.min(start + size, count); first += 3)
      for (const corner of order) {
        const i = index ? index.getX(first + corner) : first + corner;
        at.fromBufferAttribute(position, i);
        if (mesh instanceof SkinnedMesh) mesh.applyBoneTransform(i, at);
        at.applyMatrix4(mesh.matrixWorld);
        if (!Number.isFinite(at.x + at.y + at.z)) throw new ModelError('damaged');
        bucket.position.push(at.x, at.y, at.z);
        if (normal) at.fromBufferAttribute(normal, i).applyMatrix3(turn).normalize();
        else at.set(0, 0, 0);
        bucket.normal.push(at.x, at.y, at.z);
        if (withPictures(bucket.material)) bucket.uv.push(uv!.getX(i), uv!.getY(i));
        if (bucket.material.vertexColors)
          bucket.color.push(color!.getX(i), color!.getY(i), color!.getZ(i));
      }
  }
}

type AnyMaterial = Material & {
  color?: Color;
  map?: Texture | null;
  normalMap?: Texture | null;
  normalScale?: Vector2;
  roughnessMap?: Texture | null;
  metalnessMap?: Texture | null;
  shininess?: number;
  roughness?: number;
  metalness?: number;
};
const withPictures = ({ map, normalMap, roughnessMap, metalnessMap }: MeshStandardMaterial) =>
  (map ?? normalMap ?? roughnessMap ?? metalnessMap) !== null;
const usable = (map: Texture | null | undefined): map is Texture => {
  const image = map?.image as { width?: number } | null | undefined;
  // Der Platzhalter für fehlende Bilder ist einen Punkt breit.
  return image !== null && image !== undefined && (image.width ?? 0) > 1;
};
function standard(original: AnyMaterial, hasUv: boolean, hasColor: boolean): MeshStandardMaterial {
  const { color, map, shininess, opacity, name } = original;
  // Ältere Formate kennen nur Glanz. Ein hoher Wert heißt glatt.
  const roughness =
    original.roughness ?? (shininess === undefined ? 0.8 : Math.sqrt(2 / (shininess + 2)));
  const own = (picture: Texture | null | undefined) =>
    hasUv && usable(picture) ? picture : undefined;
  const [normalMap, roughnessMap, metalnessMap] = [
    own(original.normalMap),
    own(original.roughnessMap),
    own(original.metalnessMap),
  ];
  return new MeshStandardMaterial({
    name,
    color: color?.clone() ?? new Color('#b8b8b8'),
    map: own(map) ?? null,
    ...(normalMap && { normalMap, normalScale: original.normalScale ?? new Vector2(1, 1) }),
    ...(roughnessMap && { roughnessMap }),
    ...(metalnessMap && { metalnessMap }),
    vertexColors: hasColor && original.vertexColors,
    roughness: Math.min(1, Math.max(0.1, roughness)),
    // Der Wert gilt zusammen mit dem Bild. Fehlt es, wäre sonst alles aus Metall.
    metalness: original.metalnessMap && !metalnessMap ? 0 : (original.metalness ?? 0),
    alphaTest: original.alphaTest,
    opacity: opacity > 0 ? opacity : 1,
    transparent: opacity > 0 && opacity < 1,
    side: DoubleSide,
  });
}
