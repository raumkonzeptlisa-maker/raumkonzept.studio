import {
  createDocument,
  execute,
  FURNITURE_TEMPLATES,
  newId,
  planOfLevel,
  startHistory,
  type Command,
  type DefinitionData,
  type History,
  type Lighting,
  type Point3,
  type TemplateId,
} from '@interior-studio/core';
import {
  BoxGeometry,
  BufferAttribute,
  Group,
  Mesh,
  MeshStandardMaterial,
  PointLight,
  Texture,
  type Object3D,
} from 'three';
import { GLTFExporter } from 'three/examples/jsm/exporters/GLTFExporter.js';
import { unzipSync } from 'three/examples/jsm/libs/fflate.module.js';
import { beforeAll, describe, expect, it } from 'vitest';
import { LightRig } from '../src/light-rig';
import { partsOfModel, readModel, SceneModel, writeModel } from '../src/model';
import { traceScene } from '../src/photo';
import { addFileReader } from './file-reader';

const AT = '2027-01-02T09:00:00.000Z';
const SHA = 'c'.repeat(64);
const IMAGE = 'd'.repeat(64);
const level = newId();
const run = (history: History, ...commands: Command[]) =>
  commands.reduce((all, command) => execute(all, command, AT), history);
const start = () =>
  run(startHistory(createDocument({ id: newId(), number: '1', title: 'T', at: AT })), {
    type: 'addLevel',
    id: level,
    name: 'EG',
    elevation: 0,
    height: 2500,
  });
const plan = ({ document }: History) => planOfLevel(document, level)!;
const put = (definitionId: string, definition: DefinitionData, position: Point3 = [0, 0, 0]) => ({
  type: 'addBody' as const,
  id: newId(),
  definitionId,
  definition,
  levelId: level,
  position,
  rotation: 0,
});
const template = (id: TemplateId) =>
  ({ ...structuredClone(FURNITURE_TEMPLATES[id]), kind: 'furniture' }) as DefinitionData;

/** Ein Sessel aus Sitz und Gestell, jeweils ein Quader von einem Meter Kantenlänge. */
async function chair(names = ['Stoff', 'Holz'], change = (_: Mesh[]) => {}): Promise<ArrayBuffer> {
  const root = new Group();
  const meshes = names.map((name, i) => {
    const mesh = new Mesh(
      new BoxGeometry(1, 1, 1),
      new MeshStandardMaterial({ name, color: i ? '#885522' : '#cccccc', roughness: 0.6 }),
    );
    mesh.position.y = i + 0.5;
    return mesh;
  });
  change(meshes);
  root.add(...meshes);
  return (await new GLTFExporter().parseAsync(root, { binary: true })) as ArrayBuffer;
}
const looksOf = (object: Object3D) => {
  const looks: Record<string, string> = {};
  object.traverse((item) => {
    if (!(item instanceof Mesh) || item.name === 'target') return;
    const { name, color } = item.material as MeshStandardMaterial;
    looks[name] = `#${color.getHexString()}`;
  });
  return looks;
};

describe('Teile eines Modells', () => {
  beforeAll(addFileReader);

  it('heißen wie in der Datei, sonst durchnummeriert, und immer verschieden', async () => {
    const { object, parts } = await readModel(await chair(['Stoff', '', 'Stoff', '__proto__']));
    expect(parts.map(({ name }) => name)).toEqual(['Stoff', 'Teil 2', 'Stoff (2)', 'Teil 4']);
    expect(partsOfModel(object)).toEqual(parts);
    expect(parts[0]).toEqual({ name: 'Stoff', color: '#cccccc', image: false });
  });

  it('nur das gewählte Teil ändert sich, in Ansicht, Bild und Dateien', async () => {
    const bytes = await chair();
    const before = new Uint8Array(bytes).slice();
    const { object } = await readModel(bytes);
    const models = new Map([[SHA, object]]);
    const [definition, blue] = [newId(), newId()];
    const placed = run(
      start(),
      put(definition, { kind: 'model', name: 'Sessel', size: [1000, 1000, 2000], sha256: SHA }),
      {
        type: 'addMaterial',
        id: blue,
        material: { name: 'Leinen', color: '#2244aa', roughness: 0.95, metalness: 0 },
      },
    );
    const dressed = run(placed, {
      type: 'updateDefinition',
      id: definition,
      changes: { materials: { Stoff: blue } },
    });
    const show = (history: History) => {
      const scene = new SceneModel();
      scene.update(plan(history), { models, materials: history.document.entities.materials });
      const looks = looksOf(scene.root);
      scene.dispose();
      return looks;
    };
    const original = { Stoff: '#cccccc', Holz: '#885522' };
    expect(show(placed)).toEqual(original);
    expect(show(dressed)).toEqual({ Stoff: '#2244aa', Holz: '#885522' });
    // Die Farbe einer Ausführung wirkt genauso, ein Material geht ihr vor.
    const colors = { Stoff: '#00ff00', Holz: '#ff0000' };
    const both = run(dressed, { type: 'updateDefinition', id: definition, changes: { colors } });
    expect(show(both)).toEqual({ Stoff: '#2244aa', Holz: '#ff0000' });

    const options = { models, materials: dressed.document.entities.materials };
    const glb = await writeModel(plan(dressed), options, () => 'Sessel');
    const again = await readModel(glb.buffer);
    expect(looksOf(again.object)).toMatchObject({ Stoff: '#2244aa', Holz: '#885522' });
    const obj = unzipSync(await writeModel(plan(dressed), options, () => 'Sessel', 'obj'));
    const library = new TextDecoder().decode(obj['modell.mtl']);
    expect(library).toContain('farbe-2244aa');
    expect(library).toContain('farbe-885522');
    expect(library).not.toContain('farbe-cccccc');
    const usdz = unzipSync(await writeModel(plan(dressed), options, () => 'Sessel', 'usdz'));
    expect(Object.keys(usdz).length).toBeGreaterThan(1);

    const image = traceScene(
      plan(dressed),
      {
        ...options,
        width: 16,
        height: 9,
        camera: { position: [0, -3000, 1000], target: [0, 0, 1000], fov: 50 },
        lighting: undefined,
        hidden: new Set(),
      },
      () => undefined,
    );
    expect(image.materials.some(({ color, roughness }) => color[2] > 0.3 && roughness > 0.9)).toBe(
      true,
    );
    // Datei und gelesenes Modell bleiben, wie sie sind.
    expect(new Uint8Array(bytes)).toEqual(before);
    expect(looksOf(object)).toEqual(original);
    expect(show(placed)).toEqual(original);
  });

  it('ein Stoffmuster erscheint in wirklicher Größe, mit und ohne Bildkoordinaten', async () => {
    const { object } = await readModel(
      await chair(['Stoff', 'Ohne'], ([, bare]) => bare!.geometry.deleteAttribute('uv')),
    );
    const [definition, fabric] = [newId(), newId()];
    const image = { sha256: IMAGE, width: 250, height: 500 };
    const look = (size: Point3) => {
      const history = run(
        start(),
        put(definition, { kind: 'model', name: 'Sessel', size, sha256: SHA }),
        {
          type: 'addMaterial',
          id: fabric,
          material: { name: 'Muster', color: '#ffffff', roughness: 1, metalness: 0, image },
        },
        {
          type: 'updateDefinition',
          id: definition,
          changes: { materials: { Stoff: fabric, Ohne: fabric } },
        },
      );
      const scene = new SceneModel();
      scene.update(plan(history), {
        models: new Map([[SHA, object]]),
        materials: history.document.entities.materials,
        images: new Map([[IMAGE, new Texture()]]),
      });
      const found: Record<string, number[]> = {};
      scene.root.traverse((item) => {
        if (!(item instanceof Mesh) || item.name === 'target') return;
        const { name, map } = item.material as MeshStandardMaterial;
        expect((item.geometry.getAttribute('uv') as BufferAttribute).count).toBeGreaterThan(0);
        found[name] = map!.repeat.toArray().map((value) => Math.round(value * 1000) / 1000);
      });
      scene.dispose();
      return found;
    };
    // Eine Seite des Würfels misst 1 m. Das Bild zeigt 0,25 m mal 0,5 m.
    expect(look([1000, 1000, 2000])).toEqual({ Stoff: [4, -2], Ohne: [4, 2] });
    // Doppelt so groß aufgestellt bleibt das Muster gleich groß, es wiederholt sich öfter.
    expect(look([2000, 2000, 4000])).toEqual({ Stoff: [8, -4], Ohne: [8, 4] });
  });
});

describe('Runde Möbel', () => {
  it('jede Vorlage ergibt gültige Netze in ihren Maßen, auch geschnitten', () => {
    for (const id of Object.keys(FURNITURE_TEMPLATES) as TemplateId[]) {
      const history = run(start(), put(newId(), template(id)));
      const scene = new SceneModel();
      scene.update(plan(history));
      const { min, max } = scene.bounds()!;
      FURNITURE_TEMPLATES[id].size.forEach((value, axis) =>
        expect(max[axis]! - min[axis]!, `${id} ${axis}`).toBeLessThanOrEqual(value + 0.1),
      );
      scene.update(plan(history), { cut: { axis: 'x', at: 0, keep: 'low' } });
      expect(scene.bounds()!.max[0], id).toBeLessThan(0.1);
      scene.root.traverse((item) => {
        if (!(item instanceof Mesh)) return;
        const points = item.geometry.getAttribute('position').array as Float32Array;
        expect(points.every(Number.isFinite), id).toBe(true);
      });
      scene.dispose();
    }
  });

  it('200 Möbel in einem Raum bleiben flüssig', () => {
    const ids: TemplateId[] = ['sofa', 'bed', 'chair', 'baseCabinet', 'floorLamp'];
    const many = run(
      start(),
      ...Array.from({ length: 200 }, (_, i) =>
        put(newId(), template(ids[i % 5]!), [(i % 20) * 3000, Math.floor(i / 20) * 3000, 0]),
      ),
    );
    const scene = new SceneModel();
    const first = performance.now();
    scene.update(plan(many));
    const built = performance.now() - first;
    const [body] = plan(many).bodies;
    const moved = plan(
      run(many, {
        type: 'updatePlacement',
        id: body!.placement.id,
        changes: { position: [100, 0, 0] },
      }),
    );
    const again = performance.now();
    expect(scene.update(moved)).toBeLessThanOrEqual(3);
    const update = performance.now() - again;
    let triangles = 0;
    scene.root.traverse((item) => {
      if (item instanceof Mesh) triangles += item.geometry.getAttribute('position').count / 3;
    });
    console.info(
      `200 Möbel: Aufbau ${built.toFixed(0)} ms, Verschieben ${update.toFixed(0)} ms, ${triangles} Dreiecke`,
    );
    expect(triangles).toBeLessThan(600_000);
    expect(built).toBeLessThan(5000);
    expect(update).toBeLessThan(500);
    scene.dispose();
  });
});

describe('Leuchten mit Körper', () => {
  const night: Lighting = {
    mode: 'real',
    latitude: 52.52,
    longitude: 13.405,
    north: 0,
    at: '2027-06-21T23:00:00.000Z',
    exposure: 0,
  };
  const definition = newId();
  const lit = run(start(), put(definition, template('floorLamp'), [1000, 1000, 0]));
  const lamps = (rig: LightRig) => {
    const found: PointLight[] = [];
    rig.root.traverse((item) => item instanceof PointLight && found.push(item));
    return found;
  };

  it('das Licht geht mit, und der Schirm leuchtet nur, wenn die Leuchten brennen', () => {
    const rig = new LightRig();
    rig.update(plan(lit), night);
    expect(lamps(rig)[0]!.position.toArray()).toEqual([1, expect.closeTo(1.45, 6), -1]);
    const [body] = plan(lit).bodies;
    const moved = run(lit, {
      type: 'updatePlacement',
      id: body!.placement.id,
      changes: { position: [3000, 500, 200] },
    });
    rig.update(plan(moved), night);
    expect(lamps(rig)).toHaveLength(1);
    expect(lamps(rig)[0]!.position.toArray()).toEqual([3, expect.closeTo(1.65, 6), -0.5]);
    rig.update(plan(moved), night, { hidden: new Set(['furniture']) });
    expect(lamps(rig)).toHaveLength(0);
    rig.dispose();

    const scene = new SceneModel();
    const glowing = () => {
      let count = 0;
      scene.root.traverse((item) => {
        if (item instanceof Mesh && (item.material as MeshStandardMaterial).emissive.r > 0)
          count += 1;
      });
      return count;
    };
    scene.update(plan(lit));
    expect(glowing()).toBe(0);
    scene.update(plan(lit), { lit: true });
    expect(glowing()).toBe(1);
    scene.dispose();
  });

  it('im gerechneten Bild gehört der Körper zu seiner Lichtquelle', () => {
    const trace = traceScene(
      plan(lit),
      {
        width: 16,
        height: 9,
        camera: { position: [1000, -2000, 1000], target: [1000, 1000, 1000], fov: 50 },
        lighting: night,
        hidden: new Set(),
        materials: {},
      },
      () => undefined,
    );
    expect(trace.lights).toHaveLength(1);
    expect(trace.materials.filter(({ lamp }) => lamp === 0)).toHaveLength(2);
    expect(trace.materials.filter(({ emission }) => emission[0] > 0)).toHaveLength(1);
  });
});
