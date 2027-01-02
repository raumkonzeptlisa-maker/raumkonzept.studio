import {
  boxMesh,
  circle,
  createDocument,
  execute,
  meshArea,
  meshNormal,
  meshProblem,
  meshVolume,
  newId,
  placeAt,
  planOfLevel,
  prismMesh,
  startHistory,
  type Mesh,
  type Point3,
} from '@interior-studio/core';
import { beforeAll, describe, expect, it } from 'vitest';
import { meshGeometry } from '../src/mesh-geometry';
import { SceneModel } from '../src/model';
import { loadShaper, partMesh, ShapingError, type Shaper } from '../src/shaping';

let shaper: Shaper;
beforeAll(async () => {
  shaper = await loadShaper();
});
let seed = 11;
const random = () => {
  seed = (seed * 48_271) % 2_147_483_647;
  return seed / 2_147_483_647;
};
const facing = (mesh: Mesh, direction: Point3) =>
  mesh.faces.findIndex((face) =>
    meshNormal(mesh, face).every((value, i) => Math.abs(value - direction[i]!) < 1e-6),
  );
const sound = (mesh: Mesh) => expect(meshProblem(mesh)).toBeUndefined();

describe('Ziehen und Drücken', () => {
  it('eine ganze Fläche ändert nur das Maß, der Quader behält seine sechs Flächen', () => {
    const box = boxMesh([600, 400, 800]);
    const taller = shaper.pushPull(box, facing(box, [0, 0, 1]), 200);
    sound(taller);
    expect(taller.faces).toHaveLength(6);
    expect(taller.points).toHaveLength(8);
    expect(meshVolume(taller)).toBeCloseTo(600 * 400 * 1000, 0);
    const narrower = shaper.pushPull(box, facing(box, [1, 0, 0]), -100);
    expect(meshVolume(narrower)).toBeCloseTo(500 * 400 * 800, 0);
    expect(() => shaper.pushPull(box, 0, -5000)).toThrow(ShapingError);
  });

  it('Aussparung, Bohrung und Aufsatz treffen Ort und Inhalt genau', () => {
    const box = boxMesh([1000, 600, 40]);
    const top = facing(box, [0, 0, 1]);
    const sink = shaper.feature(
      box,
      top,
      { kind: 'rectangle', at: [300, 200], size: [400, 300] },
      -40,
    );
    sound(sink);
    expect(meshVolume(sink)).toBeCloseTo((1000 * 600 - 400 * 300) * 40, 0);
    // Zwei Deckflächen mit je einem Loch, vier Außen- und vier Innenseiten.
    expect(sink.faces).toHaveLength(10);
    expect(sink.faces.filter((face) => face.length === 2)).toHaveLength(2);
    const xs = sink.points.map(([x]) => x).filter((x) => x > 1 && x < 999);
    expect(Math.min(...xs)).toBeCloseTo(100, 2);
    expect(Math.max(...xs)).toBeCloseTo(500, 2);

    const drilled = shaper.feature(
      sink,
      facing(sink, [0, 0, 1]),
      { kind: 'circle', at: [800, 300], size: [35, 35] },
      -13,
    );
    sound(drilled);
    const removed = meshVolume(sink) - meshVolume(drilled);
    expect(removed / (Math.PI * 17.5 ** 2 * 13)).toBeGreaterThan(0.995);
    expect(removed / (Math.PI * 17.5 ** 2 * 13)).toBeLessThan(1);

    const knob = shaper.feature(
      box,
      facing(box, [0, -1, 0]),
      { kind: 'rectangle', at: [500, 20], size: [100, 10] },
      25,
    );
    sound(knob);
    expect(meshVolume(knob) - meshVolume(box)).toBeCloseTo(100 * 10 * 25, 0);
    expect(Math.min(...knob.points.map(([, y]) => y))).toBeCloseTo(-25, 2);
  });
});

describe('Verknüpfen und Netz bearbeiten', () => {
  it('Vereinigung, Abzug und Schnittmenge ergänzen sich bei zufälligen Körpern', () => {
    for (let i = 0; i < 150; i += 1) {
      const size = () => [0, 1, 2].map(() => 50 + Math.round(random() * 500)) as Point3;
      const at = () => [0, 1, 2].map(() => Math.round(random() * 300)) as Point3;
      const a = partMesh(at(), size());
      const b =
        i % 3 === 0
          ? prismMesh(circle(100 + random() * 300, [200, 200]), 50 + random() * 400)
          : partMesh(at(), size());
      let common = 0;
      try {
        const both = shaper.combine(a, b, 'intersect');
        sound(both);
        common = meshVolume(both);
      } catch (error) {
        expect(error).toBeInstanceOf(ShapingError);
      }
      const tolerance = 1e-4 * (meshVolume(a) + meshVolume(b));
      const sum = shaper.combine(a, b, 'add');
      expect(Math.abs(meshVolume(sum) + common - meshVolume(a) - meshVolume(b))).toBeLessThan(
        tolerance,
      );
      if (meshVolume(a) - common < 10) continue;
      const rest = shaper.combine(a, b, 'subtract');
      if (meshProblem(sum) === undefined && meshProblem(rest) === undefined)
        expect(Math.abs(meshVolume(rest) + common - meshVolume(a))).toBeLessThan(tolerance);
      sound(sum);
      sound(rest);
    }
  });

  it('Körper, die sich nur an einer Kante oder Ecke berühren, bleiben gültig', () => {
    const a = partMesh([0, 0, 0], [100, 100, 100]);
    for (const at of [
      [100, 100, 0],
      [100, 100, 100],
      [100, 0, 50],
    ] as Point3[]) {
      const both = shaper.combine(a, partMesh(at, [100, 100, 100]), 'add');
      sound(both);
      expect(meshVolume(both)).toBeCloseTo(2e6, 0);
      sound(shaper.combine(both, partMesh([50, 50, 50], [100, 100, 20]), 'subtract'));
    }
  });

  it('viele Schritte hintereinander bleiben geschlossen und sammeln keine überflüssigen Punkte', () => {
    let mesh = boxMesh([1000, 600, 800]);
    for (let i = 0; i < 40; i += 1) {
      const face = Math.floor(random() * mesh.faces.length);
      if (meshArea(mesh, mesh.faces[face]!) < 1000) continue;
      try {
        mesh = shaper.pushPull(mesh, face, Math.round((random() - 0.4) * 200));
      } catch (error) {
        expect(error).toBeInstanceOf(ShapingError);
      }
      sound(mesh);
    }
    expect(mesh.faces.length).toBeLessThan(150);
  });

  it('eine gezogene Kante macht aus dem Quader ein Pult, eine einzelne Ecke Dreiecke', () => {
    const box = boxMesh([600, 400, 800]);
    const edge = box.points.flatMap(([, y, z], i) => (y === 0 && z === 800 ? [i] : []));
    const desk = shaper.move(box, edge, [0, 0, -200]);
    sound(desk);
    expect(desk.faces).toHaveLength(6);
    expect(meshVolume(desk)).toBeCloseTo(600 * 400 * 700, 0);
    const bent = shaper.move(box, [edge[0]!], [0, 0, 100]);
    sound(bent);
    expect(bent.faces.length).toBeGreaterThan(6);
    expect(() => shaper.move(box, edge.concat([0, 1, 2, 3]), [0, 0, 5000])).toThrow(ShapingError);
  });
});

describe('Darstellung', () => {
  /** Rauminhalt eines Netzes aus Dreiecken, in Kubikmillimetern. Nur bei geschlossenen stimmt er. */
  const volumeIn = (
    mesh: Mesh,
    place: (point: Point3) => Point3,
    cut?: Parameters<typeof meshGeometry>[3],
  ) => {
    const at = meshGeometry(mesh, place, [300, 100, 50], cut).getAttribute('position');
    let sum = 0;
    for (let i = 0; i < at.count; i += 3) {
      const [a, b, c] = [i, i + 1, i + 2].map((k) => [at.getX(k), at.getY(k), at.getZ(k)]) as [
        Point3,
        Point3,
        Point3,
      ];
      sum +=
        (a[0] * (b[1] * c[2] - b[2] * c[1]) -
          a[1] * (b[0] * c[2] - b[2] * c[0]) +
          a[2] * (b[0] * c[1] - b[1] * c[0])) /
        6;
    }
    return sum * 1e9;
  };

  it('ein Schnitt teilt den Körper in zwei geschlossene Hälften, auch gedreht und mit Löchern', () => {
    const box = boxMesh([1000, 600, 400]);
    const mesh = shaper.feature(
      box,
      facing(box, [0, 0, 1]),
      { kind: 'circle', at: [500, 300], size: [200, 200] },
      -400,
    );
    for (const rotation of [0, 30, 90]) {
      const place = placeAt({ position: [2000, 1000, 100], rotation }, [1000, 600, 400]);
      const whole = volumeIn(mesh, place);
      expect(whole / meshVolume(mesh)).toBeCloseTo(1, 4);
      for (const [axis, at] of [
        ['x', 2000],
        ['y', 950],
        ['z', 300],
      ] as const) {
        const [low, high] = (['low', 'high'] as const).map((keep) =>
          volumeIn(mesh, place, { axis, at, keep }),
        );
        expect(low!).toBeGreaterThan(whole * 0.1);
        expect(high!).toBeGreaterThan(whole * 0.1);
        expect((low! + high!) / whole).toBeCloseTo(1, 4);
      }
    }
  });

  it('umgeformt bleibt der Rest des Körpers im Raum, wo er war, auch gedreht', () => {
    const [level, body, definition] = [newId(), newId(), newId()];
    const at = '2027-01-02T09:00:00.000Z';
    let history = startHistory(createDocument({ id: newId(), number: '1', title: 'T', at }));
    history = execute(
      history,
      { type: 'addLevel', id: level, name: 'EG', elevation: 0, height: 2500 },
      at,
    );
    history = execute(
      history,
      {
        type: 'addBody',
        id: body,
        definitionId: definition,
        definition: { kind: 'box', name: 'Q', size: [600, 400, 800], color: '#808080' },
        levelId: level,
        position: [1000, 2000, 0],
        rotation: 90,
      },
      at,
    );
    const box = boxMesh([600, 400, 800]);
    // Rechts am Körper heißt bei 90 Grad Drehung: oben im Plan.
    const longer = shaper.pushPull(box, facing(box, [1, 0, 0]), 500);
    history = execute(history, { type: 'reshape', id: definition, ...longer }, at);
    const scene = new SceneModel();
    scene.update(planOfLevel(history.document, level)!);
    const { min, max } = scene.bounds()!;
    [800, 1700, 0].forEach((value, i) => expect(min[i]).toBeCloseTo(value, 2));
    [1200, 2800, 800].forEach((value, i) => expect(max[i]).toBeCloseTo(value, 2));
    expect(scene.update(planOfLevel(history.document, level)!)).toBe(0);
    scene.dispose();
    const broken = { ...longer, faces: longer.faces.slice(1) };
    expect(() => execute(history, { type: 'reshape', id: definition, ...broken }, at)).toThrow(
      'shape',
    );
  });
});
