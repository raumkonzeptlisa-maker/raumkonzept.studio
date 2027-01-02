import {
  createDocument,
  execute,
  newId,
  planOfLevel,
  startHistory,
  type Command,
  type History,
  type LevelPlan,
  type Snap,
  type Vec2,
} from '@interior-studio/core';
import { describe, expect, it } from 'vitest';
import {
  aim,
  click,
  commandAt,
  createdBy,
  DEFAULT_OPTIONS,
  dragCommand,
  removeCommand,
  tryOut,
  typed,
  type Tool,
  type ToolContext,
} from '../src/modules/plan/tools';

const AT = '2027-01-02T09:00:00.000Z';
const levelId = newId();
const run = (history: History, command: Command | undefined) => execute(history, command!, AT);
const empty = () =>
  run(startHistory(createDocument({ id: newId(), number: '1', title: 'T', at: AT })), {
    type: 'addLevel',
    id: levelId,
    name: 'EG',
    elevation: 0,
    height: 2500,
  });
const planOf = ({ document }: History): LevelPlan => planOfLevel(document, levelId)!;
const context = (history: History, tool: Tool, options = {}): ToolContext => ({
  tool,
  options: { ...DEFAULT_OPTIONS, ...options },
  plan: planOf(history),
  reach: 50,
  grid: 100,
  roomName: 'Raum 1',
});
/** Klickt wie mit der Maus und führt fertige Befehle aus. */
function clicks(history: History, tool: Tool, at: Vec2[], options = {}) {
  let points: Snap[] = [];
  for (const pointer of at) {
    const now = context(history, tool, options);
    const result = click(now, points, aim(now, points, pointer));
    points = result.points;
    if (result.command) history = run(history, result.command);
  }
  return { history, points };
}
const areas = (history: History) => planOf(history).rooms.map(({ region }) => region?.area);

describe('Werkzeuge', () => {
  const room = () =>
    clicks(empty(), 'room', [
      [8, -12],
      [4210, 3590],
    ]).history;

  it('derselbe Raum entsteht mit der Maus, mit Zahlen und als Linienzug', () => {
    expect(areas(room())).toEqual([15_120_000]);

    const now = context(empty(), 'room');
    const entry = typed(now, [], [0, 0], '4,2 m x 3600', 'mm')!;
    expect(areas(run(empty(), commandAt(now, [entry.from!], entry.target)))).toEqual([15_120_000]);

    const path: Vec2[] = [
      [0, 0],
      [4200, 0],
      [4200, 3600],
      [0, 3600],
      [0, 0],
    ];
    const drawn = clicks(empty(), 'wall', path);
    expect(drawn.points).toEqual([]);
    expect(planOf(drawn.history).regions.map(({ area }) => area)).toEqual([15_120_000]);
  });

  it('eine Wand endet mit einem zweiten Klick auf denselben Punkt', () => {
    const { history, points } = clicks(empty(), 'wall', [
      [0, 0],
      [3000, 0],
      [3000, 0],
    ]);
    expect(points).toEqual([]);
    expect(planOf(history).walls.size).toBe(1);
    // Ein Doppelklick an der ersten Stelle ergibt keine Wand und verliert den Punkt nicht.
    expect(
      clicks(empty(), 'wall', [
        [0, 0],
        [0, 0],
      ]).points,
    ).toHaveLength(1);
  });

  it('getippte Längen gelten in Zeigerrichtung, Unsinn nicht', () => {
    const start: Snap = { point: [0, 0], kind: 'grid' };
    const now = context(empty(), 'wall');
    expect(typed(now, [start], [0, 50], '2,5m', 'mm')?.target.point).toEqual([0, 2500]);
    for (const text of ['', '0', '-5', 'abc'])
      expect(typed(now, [start], [0, 50], text, 'mm')).toBeUndefined();
    expect(typed(now, [], [0, 50], '2500', 'mm')).toBeUndefined();
    const room = context(empty(), 'room');
    expect(typed(room, [start], [-99, -99], '400×300', 'cm')?.target.point).toEqual([-4000, -3000]);
    expect(typed(room, [start], [-9, -9], '4x3', 'm')?.target.point).toEqual([4000, 3000]);
    expect(typed(room, [start], [1, 1], '4000', 'mm')).toBeUndefined();
  });

  it('eine Tür sitzt auf der Wand und öffnet zur Seite des Zeigers', () => {
    const { history } = clicks(room(), 'door', [[2000, 20]]);
    const [door] = planOf(history).openings;
    expect(door).toMatchObject({ kind: 'door', width: 885, opensTo: 'left' });
    expect(planOf(history).problems).toEqual([]);
    expect(clicks(room(), 'door', [[2000, 1800]]).history.document.entities.openings).toEqual({});
  });

  it('eine Maßkette sammelt Ecken, der Klick daneben setzt sie ab', () => {
    const { history } = clicks(room(), 'dimension', [
      [5, 5],
      [4195, 5],
      [2000, -700],
    ]);
    const [dimension] = planOf(history).dimensions;
    expect(dimension).toMatchObject({ angle: 0, through: [2000, -700] });
    expect(dimension!.points.every(({ anchor }) => anchor !== undefined)).toBe(true);
    const upright = clicks(room(), 'dimension', [
      [5, 5],
      [5, 3595],
      [-900, 1000],
    ]).history;
    expect(planOf(upright).dimensions[0]!.angle).toBe(90);
  });

  it('Ziehen verschiebt Wand, Öffnung und Maß, in ganzen Zentimetern', () => {
    let history = clicks(room(), 'door', [[2000, 20]]).history;
    const plan = planOf(history);
    const door = plan.openings[0]!;
    const none: Snap = { point: [0, 0], kind: 'grid' };
    const wall = [...plan.walls.values()].find(({ wall }) => wall.start[0] > 4200)!.wall;
    const grip = { kind: 'body', layer: 'walls', id: wall.id } as const;
    history = run(history, dragCommand(plan, grip, [4250, 1000], [4453, 1400], none));
    expect(areas(history)).toEqual([4400 * 3600]);
    expect(dragCommand(plan, grip, [0, 0], [2, 900], none)).toBeUndefined();

    const slide = { kind: 'body', layer: 'openings', id: door.id } as const;
    const far = run(history, dragCommand(planOf(history), slide, [0, 0], [99_999, 0], none));
    expect(planOf(far).problems).toEqual([]);
    expect(planOf(far).openings[0]!.offset).toBeGreaterThan(door.offset);

    const corner = { kind: 'end', wallId: wall.id } as const;
    expect(dragCommand(plan, corner, [0, 0], [0, 0], none)).toMatchObject({
      type: 'moveCorner',
      from: wall.end,
      to: [0, 0],
    });
  });

  it('ohne eigene Fläche entstehen nur die Wände, andere Fehler bleiben Fehler', () => {
    const history = room();
    const command: Command = {
      type: 'addWalls',
      levelId,
      walls: [{ id: newId(), start: [9000, 0], end: [9900, 0], thickness: 100 }],
      room: { id: newId(), name: 'X', at: [9500, 500] },
    };
    const result = tryOut(history, command, AT);
    expect('command' in result && createdBy(result.command)?.layer).toBe('walls');
    expect(tryOut(history, { type: 'removeLevel', id: levelId }, AT)).toEqual({ error: 'in-use' });
  });

  it('Löschen passt zur Art der Auswahl', () => {
    expect(removeCommand({ layer: 'walls', ids: ['a', 'b'] })).toEqual({
      type: 'removeWalls',
      ids: ['a', 'b'],
    });
    expect(removeCommand({ layer: 'rooms', ids: ['a'] })).toEqual({ type: 'removeRoom', id: 'a' });
    expect(removeCommand({ layer: 'rooms', ids: [] })).toBeUndefined();
  });
});
