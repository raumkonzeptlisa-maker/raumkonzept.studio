import {
  buildingCommand,
  createDocument,
  execute,
  FURNITURE_TEMPLATES,
  newId,
  planOfLevel,
  startHistory,
  wallsAroundRoom,
  type Command,
  type DefinitionData,
  type ProjectDocument,
} from '@interior-studio/core';
import { describe, expect, it } from 'vitest';
import { ifcGuid, writeIfc } from '../src/index';
import { readIfc } from '../src/exchange/ifc-read';

const AT = '2027-01-02T09:00:00.000Z';
const NAMES = {
  wall: 'Wand',
  door: 'Tür',
  window: 'Fenster',
  passage: 'Durchgang',
  corner: 'Wandecke',
  light: 'Leuchte',
};
const encode = (text: string) => new TextEncoder().encode(text);

function house(): { document: ProjectDocument; level: string; door: string } {
  const [level, door] = [newId(), newId()];
  const walls = wallsAroundRoom(undefined, [0, 0], [4000, 3000], 240).map((wall) => ({
    ...wall,
    id: newId(),
  }));
  const commands: Command[] = [
    { type: 'addLevel', id: level, name: 'Erdgeschoss', elevation: 0, height: 2600 },
    {
      type: 'addLevel',
      id: newId(),
      name: 'Öffentliches Obergeschoss',
      elevation: 2900,
      height: 2400,
    },
    { type: 'addWalls', levelId: level, walls },
    {
      type: 'addOpening',
      id: door,
      opening: {
        kind: 'door',
        wallId: walls[0]!.id,
        offset: 1000,
        width: 885,
        height: 2010,
        sill: 0,
        hinge: 'end',
        opensTo: 'right',
      },
    },
    {
      type: 'addOpening',
      id: newId(),
      opening: {
        kind: 'window',
        wallId: walls[1]!.id,
        offset: 700,
        width: 1200,
        height: 1300,
        sill: 900,
      },
    },
    {
      type: 'addRoom',
      id: newId(),
      levelId: level,
      name: 'Küche',
      number: '0.1',
      at: [2000, 1500],
    },
    {
      type: 'addBody',
      id: newId(),
      definitionId: newId(),
      definition: {
        kind: 'box',
        name: "Schrank 'groß'",
        size: [1000, 600, 2000],
        color: '#804020',
      },
      levelId: level,
      position: [1500, 2500, 0],
      rotation: 90,
    },
  ];
  const history = commands.reduce(
    (all, command) => execute(all, command, AT),
    startHistory(createDocument({ id: newId(), number: '2027-001', title: 'Haus Süd', at: AT })),
  );
  return { document: history.document, level, door };
}

describe('IFC', () => {
  it('übersetzt Kennungen in die Schreibweise von IFC', () => {
    expect(ifcGuid('00000000-0000-0000-0000-000000000000')).toBe('0'.repeat(22));
    expect(ifcGuid('ffffffff-ffff-ffff-ffff-ffffffffffff')).toBe(`3${'$'.repeat(21)}`);
  });

  it('schreibt jede Kennung nur einmal und nur ASCII', () => {
    const { content } = writeIfc(house().document, { at: AT, names: NAMES });
    const ids = [...content.matchAll(/^#\d+=IFC(?!\w*STYLE)\w+\('([0-9A-Za-z_$]{22})',/gm)].map(
      ([, id]) => id,
    );
    expect(ids.length).toBeGreaterThan(20);
    expect(new Set(ids).size).toBe(ids.length);
    expect(content).toMatch(/^[\n -~]*$/);
    expect(content).toContain(String.raw`'K\X2\00FC\X0\che'`);
    expect(content).toContain("''gro");
  });

  it('bleibt auf dem Hin- und Rückweg auf weniger als 1 mm genau', async () => {
    const { document, level } = house();
    const { content } = writeIfc(document, { at: AT, names: NAMES });
    const building = await readIfc(encode(content));
    expect(building).toMatchObject({ oddWalls: 0, oddOpenings: 0, ignored: 0, shift: [0, 0] });
    expect(building.levels).toHaveLength(1);
    const [ground] = building.levels;
    expect(ground).toMatchObject({ name: 'Erdgeschoss', elevation: 0, height: 2900 });
    expect(ground!.walls).toHaveLength(4);
    expect(
      ground!.walls.every(({ thickness, height }) => thickness === 240 && height === 2600),
    ).toBe(true);
    expect(ground!.rest).toMatchObject({ count: 1, size: [600, 1000, 2000] });
    expect(ground!.rest!.origin.map(Math.round)).toEqual([1200, 2000, 0]);

    const empty = startHistory(
      createDocument({ id: newId(), number: '2', title: 'Kopie', at: AT }),
    );
    const { command, levelIds, openRooms, skipped } = buildingCommand(
      empty.document,
      building.levels,
      newId,
    );
    const copy = planOfLevel(execute(empty, command, AT).document, levelIds[0]!)!;
    const original = planOfLevel(document, level)!;
    expect([openRooms, skipped]).toEqual([[], 0]);
    expect(copy.regions[0]!.area).toBeCloseTo(original.regions[0]!.area, -2);
    expect(copy.rooms).toMatchObject([{ state: 'closed', room: { name: 'Küche', number: '0.1' } }]);
    const sizes = (plan: typeof copy) =>
      plan.openings
        .map(({ kind, width, height, sill }) => `${kind} ${width} ${height} ${sill}`)
        .sort();
    expect(sizes(copy)).toEqual(sizes(original));
    // Auch die Lage im Plan stimmt, nicht nur die Größe.
    const places = (plan: typeof copy) =>
      plan.openings
        .map(({ wallId, offset, width }) => {
          const { start, end } = plan.walls.get(wallId)!.wall;
          const size = Math.hypot(end[0] - start[0], end[1] - start[1]);
          const part = (offset + width / 2) / size;
          return [0, 1].map((i) => Math.round(start[i]! + (end[i]! - start[i]!) * part)).join();
        })
        .sort();
    expect(places(copy)).toEqual(places(original));
  });

  it.each([
    ['start', 'left'],
    ['start', 'right'],
    ['end', 'left'],
    ['end', 'right'],
  ] as const)('behält den Anschlag %s und die Richtung %s', async (hinge, opensTo) => {
    const { document, door } = house();
    const history = execute(
      startHistory(document),
      { type: 'updateOpening', id: door, changes: { hinge, opensTo } },
      AT,
    );
    const at = (plan: NonNullable<ReturnType<typeof planOfLevel>>) => {
      const opening = plan.openings.find(({ kind }) => kind === 'door')!;
      const { start, end } = plan.walls.get(opening.wallId)!.wall;
      const [x, y] = [0, 1].map((i) => Math.sign(Math.round(end[i]! - start[i]!)));
      const side = opening.opensTo === 'left' ? 1 : -1;
      const along = opening.hinge === 'start' ? -1 : 1;
      // Unabhängig davon, in welche Richtung die Wand gezeichnet ist.
      return [x! * along, y! * along, -y! * side, x! * side].map((value) => value + 0);
    };
    const { content } = writeIfc(history.document, { at: AT, names: NAMES });
    const { levels } = await readIfc(encode(content));
    const empty = startHistory(createDocument({ id: newId(), number: '2', title: 'x', at: AT }));
    const { command, levelIds } = buildingCommand(empty.document, levels, newId);
    const copy = planOfLevel(execute(empty, command, AT).document, levelIds[0]!)!;
    const original = planOfLevel(
      history.document,
      Object.values(document.entities.levels).find(({ elevation }) => elevation === 0)!.id,
    )!;
    expect(at(copy)).toEqual(at(original));
  });

  it('schreibt runde Möbel als Flächen und Ausschnitte als Löcher', async () => {
    const { document, level } = house();
    const place = (id: 'sofa' | 'worktopCutout'): Command => ({
      type: 'addBody',
      id: newId(),
      definitionId: newId(),
      definition: {
        ...structuredClone(FURNITURE_TEMPLATES[id]),
        kind: 'furniture',
      } as DefinitionData,
      levelId: level,
      position: [2000, 1500, 0],
      rotation: 0,
    });
    const write = (...commands: Command[]) =>
      writeIfc(
        commands.reduce((all, command) => execute(all, command, AT), startHistory(document))
          .document,
        { at: AT, names: NAMES },
      ).content;
    const count = (content: string, name: string) => content.split(`=${name}(`).length - 1;
    const plain = write();
    const round = write(place('sofa'));
    expect(count(round, 'IFCCARTESIANPOINTLIST3D')).toBeGreaterThan(
      count(plain, 'IFCCARTESIANPOINTLIST3D') + 9,
    );
    expect(count(round, 'IFCEXTRUDEDAREASOLID')).toBe(count(plain, 'IFCEXTRUDEDAREASOLID'));
    const cut = write(place('worktopCutout'));
    expect(count(cut, 'IFCARBITRARYPROFILEDEFWITHVOIDS')).toBe(
      count(plain, 'IFCARBITRARYPROFILEDEFWITHVOIDS') + 1,
    );
    const { levels } = await readIfc(encode(round));
    expect(levels[0]!.rest!.count).toBeGreaterThan(1);
  });

  it('weist fremde und beschädigte Dateien ab', async () => {
    await expect(readIfc(encode('Hallo'))).rejects.toThrow('wrong-format');
    const { content } = writeIfc(house().document, { at: AT, names: NAMES });
    await expect(readIfc(encode(content.slice(0, 900)))).rejects.toThrow(/damaged|empty/);
  });
});
