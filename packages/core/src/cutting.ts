import type { ProjectDocument } from './document/schema';
import type { PartGroup } from './furniture/parts';
import { partListOf } from './quantities';

/** Womit zugeschnitten wird. Gilt fürs ganze Projekt, Plattenmaße je Material und Dicke. */
export interface CuttingSettings {
  /** Breite des Sägeblatts. */
  kerf: number;
  /** So viel fällt ringsum vom Rand der Platte weg. */
  trim: number;
  /** Dicke des Kantenmaterials, die vom Zuschnitt abgeht. Null, wenn sie aufträgt. */
  edge: number;
  boards: Record<string, BoardSettings>;
}
export interface BoardSettings {
  length: number;
  width: number;
  /** Mit Maserung liegt jedes Teil längs und wird nicht gedreht. */
  grain: boolean;
}
export const DEFAULT_CUTTING: CuttingSettings = { kerf: 4, trim: 10, edge: 0, boards: {} };
/** Übliches Format einer beschichteten Spanplatte. */
export const DEFAULT_BOARD: BoardSettings = { length: 2800, width: 2070, grain: false };

export interface CutPart {
  /** Nummer in der Zuschnittliste. */
  position: number;
  furniture: string;
  label: string;
  count: number;
  /** Fertigmaß und Zuschnittmaß, Länge zuerst. */
  finished: [number, number];
  cut: [number, number];
  edges?: PartGroup['edges'];
}
export interface PlacedPart {
  position: number;
  x: number;
  y: number;
  /** Ausdehnung längs und quer auf der Platte. */
  length: number;
  width: number;
  turned: boolean;
}
export interface BoardPlan {
  parts: PlacedPart[];
  /** Gerade Schnitte von Kante zu Kante, in der Reihenfolge, in der gesägt wird. */
  cuts: { x: number; y: number; length: number; along: boolean }[];
}
export interface CuttingGroup {
  /** Material und Dicke. Unter diesem Schlüssel stehen auch die Plattenmaße. */
  key: string;
  materialId?: string;
  slot: string;
  thickness: number;
  board: BoardSettings;
  parts: CutPart[];
  plans: BoardPlan[];
  /** Nummern der Teile, die auf keine Platte passen. */
  tooLarge: number[];
  /** Fläche der Teile geteilt durch die Fläche der Platten, 0 bis 1. */
  used: number;
  /** Kantenmaterial in Metern. */
  edging: number;
}

const round = (value: number) => Math.round(value * 10) / 10;

/** Zuschnittliste und Plattenaufteilung eines Projekts. Dieselbe Eingabe ergibt dieselbe Lösung. */
export function cuttingOf(
  document: ProjectDocument,
  settings: CuttingSettings = DEFAULT_CUTTING,
): CuttingGroup[] {
  const groups = new Map<string, CuttingGroup>();
  let position = 0;
  for (const { furniture, label, slot, count, size, edges, materialId } of partListOf(document)) {
    const [length, width, thickness] = size;
    const key = `${materialId ?? slot}:${thickness}`;
    const group = groups.get(key) ?? {
      key,
      ...(materialId && { materialId }),
      slot,
      thickness,
      board: settings.boards[key] ?? DEFAULT_BOARD,
      parts: [],
      plans: [],
      tooLarge: [],
      used: 0,
      edging: 0,
    };
    groups.set(key, group);
    position += 1;
    group.parts.push({
      position,
      furniture,
      label,
      count,
      finished: [length, width],
      cut: [
        Math.max(1, round(length - (edges?.short ?? 0) * settings.edge)),
        Math.max(1, round(width - (edges?.long ?? 0) * settings.edge)),
      ],
      ...(edges && { edges }),
    });
    group.edging += (count * (length * (edges?.long ?? 0) + width * (edges?.short ?? 0))) / 1000;
  }
  for (const group of groups.values()) {
    const { length, width } = group.board;
    const { plans, tooLarge } = nestedOnce(group.parts, group.board, settings);
    Object.assign(group, { plans, tooLarge, edging: Math.round(group.edging * 100) / 100 });
    const area = plans
      .flatMap(({ parts }) => parts)
      .reduce((sum, part) => sum + part.length * part.width, 0);
    group.used = plans.length === 0 ? 0 : area / (plans.length * length * width);
  }
  return [...groups.values()];
}

/** Die letzten Aufteilungen. Wer nur Möbel verschiebt, wartet nicht jedes Mal auf dieselbe Lösung. */
const nested = new Map<string, ReturnType<typeof nestParts>>();
const MAX_NESTED = 50;
function nestedOnce(...[parts, board, { kerf, trim }]: Parameters<typeof nestParts>) {
  const pieces = parts.map(({ position, cut, count }) => [position, ...cut, count]);
  const key = JSON.stringify([pieces, board.length, board.width, board.grain, kerf, trim]);
  const known = nested.get(key);
  if (known) return known;
  const result = nestParts(parts, board, { kerf, trim });
  const [oldest] = nested.keys();
  if (oldest !== undefined && nested.size >= MAX_NESTED) nested.delete(oldest);
  nested.set(key, result);
  return result;
}

interface Free {
  x: number;
  y: number;
  length: number;
  width: number;
}
interface Piece {
  position: number;
  length: number;
  width: number;
}
type Choice = { board: number; free: number; turned: boolean; score: number };

/**
 * Verteilt Teile auf Platten, mit geraden Schnitten von Kante zu Kante, wie sie eine Plattensäge
 * braucht. Probiert mehrere Reihenfolgen und Schnittrichtungen und behält die mit den wenigsten
 * Platten, bei Gleichstand die mit dem größten zusammenhängenden Rest. Das Ergebnis ist gut, aber
 * nicht beweisbar das beste: Das ginge nur mit Rechenzeiten, die niemand abwartet.
 */
export function nestParts(
  parts: readonly Pick<CutPart, 'position' | 'cut' | 'count'>[],
  board: BoardSettings,
  { kerf, trim }: Pick<CuttingSettings, 'kerf' | 'trim'>,
): { plans: BoardPlan[]; tooLarge: number[] } {
  const [length, width] = [board.length - 2 * trim, board.width - 2 * trim];
  const fits = (l: number, w: number) => l <= length && w <= width;
  const tooLarge: number[] = [];
  const pieces: Piece[] = [];
  for (const { position, cut, count } of parts) {
    const [l, w] = cut;
    if (!fits(l, w) && (board.grain || !fits(w, l))) tooLarge.push(position);
    else for (let i = 0; i < count; i += 1) pieces.push({ position, length: l, width: w });
  }
  const orders: ((a: Piece, b: Piece) => number)[] = [
    (a, b) => b.length * b.width - a.length * a.width || b.length - a.length,
    (a, b) => b.length - a.length || b.width - a.width,
    (a, b) => b.width - a.width || b.length - a.length,
    (a, b) => b.length + b.width - a.length - a.width || b.length - a.length,
  ];
  let best: { plans: BoardPlan[]; rest: number } | undefined;
  for (const order of orders) {
    const sorted = pieces.map((piece, index) => ({ piece, index }));
    sorted.sort((a, b) => order(a.piece, b.piece) || a.index - b.index);
    for (const variant of VARIANTS) {
      const result = pack(
        sorted.map(({ piece }) => piece),
        { length, width, trim, kerf, grain: board.grain, ...variant },
      );
      const better =
        !best ||
        result.plans.length < best.plans.length ||
        (result.plans.length === best.plans.length && result.rest > best.rest);
      if (better) best = result;
    }
  }
  return { plans: best?.plans ?? [], tooLarge };
}

interface Sheet {
  free: Free[];
  plan: BoardPlan;
}
interface PackOptions {
  length: number;
  width: number;
  trim: number;
  kerf: number;
  grain: boolean;
  /** Wie ein Rest geteilt wird: der kürzere oder längere zuerst, oder so, dass mehr übrig bleibt. */
  rule: 'short' | 'long' | 'rest';
  /** Dreht ein Teil nur, wenn es anders auf keine angefangene Platte passt. */
  steady: boolean;
}
const VARIANTS = (['short', 'long', 'rest'] as const).flatMap((rule) =>
  [true, false].map((steady) => ({ rule, steady })),
);

function pack(pieces: readonly Piece[], options: PackOptions) {
  const { length, width, trim, kerf, grain, rule, steady } = options;
  const sheets: Sheet[] = [];
  // Reste werden nur kleiner. Wo ein Maß einmal nicht passte, passt es auch später nicht.
  const firstBoard = new Map<string, number>();
  const find = (piece: Piece): Choice | undefined => {
    let best: Choice | undefined;
    const size = `${piece.length} ${piece.width}`;
    for (let board = firstBoard.get(size) ?? 0; board < sheets.length; board += 1) {
      const { free } = sheets[board]!;
      for (const [index, space] of free.entries())
        for (const turned of grain ? [false] : [false, true]) {
          const [l, w] = turned ? [piece.width, piece.length] : [piece.length, piece.width];
          if (l > space.length || w > space.width) continue;
          const score = Math.min(space.length - l, space.width - w) + (steady && turned ? 1e6 : 0);
          if (!best || score < best.score) best = { board, free: index, turned, score };
        }
      // Erst eine Platte füllen, dann die nächste. So bleibt der größte Rest auf der letzten.
      if (best) {
        firstBoard.set(size, board);
        return best;
      }
    }
    firstBoard.set(size, sheets.length);
    return best;
  };
  for (const piece of pieces) {
    let found = find(piece);
    if (!found) {
      sheets.push({
        free: [{ x: trim, y: trim, length, width }],
        plan: { parts: [], cuts: [] },
      });
      found = find(piece)!;
    }
    const sheet = sheets[found.board]!;
    const space = sheet.free.splice(found.free, 1)[0]!;
    const { turned } = found;
    const [l, w] = turned ? [piece.width, piece.length] : [piece.length, piece.width];
    const { x, y } = space;
    sheet.plan.parts.push({ position: piece.position, x, y, length: l, width: w, turned });
    const [restL, restW] = [space.length - l, space.width - w];
    // Was schmaler als der Schnitt ist, fällt mit ihm weg.
    const [right, above] = [Math.max(0, restL - kerf), Math.max(0, restW - kerf)];
    const across =
      rule === 'rest'
        ? right * space.width + above * l >= right * w + above * space.length
        : rule === 'short'
          ? restL >= restW
          : restL < restW;
    const cut = (along: boolean, at: [number, number], size: number) =>
      sheet.plan.cuts.push({ x: at[0], y: at[1], length: size, along });
    if (across) {
      // Zuerst quer über die ganze Breite: Rechts bleibt ein voller Streifen.
      if (restL > 0) cut(false, [x + l, y], space.width);
      if (restW > 0) cut(true, [x, y + w], l);
      sheet.free.push(
        { x: x + l + kerf, y, length: right, width: space.width },
        { x, y: y + w + kerf, length: l, width: above },
      );
    } else {
      if (restW > 0) cut(true, [x, y + w], space.length);
      if (restL > 0) cut(false, [x + l, y], w);
      sheet.free.push(
        { x, y: y + w + kerf, length: space.length, width: above },
        { x: x + l + kerf, y, length: right, width: w },
      );
    }
    sheet.free = sheet.free.filter((space) => space.length > 0 && space.width > 0);
  }
  const rest = Math.max(
    0,
    ...(sheets.at(-1)?.free ?? []).map((space) => space.length * space.width),
  );
  return { plans: sheets.map(({ plan }) => plan), rest };
}
