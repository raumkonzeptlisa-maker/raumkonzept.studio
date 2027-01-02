/** Dreiecke in der Reihenfolge des Suchbaums: Ecke und zwei Kanten, je neun Zahlen. */
export interface Bvh {
  /** Je Knoten: kleinste und größte Ecke seines Quaders. */
  bounds: Float32Array;
  /** Je Knoten: bei Blättern der Anfang ihrer Dreiecke, sonst der rechte Nachfolger. */
  link: Int32Array;
  /** Zahl der Dreiecke, bei inneren Knoten -1 - Achse der Teilung. Links folgt immer direkt. */
  count: Int32Array;
  triangles: Float32Array;
  /** Nummer des Dreiecks in der ursprünglichen Liste. */
  order: Int32Array;
}

const BINS = 12;
const LEAF = 4;

/** Baut den Suchbaum. Geteilt wird dort, wo Strahlen danach am wenigsten prüfen müssen. */
export function buildBvh(positions: Float32Array): Bvh {
  const total = positions.length / 9;
  const order = Int32Array.from({ length: total }, (_, i) => i);
  const boxes = new Float32Array(total * 6);
  const centers = new Float32Array(total * 3);
  for (let i = 0; i < total; i += 1)
    for (let axis = 0; axis < 3; axis += 1) {
      const a = positions[i * 9 + axis]!;
      const b = positions[i * 9 + 3 + axis]!;
      const c = positions[i * 9 + 6 + axis]!;
      boxes[i * 6 + axis] = Math.min(a, b, c);
      boxes[i * 6 + 3 + axis] = Math.max(a, b, c);
      centers[i * 3 + axis] = (Math.min(a, b, c) + Math.max(a, b, c)) / 2;
    }
  const bounds: number[] = [];
  const link: number[] = [];
  const count: number[] = [];

  const surface = (box: number[]) => {
    const [x, y, z] = [box[3]! - box[0]!, box[4]! - box[1]!, box[5]! - box[2]!];
    return x < 0 ? 0 : x * y + y * z + z * x;
  };
  const empty = () => [Infinity, Infinity, Infinity, -Infinity, -Infinity, -Infinity];
  const grow = (box: number[], i: number) => {
    for (let axis = 0; axis < 3; axis += 1) {
      box[axis] = Math.min(box[axis]!, boxes[i * 6 + axis]!);
      box[axis + 3] = Math.max(box[axis + 3]!, boxes[i * 6 + 3 + axis]!);
    }
  };
  const join = (a: number[], b: number[]) =>
    a.map((value, i) => (i < 3 ? Math.min(value, b[i]!) : Math.max(value, b[i]!)));

  /** Die beste Teilung eines Bereichs oder nichts, wenn ein Blatt günstiger ist. */
  const split = (from: number, to: number, box: number[]) => {
    let best: { axis: number; limit: number; cost: number } | undefined;
    for (let axis = 0; axis < 3; axis += 1) {
      let [low, high] = [Infinity, -Infinity];
      for (let at = from; at < to; at += 1) {
        const center = centers[order[at]! * 3 + axis]!;
        low = Math.min(low, center);
        high = Math.max(high, center);
      }
      if (high - low < 1e-7) continue;
      const bins = Array.from({ length: BINS }, () => ({ box: empty(), count: 0 }));
      const scale = BINS / (high - low);
      for (let at = from; at < to; at += 1) {
        const i = order[at]!;
        const bin = bins[Math.min(BINS - 1, Math.floor((centers[i * 3 + axis]! - low) * scale))]!;
        bin.count += 1;
        grow(bin.box, i);
      }
      for (let cut = 1; cut < BINS; cut += 1) {
        const sides = [bins.slice(0, cut), bins.slice(cut)].map((side) => ({
          count: side.reduce((sum, bin) => sum + bin.count, 0),
          box: side.reduce((all, bin) => join(all, bin.box), empty()),
        }));
        if (sides.some((side) => side.count === 0)) continue;
        const cost = sides.reduce((sum, side) => sum + side.count * surface(side.box), 0);
        if (cost < (best?.cost ?? Infinity)) best = { axis, limit: low + cut / scale, cost };
      }
    }
    if (!best) return undefined;
    const whole = surface(box) * (to - from);
    return to - from <= LEAF && best.cost + surface(box) >= whole ? undefined : best;
  };

  const add = (from: number, to: number): void => {
    const node = link.length;
    const box = empty();
    for (let at = from; at < to; at += 1) grow(box, order[at]!);
    bounds.push(...box);
    link.push(from);
    count.push(to - from);
    const best = to - from > 1 ? split(from, to, box) : undefined;
    if (!best) return;
    let middle = from;
    for (let at = from; at < to; at += 1) {
      const i = order[at]!;
      if (centers[i * 3 + best.axis]! >= best.limit) continue;
      order[at] = order[middle]!;
      order[middle] = i;
      middle += 1;
    }
    // Durch Rundung kann eine Seite leer bleiben. Dann zählt die Hälfte.
    if (middle === from || middle === to) middle = (from + to) >> 1;
    count[node] = -1 - best.axis;
    add(from, middle);
    link[node] = link.length;
    add(middle, to);
  };
  if (total > 0) add(0, total);

  const triangles = new Float32Array(total * 9);
  order.forEach((i, at) => {
    for (let axis = 0; axis < 3; axis += 1) {
      const corner = positions[i * 9 + axis]!;
      triangles[at * 9 + axis] = corner;
      triangles[at * 9 + 3 + axis] = positions[i * 9 + 3 + axis]! - corner;
      triangles[at * 9 + 6 + axis] = positions[i * 9 + 6 + axis]! - corner;
    }
  });
  return {
    bounds: new Float32Array(bounds),
    link: new Int32Array(link),
    count: new Int32Array(count),
    triangles,
    order,
  };
}

/** Ergebnis der letzten Suche. Ein festes Objekt, denn gesucht wird millionenfach. */
export interface Hit {
  /** Stelle im Baum oder -1. */
  at: number;
  distance: number;
  u: number;
  v: number;
}

const stack = new Int32Array(128);

/**
 * Sucht das nächste Dreieck auf dem Strahl. Mit `stop` genügt irgendeines: Die Suche endet, sobald
 * `stop` für ein getroffenes Dreieck wahr liefert.
 */
export function cast(
  bvh: Bvh,
  ox: number,
  oy: number,
  oz: number,
  dx: number,
  dy: number,
  dz: number,
  limit: number,
  hit: Hit,
  stop?: (at: number, distance: number) => boolean,
): boolean {
  const { bounds, link, count, triangles } = bvh;
  hit.at = -1;
  hit.distance = limit;
  if (link.length === 0) return false;
  const ix = 1 / dx;
  const iy = 1 / dy;
  const iz = 1 / dz;
  let depth = 0;
  let node = 0;
  for (;;) {
    const b = node * 6;
    const x1 = (bounds[b]! - ox) * ix;
    const x2 = (bounds[b + 3]! - ox) * ix;
    const y1 = (bounds[b + 1]! - oy) * iy;
    const y2 = (bounds[b + 4]! - oy) * iy;
    const z1 = (bounds[b + 2]! - oz) * iz;
    const z2 = (bounds[b + 5]! - oz) * iz;
    let near = x1 < x2 ? x1 : x2;
    let far = x1 < x2 ? x2 : x1;
    const nearY = y1 < y2 ? y1 : y2;
    const farY = y1 < y2 ? y2 : y1;
    const nearZ = z1 < z2 ? z1 : z2;
    const farZ = z1 < z2 ? z2 : z1;
    // So herum verglichen stört auch 0 mal unendlich nicht.
    if (nearY > near) near = nearY;
    if (nearZ > near) near = nearZ;
    if (farY < far) far = farY;
    if (farZ < far) far = farZ;
    if (far * 1.0000005 >= near && far >= 0 && near <= hit.distance) {
      const size = count[node]!;
      if (size < 0) {
        // Zuerst die nähere Seite, dann fällt die andere oft ganz weg.
        const back = (size === -1 ? dx : size === -2 ? dy : dz) < 0;
        stack[depth] = back ? node + 1 : link[node]!;
        depth += 1;
        node = back ? link[node]! : node + 1;
        continue;
      }
      const first = link[node]!;
      for (let at = first; at < first + size; at += 1) {
        const t = at * 9;
        const e1x = triangles[t + 3]!;
        const e1y = triangles[t + 4]!;
        const e1z = triangles[t + 5]!;
        const e2x = triangles[t + 6]!;
        const e2y = triangles[t + 7]!;
        const e2z = triangles[t + 8]!;
        const px = dy * e2z - dz * e2y;
        const py = dz * e2x - dx * e2z;
        const pz = dx * e2y - dy * e2x;
        const determinant = e1x * px + e1y * py + e1z * pz;
        if (determinant > -1e-12 && determinant < 1e-12) continue;
        const inverse = 1 / determinant;
        const sx = ox - triangles[t]!;
        const sy = oy - triangles[t + 1]!;
        const sz = oz - triangles[t + 2]!;
        const u = (sx * px + sy * py + sz * pz) * inverse;
        if (u < -1e-6 || u > 1.000001) continue;
        const qx = sy * e1z - sz * e1y;
        const qy = sz * e1x - sx * e1z;
        const qz = sx * e1y - sy * e1x;
        const v = (dx * qx + dy * qy + dz * qz) * inverse;
        if (v < -1e-6 || u + v > 1.000001) continue;
        const distance = (e2x * qx + e2y * qy + e2z * qz) * inverse;
        if (distance <= 0 || distance >= hit.distance) continue;
        if (stop) {
          if (stop(at, distance)) {
            hit.at = at;
            return true;
          }
          continue;
        }
        hit.at = at;
        hit.distance = distance;
        hit.u = u;
        hit.v = v;
      }
    }
    if (depth === 0) return hit.at >= 0;
    depth -= 1;
    node = stack[depth]!;
  }
}
