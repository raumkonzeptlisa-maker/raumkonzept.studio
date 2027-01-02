import {
  createDocument,
  execute,
  newId,
  planOfLevel,
  startHistory,
  wallsAroundRoom,
  type Command,
  type Light,
  type Lighting,
} from '@interior-studio/core';
import { DirectionalLight, PerspectiveCamera, PointLight, SpotLight } from 'three';
import { describe, expect, it } from 'vitest';
import { candela, dayOf, LightRig, MAX_LIVE_LIGHTS } from '../src/light-rig';
import { applyCamera, toScene, type CameraState } from '../src/camera';
import { isInside, traceScene, type PhotoOptions } from '../src/photo';

const AT = '2027-01-02T09:00:00.000Z';
const level = newId();
const material = newId();
const walls = wallsAroundRoom(undefined, [0, 0], [4000, 3000], 200).map((wall) => ({
  ...wall,
  id: newId(),
}));
type NewLight = Extract<Command, { type: 'addLight' }>['light'];
const lamp: NewLight = {
  levelId: level,
  name: 'Leuchte',
  kind: 'lamp',
  position: [2000, 1500, 2200],
  lumens: 1000,
  kelvin: 2700,
  beam: 60,
};
const commands: Command[] = [
  { type: 'addLevel', id: level, name: 'EG', elevation: 0, height: 2500 },
  {
    type: 'addWalls',
    levelId: level,
    walls,
    room: { id: newId(), name: 'Raum', at: [2000, 1500] },
  },
  {
    type: 'addOpening',
    id: newId(),
    opening: {
      kind: 'window',
      wallId: walls[0]!.id,
      offset: 1000,
      width: 1200,
      height: 1300,
      sill: 900,
    },
  } as Command,
  {
    type: 'addMaterial',
    id: material,
    material: { name: 'Rot', color: '#ff0000', roughness: 0.4, metalness: 0 },
  } as Command,
  {
    type: 'addBody',
    id: newId(),
    definitionId: newId(),
    definition: {
      kind: 'box',
      name: 'Q',
      size: [600, 600, 800],
      color: '#808080',
      materialId: material,
    },
    levelId: level,
    position: [2000, 1500, 0],
    rotation: 0,
  } as Command,
];
const base = commands.reduce(
  (all, command) => execute(all, command, AT),
  startHistory(createDocument({ id: newId(), number: '1', title: 'T', at: AT })),
);
const withLights = (...lights: NewLight[]) =>
  lights.reduce((all, light) => execute(all, { type: 'addLight', id: newId(), light }, AT), base);
const planOf = ({ document }: typeof base) => planOfLevel(document, level)!;
const noon: Lighting = {
  mode: 'real',
  latitude: 52.52,
  longitude: 13.405,
  north: 0,
  at: '2027-06-21T11:00:00.000Z',
  exposure: 0,
};
const night = { ...noon, at: '2027-06-21T23:00:00.000Z' };
const inside: CameraState = {
  position: [2000, 400, 1600],
  target: [2000, 2500, 1200],
  fov: 60,
};

describe('Lichtaufbau der Arbeitsansicht', () => {
  it('ein Strahler bündelt denselben Lichtstrom in seinen Kegel', () => {
    expect(candela({ kind: 'lamp', lumens: 1000, beam: 60 })).toBeCloseTo(79.58, 1);
    expect(candela({ kind: 'spot', lumens: 1000, beam: 180 })).toBeCloseTo(159.15, 1);
    expect(candela({ kind: 'spot', lumens: 1000, beam: 60 })).toBeGreaterThan(1000);
  });

  it('mittags scheint die Sonne von Süden, nachts leuchten nur die Leuchten', () => {
    const rig = new LightRig();
    const plan = planOf(withLights(lamp, { ...lamp, kind: 'spot' }));
    rig.update(plan, noon);
    const sun = rig.root.children.find((child) => child instanceof DirectionalLight)!;
    expect(sun.visible).toBe(true);
    // Norden liegt im Plan oben, also bei negativem z. Die Sonne steht auf der anderen Seite.
    expect(sun.position.z - sun.target.position.z).toBeGreaterThan(0);
    rig.update(plan, night);
    expect(sun.visible).toBe(false);
    const lights: unknown[] = [];
    rig.root.traverse((child) => {
      if (child instanceof PointLight || child instanceof SpotLight) lights.push(child);
    });
    expect(lights).toHaveLength(2);
    rig.dispose();
  });

  it('zeigt alle Leuchten, lässt aber nur einige zugleich leuchten, und findet sie beim Anklicken', () => {
    const rig = new LightRig();
    const many = Array.from({ length: MAX_LIVE_LIGHTS + 3 }, (_, i) => ({
      ...lamp,
      position: [500 + i * 200, 1500, 2200] as Light['position'],
    }));
    const plan = planOf(withLights(...many));
    rig.update(plan, night);
    let live = 0;
    rig.root.traverse((child) => {
      if (child instanceof PointLight) live += 1;
    });
    expect(live).toBe(MAX_LIVE_LIGHTS);
    const eye = new PerspectiveCamera();
    applyCamera(eye, { position: [2000, -4000, 2200], target: [2000, 0, 2200], fov: 50 }, 1);
    // Auch die letzte, die nicht mehr leuchtet, lässt sich anfassen.
    const last = plan.lights.at(-1)!;
    const spot = toScene(last.position).project(eye);
    expect(rig.pick(eye, [spot.x, spot.y])).toMatchObject({ layer: 'lights', id: last.id });
    expect(rig.pick(eye, [0, 0.9])).toBeUndefined();
    rig.dispose();
  });
});

describe('Szene für das Bild', () => {
  const options = (changes: Partial<PhotoOptions> = {}): PhotoOptions => ({
    width: 160,
    height: 90,
    camera: inside,
    lighting: noon,
    hidden: new Set(),
    materials: base.document.entities.materials,
    ...changes,
  });
  const none = () => undefined;

  it('von innen mit Decke und Fenster als Lichtquelle, von außen ohne', () => {
    const plan = planOf(base);
    expect(isInside(plan, inside)).toBe(true);
    const room = traceScene(plan, options(), none);
    expect(room.portals).toHaveLength(1);
    const [portal] = room.portals;
    expect(Math.hypot(...portal!.a)).toBeCloseTo(1.2, 5);
    expect(Math.hypot(...portal!.b)).toBeCloseTo(1.3, 5);
    const outside: CameraState = { ...inside, position: [-6000, -6000, 6000] };
    expect(isInside(plan, outside)).toBe(false);
    const away = traceScene(plan, options({ camera: outside }), none);
    expect(away.portals).toHaveLength(0);
    expect(away.materialOf.length).toBeLessThan(room.materialOf.length);
    expect(room.positions).toHaveLength(room.materialOf.length * 9);
    expect(room.normals).toHaveLength(room.positions.length);
    expect(room.uvs).toHaveLength(room.materialOf.length * 6);
  });

  it('nimmt Material, Scheibe, Sonne und Leuchten mit', () => {
    const lit = planOf(withLights({ ...lamp, kind: 'spot' }));
    const scene = traceScene(lit, options(), none);
    expect(scene.materials.some(({ glass }) => glass)).toBe(true);
    const red = scene.materials.find(({ color }) => color[0] > 0.99 && color[1] < 0.01);
    expect(red).toMatchObject({ roughness: 0.4, metalness: 0, glass: false });
    expect(scene.sun!.direction[1]).toBeGreaterThan(0.8);
    expect(scene.lights).toHaveLength(1);
    expect(scene.lights[0]!.cone!.outer).toBeCloseTo(Math.cos(Math.PI / 6), 5);
    const dark = traceScene(lit, options({ lighting: night, hidden: new Set(['lights']) }), none);
    expect(dark.sun).toBeUndefined();
    expect(dark.lights).toHaveLength(0);
  });

  it('der Himmel bringt genau die Beleuchtungsstärke, mit der auch die Arbeitsansicht rechnet', () => {
    const { sky } = traceScene(planOf(base), options(), none);
    const day = dayOf(noon, false);
    // Zahlenprobe: Summe über die Halbkugel von Leuchtdichte mal Kosinus.
    let sum = 0;
    const steps = 2000;
    for (let i = 0; i < steps; i += 1) {
      const up = (i + 0.5) / steps;
      const t = Math.exp(-up * 5);
      const at = (c: number) => sky.zenith[c]! + (sky.horizon[c]! - sky.zenith[c]!) * t;
      sum += ((0.2126 * at(0) + 0.7152 * at(1) + 0.0722 * at(2)) * up * 2 * Math.PI) / steps;
    }
    expect(sum / (day.sky * day.scale)).toBeCloseTo(1, 2);
  });
});
