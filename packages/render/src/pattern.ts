import {
  BufferAttribute,
  Mesh,
  Vector3,
  type BufferGeometry,
  type Matrix4,
  type Object3D,
} from 'three';

/** Wie ein Bild in wirklicher Größe auf ein Netz aus einer Datei kommt. */
export interface Pattern {
  geometry: BufferGeometry;
  /** Meter je Einheit der Bildkoordinaten. */
  metres: number;
  /** In Modelldateien zählen die Bildkoordinaten von oben nach unten. */
  flip: boolean;
}

const known = new WeakMap<Object3D, Pattern>();

/**
 * Nutzt die Bildkoordinaten der Datei, denn sie folgen Nähten und Rundungen. Fehlen sie, wird das
 * Bild von der Seite aufgetragen, zu der eine Fläche am ehesten zeigt.
 */
export function patternOf(mesh: Mesh): Pattern {
  const found = known.get(mesh);
  if (found) return found;
  const pattern = unwrapped(mesh.geometry, mesh.matrixWorld) ?? projected(mesh);
  known.set(mesh, pattern);
  return pattern;
}

const cornersOf = (geometry: BufferGeometry, matrix: Matrix4) => {
  const position = geometry.getAttribute('position');
  const count = geometry.index?.count ?? position.count;
  const vertex = (at: number) => geometry.index?.getX(at) ?? at;
  const point = (at: number, out: Vector3) =>
    out.fromBufferAttribute(position, vertex(at)).applyMatrix4(matrix);
  return { count: count - (count % 3), vertex, point };
};

function unwrapped(geometry: BufferGeometry, matrix: Matrix4): Pattern | undefined {
  const uv = geometry.getAttribute('uv');
  if (!uv) return undefined;
  const { count, vertex, point } = cornersOf(geometry, matrix);
  const [a, b, c] = [new Vector3(), new Vector3(), new Vector3()];
  let [area, flat, missing] = [0, 0, 0];
  for (let i = 0; i < count; i += 3) {
    const size = point(i + 1, b)
      .sub(point(i, a))
      .cross(point(i + 2, c).sub(a))
      .length();
    const [p, q, r] = [vertex(i), vertex(i + 1), vertex(i + 2)];
    const [x, y] = [uv.getX(p), uv.getY(p)];
    const shown = Math.abs(
      (uv.getX(q) - x) * (uv.getY(r) - y) - (uv.getX(r) - x) * (uv.getY(q) - y),
    );
    area += size;
    flat += shown;
    if (shown < 1e-12) missing += size;
  }
  // Manche Dateien legen alle Ecken auf einen Punkt, weil ihr Material kein Bild hat.
  if (!(area > 0) || !(flat > 0) || missing > area * 0.05) return undefined;
  return { geometry, metres: Math.sqrt(area / flat), flip: true };
}

function projected({ geometry, matrixWorld }: Mesh): Pattern {
  const { count, point } = cornersOf(geometry, matrixWorld);
  const flat = geometry.index ? geometry.toNonIndexed() : geometry.clone();
  const uvs = new Float32Array(flat.getAttribute('position').count * 2);
  const corners = [new Vector3(), new Vector3(), new Vector3()] as const;
  const [side, other] = [new Vector3(), new Vector3()];
  for (let i = 0; i < count; i += 3) {
    corners.forEach((corner, k) => point(i + k, corner));
    const [a, b, c] = corners;
    side.subVectors(b, a).cross(other.subVectors(c, a));
    const [x, y, z] = [Math.abs(side.x), Math.abs(side.y), Math.abs(side.z)];
    corners.forEach((corner, k) => {
      const [u, v] =
        y >= x && y >= z
          ? [corner.x, -corner.z]
          : x >= z
            ? [corner.z, corner.y]
            : [corner.x, corner.y];
      uvs.set([u, v], (i + k) * 2);
    });
  }
  flat.setAttribute('uv', new BufferAttribute(uvs, 2));
  return { geometry: flat, metres: 1, flip: false };
}
