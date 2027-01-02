import type { Vec2 } from '@interior-studio/core';

/** Eine fremde Zeichnung, zerlegt in Linienzüge und Texte. Maße in ihrer eigenen Einheit. */
export interface Drawing {
  layers: { name: string; hidden: boolean }[];
  /** `layer` ist die Stelle in `layers`. */
  lines: { layer: number; points: Vec2[] }[];
  texts: { layer: number; at: Vec2; height: number; angle: number; text: string }[];
  /** Millimeter je Einheit, falls die Datei es sagt. */
  unit?: number;
  bounds: { min: Vec2; max: Vec2 };
  /** Was nicht gelesen wurde, nach Art und Anzahl. */
  skipped: Record<string, number>;
}

export class ExchangeError extends Error {
  override name = 'ExchangeError';
  constructor(
    readonly code: 'wrong-format' | 'binary' | 'damaged' | 'empty' | 'too-large' | 'timeout',
    options?: ErrorOptions,
  ) {
    super(code, options);
  }
}

/** Mehr Punkte zeichnet kein Gerät mehr flüssig. */
const MAX_POINTS = 1_000_000;
const MAX_DEPTH = 16;

type Pair = [code: number, value: string];
interface Entity {
  type: string;
  pairs: Pair[];
  /** Ecken einer POLYLINE und Texte eines INSERT. */
  children: Entity[];
}
interface Block {
  base: Vec2;
  entities: Entity[];
}
/** Abbildung [a, b, c, d, e, f]: x' = a·x + c·y + e, y' = b·x + d·y + f. */
type Matrix = [number, number, number, number, number, number];

const IDENTITY: Matrix = [1, 0, 0, 1, 0, 0];
const MM: Record<number, number> = {
  1: 25.4,
  2: 304.8,
  4: 1,
  5: 10,
  6: 1000,
  14: 100,
};

export function readDxf(bytes: Uint8Array): Drawing {
  const pairs = pairsOf(decode(bytes));
  const header = sectionOf(pairs, 'HEADER');
  const blocks = blocksOf(sectionOf(pairs, 'BLOCKS'));
  const entities = entitiesOf(sectionOf(pairs, 'ENTITIES'));
  if (!pairs.some(([code, value]) => code === 2 && value === 'ENTITIES'))
    throw new ExchangeError('wrong-format');

  const reader = new Reader(blocks);
  for (const layer of layersOf(sectionOf(pairs, 'TABLES'))) reader.addLayer(layer);
  for (const entity of entities) reader.read(entity, IDENTITY, '0', 0);
  const unit = MM[Number(variable(header, '$INSUNITS') ?? 0)];
  return reader.result(unit);
}

/** Ab der Fassung 2007 steht Text in UTF-8, davor in der Kodierung von Windows. */
function decode(bytes: Uint8Array): string {
  const start = new TextDecoder('latin1').decode(bytes.subarray(0, 4096));
  if (start.startsWith('AutoCAD Binary DXF')) throw new ExchangeError('binary');
  const version = /\$ACADVER\s+1\s+AC(\d+)/.exec(start)?.[1];
  const utf8 = bytes[0] === 0xef || (version !== undefined && Number(version) >= 1021);
  return new TextDecoder(utf8 ? 'utf-8' : 'windows-1252').decode(bytes);
}

function pairsOf(text: string): Pair[] {
  const lines = text.split(/\r\n|\n|\r/);
  const pairs: Pair[] = [];
  for (let i = 0; i + 1 < lines.length; i += 2) {
    const code = Number(lines[i]);
    if (!Number.isInteger(code) || lines[i]!.trim() === '')
      throw new ExchangeError(pairs.length < 3 ? 'wrong-format' : 'damaged');
    // Kommentare können überall stehen.
    if (code !== 999) pairs.push([code, lines[i + 1]!]);
  }
  if (pairs[0]?.[0] !== 0 || pairs[0][1].trim() !== 'SECTION')
    throw new ExchangeError('wrong-format');
  return pairs;
}

function sectionOf(pairs: readonly Pair[], name: string): Pair[] {
  for (let i = 0; i + 1 < pairs.length; i += 1) {
    if (pairs[i]![0] !== 0 || pairs[i]![1].trim() !== 'SECTION') continue;
    if (pairs[i + 1]![0] !== 2 || pairs[i + 1]![1].trim() !== name) continue;
    const end = pairs.findIndex(
      ([code, value], at) => at > i && code === 0 && value.trim() === 'ENDSEC',
    );
    if (end < 0) throw new ExchangeError('damaged');
    return pairs.slice(i + 2, end);
  }
  return [];
}

const variable = (header: readonly Pair[], name: string): string | undefined => {
  const at = header.findIndex(([code, value]) => code === 9 && value.trim() === name);
  return at < 0 ? undefined : header[at + 1]?.[1].trim();
};

/** Teilt eine Folge an jedem Code 0. Ecken und Texte hängen an ihrem Vorgänger. */
function entitiesOf(pairs: readonly Pair[]): Entity[] {
  const result: Entity[] = [];
  let entity: Entity | undefined;
  let parent: Entity | undefined;
  for (const [code, value] of pairs) {
    if (code !== 0) {
      entity?.pairs.push([code, value]);
      continue;
    }
    const type = value.trim();
    entity = { type, pairs: [], children: [] };
    if (type === 'SEQEND') parent = undefined;
    else if (parent && (type === 'VERTEX' || type === 'ATTRIB')) parent.children.push(entity);
    else {
      result.push(entity);
      parent = type === 'POLYLINE' || type === 'INSERT' ? entity : undefined;
    }
  }
  return result;
}

function blocksOf(pairs: readonly Pair[]): Map<string, Block> {
  const blocks = new Map<string, Block>();
  let block: Block | undefined;
  for (const entity of entitiesOf(pairs)) {
    if (entity.type === 'BLOCK') {
      block = { base: point(entity, 10), entities: [] };
      blocks.set(text(entity, 2).toUpperCase(), block);
    } else if (entity.type === 'ENDBLK') block = undefined;
    else block?.entities.push(entity);
  }
  return blocks;
}

const layersOf = (pairs: readonly Pair[]) =>
  entitiesOf(pairs)
    .filter(({ type }) => type === 'LAYER')
    .map((entity) => ({
      name: text(entity, 2),
      // Eine negative Farbe heißt ausgeschaltet, das erste Bit gefroren.
      hidden: number(entity, 62, 7) < 0 || (number(entity, 70) & 1) === 1,
    }));

const all = ({ pairs }: Entity, code: number) =>
  pairs.filter(([found]) => found === code).map(([, value]) => value);
const text = (entity: Entity, code: number) => (all(entity, code)[0] ?? '').trim();
function number(entity: Entity, code: number, fallback = 0): number {
  const found = entity.pairs.find(([candidate]) => candidate === code);
  return found ? finite(found[1]) : fallback;
}
function finite(value: string): number {
  const result = Number(value);
  if (!Number.isFinite(result)) throw new ExchangeError('damaged');
  return result;
}
const point = (entity: Entity, code: number): Vec2 => [
  number(entity, code),
  number(entity, code + 10),
];
/** Alle Punkte einer Liste, in der sich x und y abwechseln. */
function points(entity: Entity, code: number): Vec2[] {
  const xs = all(entity, code).map(finite);
  const ys = all(entity, code + 10).map(finite);
  return xs.map((x, i): Vec2 => [x, ys[i] ?? 0]);
}

const multiply = (a: Matrix, b: Matrix): Matrix => [
  a[0] * b[0] + a[2] * b[1],
  a[1] * b[0] + a[3] * b[1],
  a[0] * b[2] + a[2] * b[3],
  a[1] * b[2] + a[3] * b[3],
  a[0] * b[4] + a[2] * b[5] + a[4],
  a[1] * b[4] + a[3] * b[5] + a[5],
];
const use = ([a, b, c, d, e, f]: Matrix, [x, y]: Vec2): Vec2 => [
  a * x + c * y + e,
  b * x + d * y + f,
];
const RADIANS = Math.PI / 180;

/** Bogen als Linienzug, höchstens 5 Grad je Stück. */
function arc([x, y]: Vec2, radius: number, from: number, to: number): Vec2[] {
  const count = Math.max(2, Math.ceil(Math.abs(to - from) / (5 * RADIANS)));
  return Array.from({ length: count + 1 }, (_, i): Vec2 => {
    const angle = from + ((to - from) * i) / count;
    return [x + radius * Math.cos(angle), y + radius * Math.sin(angle)];
  });
}

/** Verbindet Ecken. `bulge` ist der Tangens eines Viertels des Bogenwinkels. */
function joined(corners: readonly { at: Vec2; bulge: number }[], closed: boolean): Vec2[] {
  const result: Vec2[] = corners.length > 0 ? [corners[0]!.at] : [];
  const count = closed ? corners.length : corners.length - 1;
  for (let i = 0; i < count; i += 1) {
    const { at: a, bulge } = corners[i]!;
    const b = corners[(i + 1) % corners.length]!.at;
    const chord = Math.hypot(b[0] - a[0], b[1] - a[1]);
    if (Math.abs(bulge) > 1e-9 && chord > 0) {
      const angle = 4 * Math.atan(bulge);
      const radius = chord / 2 / Math.sin(angle / 2);
      const height = radius * Math.cos(angle / 2);
      const center: Vec2 = [
        (a[0] + b[0]) / 2 - ((b[1] - a[1]) / chord) * height,
        (a[1] + b[1]) / 2 + ((b[0] - a[0]) / chord) * height,
      ];
      const start = Math.atan2(a[1] - center[1], a[0] - center[0]);
      result.push(...arc(center, Math.abs(radius), start, start + angle).slice(1, -1));
    }
    result.push(b);
  }
  return result;
}

/** Punkte auf einer B-Spline-Kurve, nach de Boor. */
function spline(entity: Entity): Vec2[] {
  const fit = points(entity, 11);
  const controls = points(entity, 10);
  const knots = all(entity, 40).map(finite);
  const weights = all(entity, 41).map(finite);
  const degree = number(entity, 71, 3);
  if (controls.length <= degree || knots.length < controls.length + degree + 1)
    return fit.length > 1 ? fit : controls;
  const weighted = controls.map(([x, y], i): [number, number, number] => {
    const weight = weights[i] ?? 1;
    return [x * weight, y * weight, weight];
  });
  const result: Vec2[] = [];
  for (let span = degree; span < controls.length; span += 1) {
    const [from, to] = [knots[span]!, knots[span + 1]!];
    if (to <= from) continue;
    const steps = degree === 1 ? 1 : 8;
    for (let i = result.length === 0 ? 0 : 1; i <= steps; i += 1) {
      const t = from + ((to - from) * i) / steps;
      const active = weighted.slice(span - degree, span + 1).map((value) => [...value]);
      for (let round = 1; round <= degree; round += 1)
        for (let j = degree; j >= round; j -= 1) {
          const low = knots[j + span - degree]!;
          const high = knots[j + 1 + span - round]!;
          const part = high === low ? 0 : (t - low) / (high - low);
          active[j] = active[j]!.map(
            (value, axis) => (1 - part) * active[j - 1]![axis]! + part * value,
          );
        }
      const [x, y, weight] = active[degree]!;
      result.push([x! / weight!, y! / weight!]);
    }
  }
  return result;
}

const SILENT = new Set(['POINT', 'VIEWPORT', 'ATTDEF', 'SEQEND', 'XLINE', 'RAY']);

class Reader {
  private readonly layers: Drawing['layers'] = [];
  private readonly indices = new Map<string, number>();
  private readonly lines: Drawing['lines'] = [];
  private readonly texts: Drawing['texts'] = [];
  private readonly skipped: Record<string, number> = {};
  private count = 0;

  constructor(private readonly blocks: ReadonlyMap<string, Block>) {}

  addLayer(layer: { name: string; hidden: boolean }): number {
    const key = layer.name.toUpperCase();
    const known = this.indices.get(key);
    if (known !== undefined) return known;
    this.indices.set(key, this.layers.length);
    return this.layers.push(layer) - 1;
  }

  result(unit: number | undefined): Drawing {
    const min: Vec2 = [Infinity, Infinity];
    const max: Vec2 = [-Infinity, -Infinity];
    const grow = ([x, y]: Vec2) => {
      min[0] = Math.min(min[0], x);
      min[1] = Math.min(min[1], y);
      max[0] = Math.max(max[0], x);
      max[1] = Math.max(max[1], y);
    };
    for (const line of this.lines) line.points.forEach(grow);
    for (const { at } of this.texts) grow(at);
    if (min[0] > max[0]) throw new ExchangeError('empty');
    const used = new Set([...this.lines, ...this.texts].map(({ layer }) => layer));
    const kept = [...used].sort((a, b) => a - b);
    const next = new Map(kept.map((index, i) => [index, i]));
    const renamed = <T extends { layer: number }>(items: T[]) =>
      items.map((item) => ({ ...item, layer: next.get(item.layer)! }));
    return {
      layers: kept.map((index) => this.layers[index]!),
      lines: renamed(this.lines),
      texts: renamed(this.texts),
      ...(unit !== undefined && { unit }),
      bounds: { min, max },
      skipped: this.skipped,
    };
  }

  private line(layer: number, matrix: Matrix, list: readonly Vec2[]): void {
    if (list.length < 2) return;
    this.count += list.length;
    if (this.count > MAX_POINTS) throw new ExchangeError('too-large');
    this.lines.push({ layer, points: list.map((at) => use(matrix, at)) });
  }

  read(entity: Entity, outer: Matrix, parentLayer: string, depth: number): void {
    const { type } = entity;
    if (SILENT.has(type) || number(entity, 60) === 1) return;
    const own = text(entity, 8) || '0';
    // In einem Block übernimmt die Ebene „0“ die Ebene, auf der er liegt.
    const layerName = own === '0' ? parentLayer : own;
    const layer = this.addLayer({ name: layerName, hidden: false });
    // Eine Zeichnung von unten betrachtet ist gespiegelt.
    const mirrored = number(entity, 230, 1) < 0;
    const matrix = mirrored ? multiply(outer, [-1, 0, 0, 1, 0, 0]) : outer;
    switch (type) {
      case 'LINE':
        return this.line(layer, outer, [point(entity, 10), point(entity, 11)]);
      case 'LWPOLYLINE': {
        // Die Wölbung gehört zur Ecke davor und fehlt, wo es keine gibt.
        const corners: { at: Vec2; bulge: number }[] = [];
        for (const [code, value] of entity.pairs) {
          if (code === 10) corners.push({ at: [finite(value), 0], bulge: 0 });
          const corner = corners.at(-1);
          if (code === 20 && corner) corner.at[1] = finite(value);
          if (code === 42 && corner) corner.bulge = finite(value);
        }
        return this.line(layer, matrix, joined(corners, (number(entity, 70) & 1) === 1));
      }
      case 'POLYLINE': {
        const flags = number(entity, 70);
        // Flächennetze im Raum sind keine Linienzüge.
        if (flags & (16 | 64)) return this.skip('POLYLINE (Netz)');
        const corners = entity.children
          .filter((child) => child.type === 'VERTEX' && !(number(child, 70) & 16))
          .map((child) => ({ at: point(child, 10), bulge: number(child, 42) }));
        return this.line(layer, flags & 8 ? outer : matrix, joined(corners, (flags & 1) === 1));
      }
      case 'ARC': {
        const [from, to] = [number(entity, 50) * RADIANS, number(entity, 51) * RADIANS];
        const end = to > from ? to : to + 2 * Math.PI;
        return this.line(layer, matrix, arc(point(entity, 10), number(entity, 40), from, end));
      }
      case 'CIRCLE':
        return this.line(layer, matrix, arc(point(entity, 10), number(entity, 40), 0, 2 * Math.PI));
      case 'ELLIPSE': {
        const [center, major] = [point(entity, 10), point(entity, 11)];
        const ratio = number(entity, 40, 1) * (mirrored ? -1 : 1);
        const [from, to] = [number(entity, 41), number(entity, 42, 2 * Math.PI)];
        const end = to > from ? to : to + 2 * Math.PI;
        const unitArc = arc([0, 0], 1, from, end);
        // Mittelpunkt und Achse stehen hier schon in Weltkoordinaten.
        const place: Matrix = [
          major[0],
          major[1],
          -major[1] * ratio,
          major[0] * ratio,
          center[0],
          center[1],
        ];
        return this.line(layer, multiply(outer, place), unitArc);
      }
      case 'SPLINE':
        return this.line(layer, outer, spline(entity));
      case 'SOLID':
      case 'TRACE': {
        // Die dritte und vierte Ecke stehen in der Datei vertauscht.
        const [a, b, c, d] = [10, 11, 12, 13].map((code) => point(entity, code)) as [
          Vec2,
          Vec2,
          Vec2,
          Vec2,
        ];
        return this.line(layer, matrix, [a, b, d, c, a]);
      }
      case '3DFACE': {
        const corners = [10, 11, 12, 13].map((code) => point(entity, code));
        return this.line(layer, outer, [...corners, corners[0]!]);
      }
      case 'TEXT':
      case 'ATTRIB':
        if (type === 'ATTRIB' && number(entity, 70) & 1) return undefined;
        return this.text(layer, matrix, entity, text(entity, 1));
      case 'MTEXT':
        return this.text(layer, matrix, entity, [...all(entity, 3), ...all(entity, 1)].join(''));
      case 'DIMENSION': {
        // Wie ein Maß aussieht, hat das andere Programm als Block mitgeschrieben.
        const block = this.blocks.get(text(entity, 2).toUpperCase());
        if (!block || depth >= MAX_DEPTH) return this.skip('DIMENSION');
        for (const child of block.entities) this.read(child, outer, layerName, depth + 1);
        return undefined;
      }
      case 'INSERT':
        return this.insert(entity, matrix, layerName, depth);
      default:
        return this.skip(type);
    }
  }

  private insert(entity: Entity, matrix: Matrix, layer: string, depth: number): void {
    const block = this.blocks.get(text(entity, 2).toUpperCase());
    if (!block || depth >= MAX_DEPTH) return this.skip('INSERT');
    const [x, y] = point(entity, 10);
    const angle = number(entity, 50) * RADIANS;
    const [cos, sin] = [Math.cos(angle), Math.sin(angle)];
    const [sx, sy] = [number(entity, 41, 1), number(entity, 42, 1)];
    const columns = Math.max(1, number(entity, 70, 1));
    const rows = Math.max(1, number(entity, 71, 1));
    if (columns * rows > 10_000) throw new ExchangeError('too-large');
    for (let row = 0; row < rows; row += 1)
      for (let column = 0; column < columns; column += 1) {
        const [dx, dy] = [column * number(entity, 44), row * number(entity, 45)];
        const place: Matrix = [
          cos * sx,
          sin * sx,
          -sin * sy,
          cos * sy,
          x + cos * dx - sin * dy,
          y + sin * dx + cos * dy,
        ];
        const shifted = multiply(place, [1, 0, 0, 1, -block.base[0], -block.base[1]]);
        const next = multiply(matrix, shifted);
        for (const child of block.entities) {
          // Auch leere Blöcke ineinander können sich sonst ins Unendliche vervielfachen.
          this.count += 1;
          if (this.count > MAX_POINTS) throw new ExchangeError('too-large');
          this.read(child, next, layer, depth + 1);
        }
      }
    for (const child of entity.children) this.read(child, IDENTITY, layer, depth + 1);
    return undefined;
  }

  private text(layer: number, matrix: Matrix, entity: Entity, raw: string): void {
    const content = plainText(raw);
    if (content === '') return;
    // Ist der Text ausgerichtet, gilt der zweite Punkt.
    const aligned =
      entity.type !== 'MTEXT' && (number(entity, 72) !== 0 || number(entity, 73) !== 0);
    const at = aligned ? point(entity, 11) : point(entity, 10);
    const turn = Math.atan2(matrix[1], matrix[0]) / RADIANS;
    const size = Math.sqrt(Math.abs(matrix[0] * matrix[3] - matrix[1] * matrix[2]));
    this.texts.push({
      layer,
      at: use(matrix, at),
      height: number(entity, 40, 1) * size,
      angle: number(entity, 50) + turn,
      text: content,
    });
  }

  private skip(type: string): undefined {
    this.skipped[type] = (this.skipped[type] ?? 0) + 1;
    return undefined;
  }
}

/** Ohne Angaben zu Schrift und Farbe, mit ausgeschriebenen Sonderzeichen. */
const plainText = (raw: string): string =>
  raw
    .replace(/\\U\+([0-9a-f]{4})/gi, (_, hex: string) => String.fromCharCode(parseInt(hex, 16)))
    .replace(/%%([cdp])/gi, (_, code: string) => ({ c: 'Ø', d: '°', p: '±' })[code.toLowerCase()]!)
    .replace(/%%[uo]/gi, '')
    .replace(/\\P/g, ' ')
    .replace(/\\~/g, ' ')
    .replace(/\\[ACFfHQTWp][^;\\]*;/g, '')
    .replace(/\\S([^;]*);/g, (_, stacked: string) => stacked.replace(/[#^]/g, '/'))
    .replace(/\\[LlOoKk]/g, '')
    .replace(/[{}]/g, '')
    .replace(/\\\\/g, '\\')
    .trim();
