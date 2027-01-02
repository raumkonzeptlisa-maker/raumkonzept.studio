import type { ProjectDocument } from './document/schema';
import type { PartGroup } from './furniture/parts';
import { groupParts, isBoard } from './furniture/parts';
import { meshVolume } from './space/mesh';
import { planOfLevel, type LevelPlan } from './space/plan';
import type { Region } from './space/analyze';
import { dot, minus, unit } from './space/vec';

export type QuantityKind = 'floor' | 'wall' | 'board' | 'piece' | 'volume';
/** Eine Zeile der Mengenliste. Gerechnet wird immer neu, gespeichert nie. */
export interface Quantity {
  /** Bleibt gleich, solange es dieselbe Sache ist. */
  key: string;
  kind: QuantityKind;
  /** Name des Raums oder des Möbels. */
  label: string;
  levelId: string;
  roomId?: string;
  definitionId?: string;
  materialId?: string;
  /** Platz am Möbel und Plattendicke, nur bei Platten. */
  slot?: string;
  thickness?: number;
  /** Quadratmillimeter, bei Stücken die Anzahl, bei freien Körpern Kubikmillimeter. */
  amount: number;
}

/**
 * Böden und Wandflächen je Raum, Platten je Möbel und Stückzahlen. Wandflächen sind die
 * Innenseiten ohne Öffnungen und ohne Leibungen.
 */
export function quantitiesOf(document: ProjectDocument): Quantity[] {
  const rows = new Map<string, Quantity>();
  const add = (row: Omit<Quantity, 'key'>) => {
    if (!(row.amount > 0)) return;
    const { amount, label, ...rest } = row;
    const key = JSON.stringify(
      Object.entries(rest)
        .filter(([, value]) => value !== undefined)
        .sort(([a], [b]) => (a < b ? -1 : 1)),
    );
    const known = rows.get(key);
    if (known) known.amount += amount;
    else rows.set(key, { ...rest, key, label, amount });
  };
  for (const levelId of Object.keys(document.entities.levels)) {
    const plan = planOfLevel(document, levelId)!;
    for (const { room, region } of plan.rooms) {
      if (!region) continue;
      const base = { label: room.name, levelId, roomId: room.id };
      add({
        ...base,
        kind: 'floor',
        ...(room.floorMaterialId && { materialId: room.floorMaterialId }),
        amount: region.area,
      });
      for (const { materialId, area } of wallAreas(plan, region))
        add({ ...base, kind: 'wall', ...(materialId && { materialId }), amount: area });
    }
    for (const { definition, parts } of plan.bodies) {
      const base = { label: definition.name, levelId, definitionId: definition.id };
      add({ ...base, kind: 'piece', amount: 1 });
      if (definition.kind === 'mesh')
        add({
          ...base,
          kind: 'volume',
          ...(definition.materialId && { materialId: definition.materialId }),
          amount: meshVolume(definition),
        });
      if (definition.kind !== 'furniture') continue;
      for (const { slot, size } of (parts ?? []).filter(isBoard)) {
        const [length, width, thickness] = [...size].sort((a, b) => b - a) as [
          number,
          number,
          number,
        ];
        const materialId = definition.materials?.[slot];
        add({
          ...base,
          kind: 'board',
          slot,
          thickness,
          ...(materialId && { materialId }),
          amount: length * width,
        });
      }
    }
  }
  return [...rows.values()];
}

function wallAreas(plan: LevelPlan, region: Region) {
  let last = [...region.edges].reverse().find(({ on }) => on)?.on;
  return region.edges.map(({ from, to, on }) => {
    // Absätze und Stirnseiten gehören zur Wand davor.
    last = on ?? last;
    const wall = last && plan.walls.get(last.wallId)?.wall;
    const height = wall?.height ?? plan.level.height;
    let area = Math.hypot(to[0] - from[0], to[1] - from[1]) * height;
    if (wall && on) {
      const direction = unit(minus(wall.end, wall.start));
      const ends = [from, to].map((point) => dot(minus(point, wall.start), direction));
      const [start, end] = [Math.min(...ends), Math.max(...ends)];
      for (const opening of plan.openings) {
        if (opening.wallId !== wall.id) continue;
        const { offset, width, sill } = opening;
        const visible = Math.min(end, offset + width) - Math.max(start, offset);
        const tall = Math.min(height, sill + opening.height) - Math.min(height, sill);
        area -= Math.max(0, visible) * tall;
      }
    }
    return { materialId: wall?.materialId, area: Math.max(0, area) };
  });
}

/** Stückliste eines Geschosses oder des ganzen Projekts: gleiche Teile gleicher Möbel zusammen. */
export function partListOf(
  document: ProjectDocument,
): (PartGroup & { furniture: string; definitionId: string; materialId?: string })[] {
  const counts = new Map<string, number>();
  const found = new Map<string, LevelPlan['bodies'][number]>();
  for (const levelId of Object.keys(document.entities.levels))
    for (const body of planOfLevel(document, levelId)!.bodies) {
      counts.set(body.definition.id, (counts.get(body.definition.id) ?? 0) + 1);
      found.set(body.definition.id, body);
    }
  return [...found].flatMap(([definitionId, { definition, parts }]) =>
    definition.kind !== 'furniture' || !parts
      ? []
      : groupParts(parts.filter(isBoard)).map((group) => {
          const materialId = definition.materials?.[group.slot];
          return {
            ...group,
            count: group.count * counts.get(definitionId)!,
            furniture: definition.name,
            definitionId,
            ...(materialId && { materialId }),
          };
        }),
  );
}
