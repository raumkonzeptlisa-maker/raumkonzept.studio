import {
  collisionsOf,
  execute,
  labelPoint,
  newId,
  planOfLevel,
  vec,
  type Command,
  type DefinitionData,
  type History,
  type LevelPlan,
  type Point3,
  type Vec2,
} from '@interior-studio/core';

/** Kopie eines Artikels, die mit dem Körper in das Projekt kommt. */
export type NewProduct = Extract<Command, { type: 'addBody' }>['product'];

/** Ein freier Platz auf dem Boden: zuerst im gewünschten Raum, dann rundherum in Schritten. */
export function addBodyCommand(
  history: History,
  plan: LevelPlan,
  definition: DefinitionData,
  roomId?: string,
  product?: NewProduct,
  /** Höhe über dem Boden, zum Beispiel für Hängeschränke und Pendelleuchten. */
  elevation = 0,
): Command {
  const region =
    plan.rooms.find(({ room, region }) => region && room.id === roomId)?.region ?? plan.regions[0];
  const start: Vec2 = region ? labelPoint(region) : [0, 0];
  const command = (position: Point3): Extract<Command, { type: 'addBody' }> => ({
    type: 'addBody',
    id: newId(),
    definitionId: newId(),
    definition,
    ...(product && { product }),
    levelId: plan.level.id,
    position,
    rotation: 0,
  });
  for (const at of around(start, 250, 400)) {
    if (region && !vec.contains(region.polygon, at)) continue;
    const candidate = command([Math.round(at[0]), Math.round(at[1]), elevation]);
    if (!collides(history, plan, candidate, candidate.id)) return candidate;
  }
  // Alles steht voll: dann in die Mitte. Der Hinweis auf die Überschneidung erscheint von selbst.
  return command([Math.round(start[0]), Math.round(start[1]), elevation]);
}

/** Die Kopie steht daneben, in der Richtung der eigenen Breite. */
export function repeatCommand(plan: LevelPlan, placementId: string): Command | undefined {
  const body = plan.bodies.find(({ placement }) => placement.id === placementId);
  if (!body) return undefined;
  const [a, b] = body.footprint as [Vec2, Vec2];
  const [x, y, z] = body.placement.transform.position;
  const [right, up] = vec.minus(b, a);
  return { type: 'repeatBody', id: newId(), placementId, position: [x + right, y + up, z] };
}

function collides(history: History, plan: LevelPlan, command: Command, id: string): boolean {
  const { document } = execute(history, command, new Date(0).toISOString());
  const next = planOfLevel(document, plan.level.id);
  // Hier zählen ganze Quader: Ein neuer Stuhl soll nicht versteckt unter einem Tisch stehen.
  return (
    next !== undefined &&
    collisionsOf(next, { whole: true }).some((hit) => hit.id === id || hit.other === id)
  );
}

/** Punkte in wachsenden Quadraten um einen Anfang. */
function* around(start: Vec2, step: number, count: number): Generator<Vec2> {
  yield start;
  let [x, y, dx, dy] = [0, 0, 1, 0];
  let [run, left, turns] = [1, 1, 0];
  for (let i = 0; i < count; i += 1) {
    x += dx;
    y += dy;
    yield [start[0] + x * step, start[1] + y * step];
    left -= 1;
    if (left > 0) continue;
    [dx, dy] = [-dy, dx];
    turns += 1;
    if (turns % 2 === 0) run += 1;
    left = run;
  }
}
