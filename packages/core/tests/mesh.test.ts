import { describe, expect, it } from 'vitest';
import {
  boxMesh,
  circle,
  createDocument,
  drawPlan,
  execute,
  meshArea,
  meshEdges,
  meshProblem,
  meshVolume,
  newId,
  planOfLevel,
  prismMesh,
  quantitiesOf,
  redo,
  startHistory,
  undo,
  validateDocument,
  type Command,
  type DefinitionData,
  type History,
  type Mesh,
} from '../src/index';

const AT = '2027-01-02T09:00:00.000Z';
const [level, body, twin, definition] = [newId(), newId(), newId(), newId()];
const run = (history: History, ...commands: Command[]) =>
  commands.reduce((all, command) => execute(all, command, AT), history);
const stand = (data: DefinitionData): History =>
  run(
    startHistory(createDocument({ id: newId(), number: '1', title: 'T', at: AT })),
    { type: 'addLevel', id: level, name: 'EG', elevation: 0, height: 2500 },
    {
      type: 'addBody',
      id: body,
      definitionId: definition,
      definition: data,
      levelId: level,
      position: [1000, 1000, 0],
      rotation: 0,
    },
    { type: 'repeatBody', id: twin, placementId: body, position: [5000, 1000, 0] },
  );
const box: DefinitionData = { kind: 'box', name: 'Q', size: [600, 400, 800], color: '#808080' };
/** L-förmige Platte, 1000 x 600 mit 400 breitem Schenkel, 40 dick. */
const corner = prismMesh(
  [
    [0, 0],
    [1000, 0],
    [1000, 200],
    [400, 200],
    [400, 600],
    [0, 600],
  ],
  40,
);
const shape = ({ points, faces }: Mesh): DefinitionData => ({
  kind: 'mesh',
  name: 'Platte',
  size: [1000, 600, 40],
  color: '#808080',
  points,
  faces,
});

describe('Freie Körper', () => {
  it('kennen Inhalt, Flächen und Kanten', () => {
    expect(meshVolume(boxMesh([600, 400, 800]))).toBeCloseTo(600 * 400 * 800, 3);
    expect(meshEdges(boxMesh([1, 1, 1]))).toHaveLength(12);
    expect(meshProblem(corner)).toBeUndefined();
    expect(meshVolume(corner)).toBeCloseTo((1000 * 200 + 400 * 400) * 40, 3);
    expect(meshArea(corner, corner.faces[1]!)).toBeCloseTo(360_000, 3);
    const round = prismMesh(circle(600, [300, 300]), 100);
    expect(meshVolume(round) / (Math.PI * 300 ** 2 * 100)).toBeGreaterThan(0.995);
  });

  it('offene, umgestülpte und leere Hüllen werden abgelehnt, auch beim Öffnen', () => {
    const open = { ...corner, faces: corner.faces.slice(1) };
    const inverted = {
      ...corner,
      faces: corner.faces.map((face) => face.map((ring) => [...ring].reverse())),
    };
    expect(meshProblem(open)).toContain('offen');
    expect(meshProblem(inverted)).toContain('Inhalt');
    expect(() => stand(shape(open))).toThrow('shape');
    const { document } = stand(shape(corner));
    expect(validateDocument(document)).toEqual([]);
    const damaged = structuredClone(document) as unknown as {
      entities: { definitions: Record<string, Mesh> };
    };
    damaged.entities.definitions[definition]!.faces[0]![0]![0] = 999;
    expect(validateDocument(damaged)).toMatchObject([{ code: 'shape' }]);
  });

  it('umgeformt bleibt jeder aufgestellte Körper an seinem Platz, Rückgängig stellt alles her', () => {
    const before = stand(box);
    const wider = boxMesh([600, 400, 800]);
    // Links kommen 200 dazu: Die Mitte wandert um 100 nach links.
    wider.points = wider.points.map(([x, y, z]) => [x === 0 ? -200 : x, y, z]);
    const after = run(before, { type: 'reshape', id: definition, ...wider });
    const plan = planOfLevel(after.document, level)!;
    expect(plan.bodies.map(({ placement }) => placement.transform.position)).toEqual([
      [900, 1000, 0],
      [4900, 1000, 0],
    ]);
    expect(plan.bodies[0]!.definition).toMatchObject({ kind: 'mesh', size: [800, 400, 800] });
    expect(undo(after).document.entities).toEqual(before.document.entities);
    expect(redo(undo(after)).document.entities).toEqual(after.document.entities);
  });

  it('neue Maße strecken die Form, der Plan zeigt ihren Umriss, die Menge ihren Inhalt', () => {
    let history = stand(shape(corner));
    const lines = () =>
      drawPlan(history.document, level, 50).filter(
        (drawn) => drawn.kind === 'line' && 'id' in drawn && drawn.id === body,
      );
    expect(lines()).toHaveLength(6);
    const volume = () => quantitiesOf(history.document).find(({ kind }) => kind === 'volume')!;
    expect(volume().amount).toBeCloseTo(2 * 360_000 * 40, 0);
    history = run(history, {
      type: 'updateDefinition',
      id: definition,
      changes: { size: [2000, 600, 20] },
    });
    expect(volume().amount).toBeCloseTo(2 * 360_000 * 40, 0);
    expect(() =>
      run(history, { type: 'reshape', id: definition, points: [], faces: [] }),
    ).toThrow();
  });
});
