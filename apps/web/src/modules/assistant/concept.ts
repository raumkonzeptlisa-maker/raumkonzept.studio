import type { AssistantRoom, ConceptAnswer, ImageAnswer } from '@interior-studio/contracts';
import {
  furnish,
  newId,
  openingsOf,
  planOfLevel,
  type BoardItem,
  type Command,
  type LevelPlan,
  type ProjectDocument,
  type Region,
  type Spot,
} from '@interior-studio/core';
import { definitionOf, productFor, type ProductRecord } from '@/modules/library/project-library';

export interface RoomChoice {
  roomId: string;
  label: string;
  plan: LevelPlan;
  region: Region;
}

/** Räume mit geschlossenen Wänden. Nur dort lässt sich etwas aufstellen. */
export const roomChoices = (document: ProjectDocument): RoomChoice[] =>
  Object.values(document.entities.levels)
    .sort((a, b) => a.elevation - b.elevation)
    .flatMap(({ id }) => {
      const plan = planOfLevel(document, id)!;
      return plan.rooms.flatMap(({ room, region }) =>
        region
          ? [{ roomId: room.id, label: `${room.name}, ${plan.level.name}`, plan, region }]
          : [],
      );
    });

/** Was vom Raum hinausgeht: nur Maße und die Zahl der Öffnungen, auch nicht sein Name. */
export function roomFacts({ plan, region }: RoomChoice): AssistantRoom {
  const size = (axis: 0 | 1) => {
    const values = region.polygon.map((point) => point[axis]);
    return Math.round(Math.max(...values) - Math.min(...values));
  };
  const openings = openingsOf(plan, region);
  return {
    width: size(0),
    depth: size(1),
    height: plan.level.height,
    area: Math.round(region.area / 1e4) / 100,
    doors: openings.filter(({ kind }) => kind !== 'window').length,
    windows: openings.filter(({ kind }) => kind === 'window').length,
  };
}

/** Ein einzelnes Möbel aus einem Konzept. */
export interface Piece {
  key: string;
  record: ProductRecord;
  reason: string;
  /** Fehlt, wenn im Raum kein Platz dafür ist. */
  spot?: Spot;
}

/**
 * Stellt die Vorschläge probeweise auf. Den Platz sucht die App selbst, nie der Anbieter. Was nicht
 * gewählt ist, macht Platz für die anderen.
 */
export function piecesOf(
  { items }: Pick<ConceptAnswer, 'items'>,
  records: readonly ProductRecord[],
  { plan, region }: RoomChoice,
  skipped: ReadonlySet<string>,
): Piece[] {
  const pieces = items.flatMap(({ id, quantity, reason, at }) => {
    const record = records.find((candidate) => candidate.id === id);
    const size = record?.fields.size;
    if (!size) return [];
    return Array.from({ length: quantity }, (_, i) => ({
      key: `${id} ${i}`,
      record,
      reason: i === 0 ? reason : '',
      wish: { size, at },
    }));
  });
  const chosen = pieces.filter(({ key }) => !skipped.has(key));
  const spots = furnish(
    plan,
    region,
    chosen.map(({ wish }) => wish),
  );
  const spotOf = new Map(chosen.map(({ key }, i) => [key, spots[i]]));
  return pieces.map(({ key, record, reason }) => {
    const spot = spotOf.get(key);
    return { key, record, reason, ...(spot && { spot }) };
  });
}

/** Alle Möbel in einem Schritt, damit ein einziges „Rückgängig“ genügt. */
export function placePieces(
  document: ProjectDocument,
  levelId: string,
  pieces: readonly Piece[],
  orgId: string | undefined,
): { command: Command; ids: string[] } {
  const ids: string[] = [];
  const products = new Map<string, ReturnType<typeof productFor>>();
  const commands = pieces.flatMap(({ record, spot }): Command[] => {
    if (!spot) return [];
    const known = products.get(record.id);
    const { id, product } = known ?? productFor(document, record, undefined, orgId);
    products.set(record.id, { id });
    const definition = definitionOf(record.fields, undefined, id);
    if (!definition) return [];
    const bodyId = newId();
    ids.push(bodyId);
    return [
      {
        type: 'addBody',
        id: bodyId,
        definitionId: newId(),
        definition,
        ...(product && { product }),
        levelId,
        ...spot,
      },
    ];
  });
  return { command: { type: 'together', commands }, ids };
}

/** Ein neues Moodboard aus Titel, Farben und Materialien, auf Wunsch mit dem Bild dazu. */
export function boardOf(
  title: string,
  colors: ImageAnswer['colors'],
  materials: readonly string[],
  sha256?: string,
): Command {
  const items: BoardItem[] = [];
  const add = (item: Omit<BoardItem, 'id'>) => items.push({ id: newId(), ...item });
  add({ kind: 'text', text: title, x: 0.05, y: 0.04, width: 0.9, height: 0.07 });
  if (sha256) add({ kind: 'image', sha256, x: 0.05, y: 0.13, width: 0.4, height: 0.37 });
  const [left, across] = sha256 ? [0.5, 4] : [0.05, 8];
  colors.forEach(({ name, color }, i) => {
    const x = left + (i % across) * 0.112;
    const y = 0.13 + Math.floor(i / across) * 0.15;
    add({ kind: 'color', color, x, y, width: 0.1, height: 0.1 });
    add({ kind: 'text', text: name, x, y: y + 0.102, width: 0.11, height: 0.025 });
  });
  materials.slice(0, 6).forEach((text, i) => {
    add({ kind: 'text', text, x: left, y: 0.43 + i * 0.02, width: 0.44, height: 0.03 });
  });
  const name = title.trim().slice(0, 200) || 'Neues Moodboard';
  return { type: 'addBoard', id: newId(), board: { title: name, background: '#f4f2ec', items } };
}
