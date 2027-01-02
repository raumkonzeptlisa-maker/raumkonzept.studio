import {
  FURNITURE_TEMPLATES,
  isBoard,
  boxMesh,
  circle,
  meshProblem,
  meshVolume,
  placeAt,
  prismMesh,
  type Mesh,
  collisionsOf,
  createDocument,
  execute,
  newId,
  planOfLevel,
  startHistory,
  wallsAroundRoom,
  type Command,
  type DefinitionData,
  type History,
  type TemplateId,
  type Vec2,
} from '@interior-studio/core';
import { describe, expect, it } from 'vitest';
import { attempt } from '../src/app/texts';
import { furnitureFrom } from '../src/modules/model/furniture-search';
import { partRows, quantityLines } from '../src/modules/model/quantity-table';
import { addBodyCommand, repeatCommand } from '../src/modules/model/bodies';
import { defaultCamera, walkingCamera } from '../src/modules/model/ModelCanvas';
import {
  intoBody,
  loadShaping,
  meshOf,
  spotsOf,
  toolsFrom,
  tryShape,
} from '../src/modules/model/shape';
import { addLightCommand, describeSun, defaultLighting } from '../src/modules/model/lighting';
import { createdBy, dragCommand, removeCommand } from '../src/modules/plan/tools';

const AT = '2027-01-02T09:00:00.000Z';
const levelId = newId();
const run = (history: History, command: Command) => execute(history, command, AT);
const room = (width = 4000, depth = 3000) => {
  const document = createDocument({ id: newId(), number: '1', title: 'T', at: AT });
  const base = run(startHistory(document), {
    type: 'addLevel',
    id: levelId,
    name: 'EG',
    elevation: 0,
    height: 2500,
  });
  const walls = wallsAroundRoom(undefined, [0, 0], [width, depth], 200);
  return run(base, {
    type: 'addWalls',
    levelId,
    walls: walls.map((wall) => ({ ...wall, id: newId() })),
    room: { id: newId(), name: 'Raum', at: [width / 2, depth / 2] },
  });
};
const plan = ({ document }: History) => planOfLevel(document, levelId)!;
const box: DefinitionData = { kind: 'box', name: 'Q', size: [600, 600, 800], color: '#808080' };
const add = (history: History, definition: DefinitionData = box) =>
  run(history, addBodyCommand(history, plan(history), definition));

describe('Körper aufstellen', () => {
  it('sucht freie Plätze und meldet erst Überschneidungen, wenn keiner mehr da ist', () => {
    let history = room();
    for (let i = 0; i < 8; i += 1) history = add(history);
    expect(plan(history).bodies).toHaveLength(8);
    expect(collisionsOf(plan(history))).toEqual([]);
    const full = add(room(700, 700));
    expect(collisionsOf(plan(full))).toEqual([]);
    expect(collisionsOf(plan(add(full))).length).toBeGreaterThan(0);
  });

  it('die Kopie steht ohne Lücke daneben, auch gedreht', () => {
    const first = add(room());
    const { placement } = plan(first).bodies[0]!;
    const turned = run(first, {
      type: 'updatePlacement',
      id: placement.id,
      changes: { rotation: 90 },
    });
    const command = repeatCommand(plan(turned), placement.id)!;
    const copied = run(turned, command);
    const [x, y] = placement.transform.position;
    expect(plan(copied).bodies[1]!.placement.transform).toEqual({
      position: [x, y + 600, 0],
      rotation: 90,
    });
    expect(collisionsOf(plan(copied))).toEqual([]);
    expect(createdBy(command)).toMatchObject({ layer: 'furniture' });
  });

  it('ziehen rückt an die Wand, in Plan und Modell mit demselben Befehl', () => {
    const history = add(room());
    const { placement } = plan(history).bodies[0]!;
    const [x, y] = placement.transform.position;
    const grip = { kind: 'body', layer: 'furniture', id: placement.id } as const;
    const drag = (to: Vec2) =>
      dragCommand(plan(history), grip, [x, y], to, { point: to, kind: 'grid' });
    expect(drag([x + 123, y])).toMatchObject({ changes: { position: [x + 120, y, 0] } });
    expect(drag([x, 2750])).toMatchObject({ changes: { position: [x, 2700, 0], rotation: 0 } });
    expect(drag([x, y])).toBeUndefined();
    const removed = run(history, removeCommand({ layer: 'furniture', ids: [placement.id] })!);
    expect(plan(removed).bodies).toEqual([]);
  });
});

describe('Blick ins Modell', () => {
  it('beim Gehen steht man im Raum und sieht in seine Tiefe', () => {
    const { position, target } = walkingCamera(plan(room()), undefined);
    expect(position[2]).toBe(1600);
    for (const axis of [0, 1]) {
      expect(position[axis]).toBeGreaterThan(200);
      expect(position[axis]).toBeLessThan([4000, 3000][axis]!);
    }
    const middle = [2000 - position[0], 1500 - position[1]];
    const ahead = [target[0] - position[0], target[1] - position[1]];
    expect(middle[0]! * ahead[0]! + middle[1]! * ahead[1]!).toBeGreaterThan(0);
  });

  it('auch ein leeres Geschoss hat einen Blick', () => {
    const empty = plan(
      run(room(), { type: 'addLevel', id: newId(), name: 'OG', elevation: 2500, height: 2500 }),
    );
    expect(
      defaultCamera(
        { ...empty, walls: new Map(), regions: [], rooms: [], joints: [], openings: [] },
        1,
      ).position.every(Number.isFinite),
    ).toBe(true);
    expect(walkingCamera({ ...empty, regions: [], rooms: [] }, undefined).position).toEqual([
      0, 0, 1600,
    ]);
  });
});

describe('Möbel und Mengen', () => {
  it('jede Vorlage findet im Raum Platz und erscheint in Mengen und Stückliste', () => {
    for (const id of Object.keys(FURNITURE_TEMPLATES) as TemplateId[]) {
      const history = add(room(), furnitureFrom(id));
      expect(collisionsOf(plan(history))).toEqual([]);
      const pieces = quantityLines(history.document).filter(({ unit }) => unit === 'Stück');
      expect(pieces).toMatchObject([{ label: FURNITURE_TEMPLATES[id].name, amount: 1 }]);
      const count = partRows(history.document)
        .slice(1)
        .reduce((sum, row) => sum + Number(row[2]), 0);
      expect(count).toBe(plan(history).bodies[0]!.parts!.filter(isBoard).length);
    }
  });

  it('eine unlösbare Eingabe wird in verständlichen Worten abgelehnt', () => {
    const history = add(room(), furnitureFrom('cabinet'));
    const id = plan(history).bodies[0]!.definition.id;
    const refusal = (value: string | number) =>
      attempt(() => {
        run(history, { type: 'updateDefinition', id, changes: { parameters: { platte: value } } });
      });
    expect(refusal(22)).toBeUndefined();
    expect(refusal('dicke + 1')).toContain('„dicke“ gibt es bei diesem Möbel nicht');
    expect(refusal('feldbreite / 2')).toContain('platte → feldbreite → platte');
    expect(refusal('2 +')).toContain('nicht lesbar');
    expect(refusal(2000)).toContain('geht das Möbel nicht auf');
  });
});

describe('Form bearbeiten', () => {
  const stand = (rotation = 0) => {
    const history = add(room(), {
      kind: 'box',
      name: 'Q',
      size: [600, 400, 800],
      color: '#808080',
    });
    const [body] = plan(history).bodies;
    return rotation === 0
      ? history
      : run(history, { type: 'updatePlacement', id: body!.placement.id, changes: { rotation } });
  };

  it('alle Stellen eines Quaders haben einen eindeutigen Namen, Rundungen zählen nicht einzeln', () => {
    const { faces, edges, corners } = spotsOf(boxMesh([600, 400, 800]));
    expect(faces.map(({ name }) => name).sort()).toEqual(
      ['Hinten', 'Links', 'Oben', 'Rechts', 'Unten', 'Vorn'].sort(),
    );
    expect(new Set(edges.map(({ name }) => name)).size).toBe(12);
    expect(new Set(corners.map(({ name }) => name)).size).toBe(8);
    const round = spotsOf(prismMesh(circle(600), 700));
    expect(round.faces.map(({ name }) => name).sort()).toEqual(['Oben', 'Unten']);
  });

  it('rechnet Stellen im Geschoss in die Maße des Körpers zurück, auch gedreht', () => {
    for (const rotation of [0, 90, 37]) {
      const { placement, definition } = plan(stand(rotation)).bodies[0]!;
      const there = placeAt(placement.transform, definition.size)([10, 20, 30]);
      intoBody(
        placement.transform,
        definition.size,
      )(there).forEach((value, axis) => expect(value).toBeCloseTo([10, 20, 30][axis]!, 6));
    }
  });

  it('zieht ein Möbel von einem Körper ab, Teil für Teil', async () => {
    await loadShaping();
    let history = stand(90);
    const box = plan(history).bodies[0]!;
    const definition = furnitureFrom('shelf');
    history = run(history, {
      type: 'addBody',
      id: newId(),
      definitionId: newId(),
      definition,
      levelId,
      position: box.placement.transform.position,
      rotation: 0,
    });
    const other = plan(history).bodies.find(({ parts }) => parts)!;
    const result = tryShape((shaper) =>
      shaper.combine(meshOf(box.definition)!, toolsFrom(box, other), 'subtract'),
    );
    expect(result).toHaveProperty('mesh');
    const { mesh } = result as { mesh: Mesh };
    expect(meshProblem(mesh)).toBeUndefined();
    expect(meshVolume(mesh)).toBeLessThan(600 * 400 * 800);
    const after = run(history, { type: 'reshape', id: box.definition.id, ...mesh });
    expect(quantityLines(after.document).some(({ unit }) => unit === 'm³')).toBe(true);
    expect(tryShape((shaper) => shaper.pushPull(boxMesh([100, 100, 100]), 0, -500))).toEqual({
      error: 'Es bleibt nichts übrig.',
    });
  });
});

describe('Leuchten', () => {
  it('hängen im Raum unter der Decke und lassen sich im Plan verschieben und entfernen', () => {
    let history = room();
    const command = addLightCommand(plan(history), undefined, 'lamp');
    history = run(history, command);
    const { id, position } = plan(history).lights[0]!;
    expect(position[2]).toBe(2100);
    expect(createdBy(command)).toEqual({ layer: 'lights', ids: [id] });
    const next = addLightCommand(plan(history), undefined, 'spot');
    expect(next.light.position[0]).not.toBe(position[0]);
    const at: Vec2 = [position[0], position[1]];
    const moved = dragCommand(
      plan(history),
      { kind: 'body', layer: 'lights', id },
      at,
      [1000, 1000],
      {
        point: [1000, 1000],
        kind: 'grid',
      },
    );
    history = run(history, moved!);
    expect(plan(history).lights[0]!.position).toEqual([1000, 1000, 2100]);
    history = run(history, removeCommand({ layer: 'lights', ids: [id] })!);
    expect(plan(history).lights).toHaveLength(0);
  });

  it('beschreibt den Sonnenstand in Worten', () => {
    const noon = { ...defaultLighting(new Date()), at: '2027-06-21T11:07:00.000Z' };
    expect(describeSun(noon)).toBe('Die Sonne steht im Süden, 61 Grad hoch.');
    expect(describeSun({ ...noon, at: '2027-06-21T23:00:00.000Z' })).toContain('Horizont');
  });
});
