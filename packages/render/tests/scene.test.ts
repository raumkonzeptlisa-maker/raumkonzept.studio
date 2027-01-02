import {
  createDocument,
  execute,
  FURNITURE_TEMPLATES,
  newId,
  planOfLevel,
  solidsOf,
  startHistory,
  volumeOf,
  wallsAroundRoom,
  type Command,
  type History,
  type LevelPlan,
  type Point3,
  type Vec2,
} from '@interior-studio/core';
import {
  Mesh,
  PerspectiveCamera,
  Texture,
  Vector3,
  type BufferGeometry,
  type MeshStandardMaterial,
  type Object3D,
} from 'three';
import { unzipSync } from 'three/examples/jsm/libs/fflate.module.js';
import { beforeAll, describe, expect, it } from 'vitest';
import {
  applyCamera,
  frame,
  look,
  ModelError,
  onPlane,
  orbit,
  pan,
  readModel,
  SceneModel,
  standAt,
  toScene,
  walk,
  writeModel,
  zoom,
  type CameraState,
  type Direction,
} from '../src/model';
import { openMeshFile, sizeOf } from '../src/mesh-file';
import { geometryOf } from '../src/solid-geometry';
import { addFileReader } from './file-reader';

const AT = '2027-01-02T09:00:00.000Z';
const level = newId();
const [door, body, second] = [newId(), newId(), newId()];
const walls = (at: Vec2) =>
  wallsAroundRoom(undefined, at, [at[0] + 4000, at[1] + 3000], 200).map((wall) => ({
    ...wall,
    id: newId(),
  }));
const run = (history: History, ...commands: Command[]) =>
  commands.reduce((all, command) => execute(all, command, AT), history);
const addBox = (id: string, position: Point3, size: Point3 = [600, 400, 800]): Command => ({
  type: 'addBody',
  id,
  definitionId: newId(),
  definition: { kind: 'box', name: 'Schrank', size, color: '#804020' },
  levelId: level,
  position,
  rotation: 0,
});
function room(at: Vec2 = [0, 0]): History {
  const list = walls(at);
  const document = createDocument({ id: newId(), number: '1', title: 'T', at: AT });
  return run(
    startHistory(document),
    { type: 'addLevel', id: level, name: 'EG', elevation: 0, height: 2500 },
    { type: 'addWalls', levelId: level, walls: list },
    {
      type: 'addOpening',
      id: door,
      opening: {
        kind: 'door',
        wallId: list[0]!.id,
        offset: 1000,
        width: 900,
        height: 2000,
        sill: 0,
      },
    },
    addBox(body, [at[0] + 2000, at[1] + 1500, 0]),
  );
}
const plan = ({ document }: History): LevelPlan => planOfLevel(document, level)!;

/** Rauminhalt eines geschlossenen Netzes. Löcher oder verdrehte Dreiecke verfälschen ihn. */
function meshVolume(geometry: BufferGeometry): number {
  const points = geometry.getAttribute('position');
  const at = (i: number) => new Vector3().fromBufferAttribute(points, i);
  let sum = 0;
  for (let i = 0; i < points.count; i += 3) sum += at(i).dot(at(i + 1).cross(at(i + 2))) / 6;
  return sum;
}

describe('Szene', () => {
  it('jedes Netz ist geschlossen und hat den Rauminhalt seines Körpers', () => {
    const pillar = {
      kind: 'floor' as const,
      polygon: [
        [0, 0],
        [0, 3000],
        [4000, 3000],
        [4000, 0],
      ] as Vec2[],
      holes: [
        [
          [1000, 1000],
          [2000, 1000],
          [2000, 2000],
          [1000, 2000],
        ],
      ] as Vec2[][],
      bottom: -10,
      top: 0,
    };
    for (const solid of [...solidsOf(plan(room())), pillar]) {
      const volume = meshVolume(geometryOf([solid], [500, 500, 100]));
      expect(volume).toBeCloseTo(volumeOf(solid) * 1e-9, 5);
      const normals = geometryOf([solid], [0, 0, 0]).getAttribute('normal');
      for (let i = 0; i < normals.count; i += 1)
        expect(new Vector3().fromBufferAttribute(normals, i).length()).toBeCloseTo(1, 6);
    }
  });

  it('baut nach einer Änderung nur neu, was sich geändert hat', () => {
    const scene = new SceneModel();
    const before = room();
    expect(scene.update(plan(before))).toBeGreaterThan(5);
    expect(scene.update(plan(before))).toBe(0);
    const moved = run(before, {
      type: 'updatePlacement',
      id: body,
      changes: { position: [1000, 1000, 0] },
    });
    expect(scene.update(plan(moved), { selected: new Set([body]) })).toBe(1);
    const count = scene.root.children.length;
    scene.update(plan(run(moved, { type: 'removePlacement', id: body })));
    expect(scene.root.children).toHaveLength(count - 1);
    scene.dispose();
    expect(scene.root.children).toHaveLength(0);
  });

  it('ein Material ändert nur das Aussehen seiner Teile, in wirklicher Größe', () => {
    const [oak, cabinet, placed] = [newId(), newId(), newId()];
    const history = run(
      room(),
      {
        type: 'addMaterial',
        id: oak,
        material: {
          name: 'Eiche',
          color: '#b08050',
          roughness: 0.4,
          metalness: 0.1,
          image: { sha256: 'a'.repeat(64), width: 500, height: 2000 },
        },
      },
      {
        type: 'addBody',
        id: placed,
        definitionId: cabinet,
        definition: { ...structuredClone(FURNITURE_TEMPLATES.shelf), kind: 'furniture' } as never,
        levelId: level,
        position: [1000, 1000, 0],
        rotation: 0,
      },
    );
    const scene = new SceneModel();
    const options = (from: History) => ({
      materials: from.document.entities.materials,
      images: new Map([['a'.repeat(64), new Texture()]]),
    });
    scene.update(plan(history), options(history));
    const painted = run(history, {
      type: 'updateDefinition',
      id: cabinet,
      changes: { materials: { korpus: oak } },
    });
    // Nur der Korpus entsteht neu, nicht Rückwand, Wände oder Boden.
    expect(scene.update(plan(painted), options(painted))).toBe(1);
    const surfaces = scene.root.children
      .filter(({ userData }) => userData.id === placed)
      .map(({ children }) => (children[0] as Mesh).material as MeshStandardMaterial);
    expect(surfaces).toHaveLength(2);
    const own = surfaces.find(({ map }) => map)!;
    expect(own.roughness).toBe(0.4);
    // Das Bild zeigt 0,5 m mal 2 m, auf einen Meter passt es also zweimal und halb.
    expect(own.map!.repeat.toArray()).toEqual([2, 0.5]);
    scene.dispose();
  });

  it('bei liegenden wie stehenden Platten läuft das Bild entlang der langen Seite', () => {
    for (const [width, height] of [
      [2000, 19],
      [19, 2000],
    ] as const) {
      const board = {
        kind: 'body' as const,
        slot: 'korpus',
        polygon: [
          [0, 0],
          [width, 0],
          [width, 500],
          [0, 500],
        ] as Vec2[],
        bottom: 0,
        top: height,
      };
      const uv = geometryOf([board], [0, 0, 0]).getAttribute('uv');
      const along = Array.from({ length: uv.count }, (_, i) => Math.abs(uv.getY(i)));
      expect(Math.max(...along)).toBeCloseTo(2, 5);
    }
  });

  it('bleibt auch 900 m vom Ursprung auf den Zehntelmillimeter genau', () => {
    const scene = new SceneModel();
    const at: Vec2 = [900_000, -900_000];
    scene.update(plan(room(at)));
    const node = scene.root.children.find(({ userData }) => userData.id === body)!;
    const points = (node.children[0] as Mesh).geometry.getAttribute('position');
    const size = Math.max(
      ...Array.from({ length: points.count }, (_, i) => Math.abs(points.getX(i))),
    );
    expect(size).toBeLessThan(1);
    expect(node.position.x).toBe((at[0] + 1700) * 0.001);
  });

  it('trifft den vordersten Körper und lässt gesperrte und verborgene Ebenen aus', () => {
    const scene = new SceneModel();
    const history = run(room(), addBox(second, [2000, 900, 0]));
    const camera = new PerspectiveCamera();
    // Von vorn durch den Raum, unter der Oberkante der Körper.
    applyCamera(camera, { position: [2000, 300, 400], target: [2000, 3000, 400], fov: 50 }, 1);
    scene.update(plan(history));
    const hit = scene.pick(camera, [0, 0]);
    expect(hit).toMatchObject({ layer: 'furniture', id: second });
    expect(hit!.point[1]).toBeCloseTo(700, 3);
    scene.update(plan(history), { locked: new Set(['furniture']) });
    expect(scene.pick(camera, [0, 0])).toMatchObject({ layer: 'walls' });
    scene.update(plan(history), { hidden: new Set(['furniture', 'walls']) });
    expect(scene.pick(camera, [0, 0])).toBeUndefined();
  });
});

describe('Kamera', () => {
  const start: CameraState = { position: [0, -5000, 2000], target: [1000, 0, 500], fov: 45 };
  const distance = ({ position, target }: CameraState) =>
    Math.hypot(...position.map((value, i) => value - target[i]!));

  it('dreht um das Ziel, schaut sich um, schiebt und geht', () => {
    const turned = orbit(start, 0.7, 0.2);
    expect(turned.target).toEqual(start.target);
    expect(distance(turned)).toBeCloseTo(distance(start), 6);
    const looked = look(start, 0.7, 0.2);
    expect(looked.position).toEqual(start.position);
    expect(distance(looked)).toBeCloseTo(distance(start), 6);
    expect(distance(zoom(start, 0.5))).toBeCloseTo(distance(start) / 2, 6);
    // Steiler als senkrecht gibt es nicht, sonst stünde das Bild kopf.
    const top = orbit(start, 0, 10);
    expect(top.position[2] - top.target[2]).toBeLessThanOrEqual(distance(start));
    expect(orbit(top, 0, 10).position[2]).toBeCloseTo(top.position[2], 6);
    const stand = standAt([2000, 1500]);
    expect(walk(stand, 500, 0).position).toEqual([2000, expect.closeTo(2000, 6), 1600]);
    expect(walk(stand, 0, 500).position[0]).toBeCloseTo(2500, 6);
    expect(pan(stand, 300, 200).position).toEqual([
      expect.closeTo(2300, 6),
      expect.closeTo(1500, 6),
      expect.closeTo(1800, 6),
    ]);
  });

  it('ein Bildpunkt trifft die Ebene dort, wo sie im Bild zu sehen ist', () => {
    const camera = new PerspectiveCamera();
    applyCamera(camera, start, 1.6);
    const seen = toScene([1500, 800, 300]).project(camera);
    const hit = onPlane(start, 1.6, [seen.x, seen.y], 300)!;
    expect(hit).toEqual([expect.closeTo(1500, 3), expect.closeTo(800, 3)]);
    // Über dem Horizont gibt es keine Stelle auf dem Boden.
    expect(onPlane(standAt([0, 0]), 1, [0, 0.5], 0)).toBeUndefined();
  });

  it('zeigt aus jeder Richtung alles, ohne viel Rand', () => {
    const bounds = { min: [-200, -200, -10] as Point3, max: [9200, 4200, 2500] as Point3 };
    for (const direction of ['corner', 'top', 'front', 'back', 'left', 'right'] as Direction[])
      for (const aspect of [0.5, 1, 2.2]) {
        const camera = new PerspectiveCamera();
        applyCamera(camera, frame(bounds, direction, aspect), aspect);
        let most = 0;
        for (let i = 0; i < 8; i += 1) {
          const at = toScene(
            [0, 1, 2].map((a) => ((i >> a) & 1 ? bounds.max : bounds.min)[a]) as Point3,
          );
          at.project(camera);
          most = Math.max(most, Math.abs(at.x), Math.abs(at.y));
          expect(at.z).toBeLessThan(1);
        }
        expect(most, `${direction} ${aspect}`).toBeLessThanOrEqual(1);
        expect(most, `${direction} ${aspect}`).toBeGreaterThan(0.6);
      }
  });
});

describe('GLB-Dateien', () => {
  beforeAll(addFileReader);
  const write = (history: History) => writeModel(plan(history), {}, (kind, id) => `${kind} ${id}`);
  const glb = (content: object, binary = 0) => {
    const json = new TextEncoder().encode(JSON.stringify(content).padEnd(400));
    const bytes = new Uint8Array(20 + json.length + binary);
    const view = new DataView(bytes.buffer);
    [0x46546c67, 2, bytes.length, json.length, 0x4e4f534a].forEach((value, i) =>
      view.setUint32(i * 4, value, true),
    );
    bytes.set(json, 20);
    return bytes.buffer;
  };

  it('geschrieben und wieder gelesen stimmen Maße und Lage', async () => {
    const { object, size } = await readModel((await write(room())).buffer);
    expect(size).toEqual([4400, 3400, 2510]);
    const names: string[] = [];
    object.traverse(({ name }: Object3D) => names.push(name));
    expect(names.some((name) => name.startsWith('body'))).toBe(true);
    expect(names).not.toContain('edges');
  });

  it('STL steht in Millimetern mit Z nach oben, OBJ bringt seine Farben mit', async () => {
    const nameOf = (kind: string) => kind;
    const stl = await writeModel(plan(room()), {}, nameOf, 'stl');
    const opened = await openMeshFile([new File([stl], 'a.stl')]);
    expect(sizeOf(opened, { unit: 1, up: 'z' }).map(Math.round)).toEqual([4400, 3400, 2510]);

    const archive = unzipSync(await writeModel(plan(room()), {}, nameOf, 'obj'));
    const files = Object.entries(archive).map(([name, content]) => new File([content], name));
    const model = await openMeshFile(files);
    expect(sizeOf(model, { unit: 1000, up: 'y' }).map(Math.round)).toEqual([4400, 3400, 2510]);
    const colors: string[] = [];
    model.object.traverse((item) => {
      if (!(item instanceof Mesh)) return;
      for (const material of [item.material].flat() as MeshStandardMaterial[])
        colors.push(material.color.getHexString());
    });
    expect(colors).toContain('804020');
  });

  it('USDZ ist ein unkomprimiertes Archiv mit einer Szene', async () => {
    const entries = unzipSync(await writeModel(plan(room()), {}, (kind) => kind, 'usdz'));
    expect(Object.keys(entries)[0]).toBe('model.usda');
    expect(new TextDecoder().decode(entries['model.usda'])).toContain('metersPerUnit = 1');
  });

  it('ein Modell steht mit seinen eingestellten Maßen an seinem Platz', async () => {
    const only = run(
      startHistory(createDocument({ id: newId(), number: '1', title: 'T', at: AT })),
      { type: 'addLevel', id: level, name: 'EG', elevation: 0, height: 2500 },
      addBox(body, [7000, 7000, 300], [600, 400, 800]),
    );
    const { object, size } = await readModel((await write(only)).buffer);
    expect(size).toEqual([600, 400, 800]);
    const sha256 = 'a'.repeat(64);
    const placed = run(only, {
      type: 'addBody',
      id: second,
      definitionId: newId(),
      definition: { kind: 'model', name: 'Modell', size: [1200, 400, 800], sha256 },
      levelId: level,
      position: [1000, 2000, 100],
      rotation: 90,
    });
    const models = new Map([[sha256, object]]);
    const scene = new SceneModel();
    scene.update(plan(run(placed, { type: 'removePlacement', id: body })), { models });
    const near = (values: number[]) => values.map((value) => expect.closeTo(value, 3));
    expect(scene.bounds()).toEqual({ min: near([800, 1400, 100]), max: near([1200, 2600, 900]) });
    // Ohne die Datei steht an derselben Stelle ein Quader.
    scene.update(plan(run(placed, { type: 'removePlacement', id: body })));
    expect(scene.bounds()).toEqual({ min: near([800, 1400, 100]), max: near([1200, 2600, 900]) });
  });

  it('lehnt Fremdes, Beschädigtes und Dateien mit Verweisen nach außen ab', async () => {
    const asset = { version: '2.0' };
    const good = (await write(room())).buffer;
    const cases: [ArrayBuffer, ModelError['code']][] = [
      [new ArrayBuffer(0), 'not-glb'],
      [new TextEncoder().encode('{"asset":{"version":"2.0"}}').buffer, 'not-glb'],
      [good.slice(0, 200), 'damaged'],
      [good.slice(0, good.byteLength - 500), 'damaged'],
      [glb({ asset, buffers: [{ uri: 'https://example.com/a.bin' }] }), 'external'],
      [glb({ asset, images: [{ uri: '../bild.png' }] }), 'external'],
      [glb({ asset, extensionsRequired: ['KHR_draco_mesh_compression'] }), 'compressed'],
      [glb({ asset, scene: 0, scenes: [{}] }), 'empty'],
    ];
    for (const [bytes, code] of cases) {
      const error: unknown = await readModel(bytes).catch((reason: unknown) => reason);
      expect(error, code).toBeInstanceOf(ModelError);
      expect((error as ModelError).code).toBe(code);
    }
  });
});
