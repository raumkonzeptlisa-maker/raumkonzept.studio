/*
 * Leistungsmessung mit einem großen Gebäude: 4 Geschosse, 120 Räume, 1.440 Möbel, davon 960 mit
 * Stückliste. Nur lokal ausführen, nie in der CI. Mit einem Dateinamen schreibt es das Projekt.
 */
import { writeFileSync } from 'node:fs';
import os from 'node:os';
import { performance } from 'node:perf_hooks';
import {
  collisionsOf,
  createDocument,
  cuttingOf,
  DEFAULT_CUTTING,
  drawPlan,
  exampleCosts,
  execute,
  furnish,
  FURNITURE_TEMPLATES,
  newCalculation,
  newId,
  offerOf,
  openDocument,
  partListOf,
  planOfLevel,
  quantitiesOf,
  solidsOf,
  startHistory,
  wallsAroundRoom,
  type Command,
  type DefinitionData,
  type Point3,
  type TemplateId,
  type Vec2,
} from '../src/index';

const at = new Date().toISOString();
const LEVELS = 4;
const [COLUMNS, ROWS] = [6, 5];
const [WIDTH, DEPTH, THICKNESS] = [5000, 4500, 200];

let history = startHistory(createDocument({ id: newId(), number: '1', title: 'Messung', at }));
const step = (command: Command) => (history = execute(history, command, at));

const template = (id: TemplateId, size: Point3): DefinitionData =>
  ({ kind: 'furniture', ...FURNITURE_TEMPLATES[id], size }) as DefinitionData;
const box = (name: string, size: Point3): DefinitionData => ({
  kind: 'box',
  name,
  size,
  color: '#b0a090',
});
/** Möbel eines Raums: Umriss, Ort relativ zur Raumecke und Drehung. */
const FURNITURE: [() => DefinitionData, Vec2, number][] = [
  [() => template('cabinet', [2895, 580, 2400]), [1600, 300], 180],
  [() => template('shelf', [900, 350, 2000]), [3700, 200], 180],
  [() => template('shelf', [900, 350, 2000]), [4700, 1300], 270],
  [() => template('drawers', [900, 500, 800]), [300, 1500], 90],
  [() => template('drawers', [900, 500, 800]), [300, 2600], 90],
  [() => template('table', [1800, 900, 740]), [2400, 2000], 0],
  [() => template('table', [600, 600, 450]), [4300, 2700], 0],
  [() => template('shelf', [900, 350, 2000]), [4700, 3700], 270],
  [() => box('Stuhl', [450, 450, 900]), [1900, 1200], 0],
  [() => box('Stuhl', [450, 450, 900]), [2900, 1200], 0],
  [() => box('Stuhl', [450, 450, 900]), [1900, 2800], 0],
  [() => box('Stuhl', [450, 450, 900]), [2900, 2800], 0],
];

const time = <T>(action: () => T): [T, number] => {
  const begin = performance.now();
  const result = action();
  return [result, performance.now() - begin];
};
const say = (name: string, ms: number, more = '') =>
  console.log(`${name.padEnd(44)} ${ms.toFixed(1).padStart(9)} ms  ${more}`);

console.log(`${os.cpus()[0]?.model}, ${os.totalmem() / 2 ** 30} GB, Node ${process.version}`);
const [levels, building] = time(() =>
  Array.from({ length: LEVELS }, (_, floor) => {
    const levelId = newId();
    step({
      type: 'addLevel',
      id: levelId,
      name: `Geschoss ${floor}`,
      elevation: floor * 2800,
      height: 2500,
    });
    for (let index = 0; index < COLUMNS * ROWS; index += 1) {
      const [column, row] = [index % COLUMNS, Math.floor(index / COLUMNS)];
      const a: Vec2 = [column * (WIDTH + THICKNESS), row * (DEPTH + THICKNESS)];
      const b: Vec2 = [a[0] + WIDTH, a[1] + DEPTH];
      const walls = wallsAroundRoom(planOfLevel(history.document, levelId), a, b, THICKNESS);
      const added = walls.map((wall) => ({ ...wall, id: newId() }));
      const center: Vec2 = [a[0] + WIDTH / 2, a[1] + DEPTH / 2];
      step({
        type: 'addWalls',
        levelId,
        walls: added,
        room: { id: newId(), name: `Raum ${index + 1}`, at: center },
      });
      const wall = added.at(-1)!;
      step({
        type: 'addOpening',
        id: newId(),
        opening: {
          wallId: wall.id,
          kind: 'window',
          offset: 1800,
          width: 1200,
          height: 1300,
          sill: 900,
        },
      });
      for (const [definition, [x, y], rotation] of FURNITURE)
        step({
          type: 'addBody',
          id: newId(),
          definitionId: newId(),
          definition: definition(),
          levelId,
          position: [a[0] + x, a[1] + y, 0],
          rotation,
        });
    }
    return levelId;
  }),
);
const { document } = history;
const count = Object.values(document.entities).reduce(
  (sum, table) => sum + Object.keys(table).length,
  0,
);
say('Gebäude Schritt für Schritt anlegen', building, `${count} Objekte`);
const [levelId] = levels as [string];

const [text, writing] = time(() => JSON.stringify(document));
say('JSON schreiben', writing, `${(text.length / 1e6).toFixed(1)} MB`);
say(
  'JSON lesen und prüfen',
  time(() => {
    if (openDocument(JSON.parse(text)).status !== 'ok') throw new Error('ungültig');
  })[1],
);

const placement = Object.values(document.entities.placements).find(
  (entry) => entry.levelId === levelId,
)!;
const wall = Object.values(document.entities.walls).find((entry) => entry.levelId === levelId)!;
const moves = Array.from({ length: 50 }, (_, i) => {
  const [x, y, z] = placement.transform.position;
  const [, change] = time(() =>
    step({
      type: 'updatePlacement',
      id: placement.id,
      changes: { position: [x + i, y, z] },
    }),
  );
  const [plan, planning] = time(() => planOfLevel(history.document, levelId)!);
  const [found, colliding] = time(() => collisionsOf(plan));
  return { change, planning, colliding, found: found.length };
});
const median = (key: 'change' | 'planning' | 'colliding') =>
  moves.map((move) => move[key]).sort((a, b) => a - b)[25]!;
say('Möbel verschieben: Dokument', median('change'));
say('Möbel verschieben: Plan des Geschosses', median('planning'));
say('Möbel verschieben: Überschneidungen', median('colliding'), `${moves[0]!.found} gefunden`);

say(
  'Wand ändern: Dokument',
  time(() => step({ type: 'updateWalls', ids: [wall.id], changes: { thickness: 210 } }))[1],
);
const [plan, replanning] = time(() => planOfLevel(history.document, levelId)!);
say('Wand ändern: Plan des Geschosses', replanning, `${plan.regions.length} Räume`);
say('Zeichnung des Geschosses', time(() => drawPlan(history.document, levelId, 50))[1]);
step({ type: 'updatePlacement', id: placement.id, changes: { position: [1700, 300, 0] } });
say(
  'Zeichnung nach dem Verschieben eines Möbels',
  time(() => drawPlan(history.document, levelId, 50))[1],
);
say('Körper für 3D', time(() => solidsOf(plan))[1]);
say(
  'Platz für fünf Möbel suchen',
  time(() =>
    furnish(plan, plan.regions[0]!, [
      { size: [900, 400, 900], at: 'wall' },
      { size: [600, 400, 900], at: 'wall' },
      { size: [600, 600, 900], at: 'middle' },
      { size: [400, 400, 900], at: 'wall' },
      { size: [400, 400, 900], at: 'middle' },
    ]),
  )[1],
);
say('Mengen', time(() => quantitiesOf(document))[1]);
const [parts, listing] = time(() => partListOf(document));
say('Stückliste', listing, `${parts.length} Zeilen`);
say(
  'Kalkulation',
  time(() => offerOf(document, newCalculation(document.projectId), exampleCosts(newId)))[1],
);
say('Zuschnitt', time(() => cuttingOf(document, DEFAULT_CUTTING))[1]);
say('Zuschnitt nach dem Verschieben', time(() => cuttingOf(history.document, DEFAULT_CUTTING))[1]);

const [, target] = process.argv.slice(1);
if (target) writeFileSync(target, JSON.stringify(document));
