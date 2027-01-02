import type { Material, PlanLayer } from '../document/schema';
import { colorOf, isClear } from './looks';
import type { Mesh } from './mesh';
import { placeAt, type LevelPlan } from './plan';
import { solidMesh, solidsOf, type SolidKind } from './solids';

/** Ein Bauteil oder Möbel mit allen seinen Körpern, in Millimetern ab dem Fußboden. */
export interface ExchangePart {
  kind: SolidKind;
  /** Wand, Öffnung, Raum oder aufgestellter Körper. Fehlt bei Füllstücken. */
  id: string | undefined;
  solids: { mesh: Mesh; color: string; opacity: number }[];
}

const LAYERS: Record<SolidKind, PlanLayer> = {
  wall: 'walls',
  floor: 'rooms',
  ceiling: 'rooms',
  glass: 'openings',
  door: 'openings',
  body: 'furniture',
};

/** Ein Geschoss für Programme, die echte Körper erwarten. Modelle aus Dateien werden Quader. */
export function exchangeParts(
  plan: LevelPlan,
  materials: Readonly<Record<string, Material>>,
  hidden: ReadonlySet<PlanLayer> = new Set(),
): ExchangePart[] {
  const bodies = new Map(plan.bodies.map((body) => [body.placement.id, body]));
  const parts = new Map<string, ExchangePart>();
  for (const solid of solidsOf(plan)) {
    const { kind, id } = solid;
    if (hidden.has(LAYERS[kind])) continue;
    const key = `${kind}:${id ?? parts.size}`;
    const part = parts.get(key) ?? { kind, id, solids: [] };
    parts.set(key, part);
    const body = id === undefined ? undefined : bodies.get(id);
    let mesh = solidMesh(solid);
    if (body?.definition.kind === 'mesh') {
      const { points, faces, size } = body.definition;
      mesh = { points: points.map(placeAt(body.placement.transform, size)), faces };
    }
    part.solids.push({
      mesh,
      color: colorOf(solid, body, materials),
      opacity: isClear(solid) ? 0.35 : 1,
    });
  }
  return [...parts.values()];
}
