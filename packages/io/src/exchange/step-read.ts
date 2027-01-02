import {
  OcctKernel,
  type Color3,
  type LabelTag,
  type OcctModuleFactory,
  type ShapeHandle,
} from 'occt-wasm';
import { ExchangeError } from './dxf-read';
import type { RawMesh } from './raw-mesh';

/** So weit darf ein Dreieck von der wahren Rundung abweichen, in Millimetern. */
const DEVIATION = 0.2;
const MAX_DEPTH = 32;
const PLAIN: Color3 = [0.72, 0.72, 0.72];

export interface StepKernel {
  /** Ort der WASM-Datei. */
  wasm?: string | undefined;
  createModule?: OcctModuleFactory | undefined;
}

/** Liest eine STEP-Datei und löst Baugruppen in benannte, farbige Netze auf, in Millimetern. */
export async function readStep(bytes: Uint8Array, kernel: StepKernel = {}): Promise<RawMesh[]> {
  const text = new TextDecoder('latin1').decode(bytes);
  if (!text.slice(0, 2000).includes('ISO-10303-21')) throw new ExchangeError('wrong-format');
  // Ohne das Ende fehlt ein Teil der Datei, und der Kern läse nur, was da ist.
  if (!text.slice(-2000).includes('END-ISO-10303-21')) throw new ExchangeError('damaged');
  const occt = await OcctKernel.init(kernel);
  try {
    const document = occt.importXCAFFromSTEP(text);
    const parts = new Map<LabelTag, Part[]>();
    const partsOf = (label: LabelTag, shape: ShapeHandle): Part[] => {
      const known = parts.get(label);
      if (known) return known;
      const painted = document.getSubShapes(label).flatMap((sub) => {
        const { hasColor, color, shapeHandle } = document.getLabelInfo(sub);
        return hasColor && shapeHandle !== null ? [{ color, shape: shapeHandle }] : [];
      });
      const made = coloredParts(occt, shape, painted);
      parts.set(label, made);
      return made;
    };

    const meshes: RawMesh[] = [];
    const visit = (
      label: LabelTag,
      outer: { name: string; color: Color3 | undefined; place: Matrix },
      depth: number,
    ): void => {
      if (depth > MAX_DEPTH) return;
      const use = document.getLabelInfo(label);
      // Ein Bauteil steht einmal in der Datei und wird an mehreren Stellen nur verwendet.
      const source = document.getReferredLabel(label) ?? label;
      const part = source === label ? use : document.getLabelInfo(source);
      const name = part.name || use.name || outer.name;
      const color =
        (use.hasColor ? use.color : part.hasColor ? part.color : undefined) ?? outer.color;
      const place = multiply(outer.place, document.getLocation(label));
      const children = document.getChildren(source);
      if (part.isAssembly && children.length > 0) {
        for (const child of children) visit(child, { name, color, place }, depth + 1);
        return;
      }
      if (part.shapeHandle === null) return;
      for (const piece of partsOf(source, part.shapeHandle)) {
        const [r, g, b] = piece.color ?? color ?? PLAIN;
        meshes.push({
          name,
          positions: moved(piece.positions, place, 1),
          normals: moved(piece.normals, place, 0),
          indices: piece.indices,
          color: [r, g, b, 1],
        });
      }
    };
    const start = { name: 'Teil', color: undefined, place: IDENTITY };
    for (const root of document.getRoots()) visit(root, start, 0);
    document.close();
    if (meshes.length === 0) throw new ExchangeError('empty');
    return meshes;
  } catch (error) {
    throw error instanceof ExchangeError ? error : new ExchangeError('damaged', { cause: error });
  } finally {
    occt.releaseAll();
  }
}

interface Part {
  positions: Float32Array;
  normals: Float32Array;
  indices: Uint32Array<ArrayBuffer>;
  color: Color3 | undefined;
}

/** Vernetzt ein Bauteil und teilt es nach den Farben seiner Flächen. */
function coloredParts(
  occt: OcctKernel,
  shape: ShapeHandle,
  painted: readonly { color: Color3; shape: ShapeHandle }[],
): Part[] {
  const mesh = occt.meshShape(shape, { linearDeflection: DEVIATION });
  const colors = new Map<number, Color3>();
  // Farben einzelner Flächen gehen vor denen ganzer Körper.
  const bySize = [...painted].sort(
    (a, b) => occt.subShapeCount(b.shape, 'face') - occt.subShapeCount(a.shape, 'face'),
  );
  for (const { color, shape: part } of bySize)
    for (const index of occt.subShapesIndexed(shape, part, 'face'))
      if (index >= 0) colors.set(index, color);

  const groups = new Map<string, { color: Color3 | undefined; indices: number[] }>();
  const { faceGroups, faceGroupsIndexed, indices } = mesh;
  for (let group = 0; group * 3 < (faceGroups?.length ?? 0); group += 1) {
    const color = colors.get(faceGroupsIndexed?.[group] ?? -1);
    const key = color?.join() ?? '';
    const entry = groups.get(key) ?? { color, indices: [] };
    groups.set(key, entry);
    // Anfang und Länge zählen Einträge in `indices`, nicht Dreiecke.
    const first = faceGroups![group * 3]!;
    const count = faceGroups![group * 3 + 1]!;
    for (let i = first; i < first + count; i += 1) entry.indices.push(indices[i]!);
  }
  return [...groups.values()]
    .filter((group) => group.indices.length > 0)
    .map(({ color, indices: list }) => {
      const own = new Map<number, number>();
      const local = list.map((index) => {
        if (!own.has(index)) own.set(index, own.size);
        return own.get(index)!;
      });
      const pick = (values: Float32Array) =>
        Float32Array.from([...own.keys()].flatMap((i) => [...values.subarray(i * 3, i * 3 + 3)]));
      return {
        color,
        indices: new Uint32Array(local),
        positions: pick(mesh.positions),
        normals: pick(mesh.normals),
      };
    });
}

/** Drei Zeilen zu vier Zahlen, die vierte ist die Verschiebung. */
type Matrix = readonly number[];
const IDENTITY: Matrix = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0];

const multiply = (a: Matrix, b: Matrix): Matrix =>
  Array.from({ length: 12 }, (_, i) => {
    const [row, column] = [Math.floor(i / 4) * 4, i % 4];
    const sum = [0, 1, 2].reduce((all, k) => all + a[row + k]! * b[k * 4 + column]!, 0);
    return column === 3 ? sum + a[row + 3]! : sum;
  });

/** `shift` ist 1 für Orte und 0 für Richtungen. */
function moved(values: Float32Array, m: Matrix, shift: 0 | 1): Float32Array<ArrayBuffer> {
  const result = new Float32Array(values.length);
  for (let i = 0; i < values.length; i += 3)
    for (let row = 0; row < 3; row += 1)
      result[i + row] =
        m[row * 4]! * values[i]! +
        m[row * 4 + 1]! * values[i + 1]! +
        m[row * 4 + 2]! * values[i + 2]! +
        m[row * 4 + 3]! * shift;
  return result;
}
