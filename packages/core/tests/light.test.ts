import { describe, expect, it } from 'vitest';
import {
  colorOfKelvin,
  daylight,
  drawPlan,
  newId,
  pick,
  planOfLevel,
  solidsOf,
  sunDirection,
  sunPosition,
  undo,
  volumeOf,
  wallsAroundRoom,
  type Lighting,
} from '../src/index';
import { addLevel, LEVEL, run, start, uid } from './helpers';

const BERLIN = [52.52, 13.405] as const;
/** Höchster Stand eines Tages, in Minutenschritten gesucht. */
function noon(day: string, [latitude, longitude]: readonly [number, number]) {
  let best = { altitude: -90, azimuth: 0, minute: 0 };
  for (let minute = 0; minute < 1440; minute += 1) {
    const at = new Date(Date.parse(`${day}T00:00:00Z`) + minute * 60_000);
    const now = sunPosition(at, latitude, longitude);
    if (now.altitude > best.altitude) best = { ...now, minute };
  }
  return best;
}

describe('Sonne', () => {
  it('steht zu den Sonnenwenden mittags so hoch, wie es die Geografie verlangt', () => {
    // Höhe am Mittag = 90° minus Breite plus Neigung der Erdachse.
    expect(noon('2027-06-21', BERLIN).altitude).toBeCloseTo(90 - 52.52 + 23.436, 1);
    expect(noon('2027-12-22', BERLIN).altitude).toBeCloseTo(90 - 52.52 - 23.436, 1);
    expect(noon('2027-06-21', BERLIN).azimuth).toBeCloseTo(180, 0);
    // Auf der Südhalbkugel steht sie mittags im Norden.
    const sydney = noon('2027-12-22', [-33.87, 151.21]);
    expect(Math.min(sydney.azimuth, 360 - sydney.azimuth)).toBeLessThan(1);
    // Wahrer Mittag in Berlin am 21. Juni: 12 Uhr UTC minus 53,6 min Länge plus 1,9 min Zeitgleichung.
    expect(noon('2027-06-21', BERLIN).minute).toBeGreaterThanOrEqual(667);
    expect(noon('2027-06-21', BERLIN).minute).toBeLessThanOrEqual(669);
  });

  it('geht morgens im Osten auf und folgt der Nordrichtung des Plans', () => {
    const morning = sunPosition(new Date('2027-03-20T06:00:00Z'), ...BERLIN);
    expect(morning.azimuth).toBeGreaterThan(90);
    expect(morning.azimuth).toBeLessThan(110);
    const [x, y, z] = sunDirection({ altitude: 30, azimuth: 90 }, 0);
    expect([x, y, z]).toEqual([
      expect.closeTo(0.866, 3),
      expect.closeTo(0, 9),
      expect.closeTo(0.5, 9),
    ]);
    // Liegt Norden auf dem Plan rechts, steht die Sonne im Osten unten.
    const turned = sunDirection({ altitude: 0, azimuth: 90 }, 90);
    expect(turned[1]).toBeCloseTo(-1, 9);
  });

  it('wird mit der Höhe heller und lässt nachts nur Dunkelheit', () => {
    const at = (altitude: number) => daylight({ altitude, azimuth: 0 });
    expect(at(60).sun).toBeGreaterThan(90_000);
    expect(at(60).sun).toBeLessThan(110_000);
    expect(at(10).sun).toBeLessThan(at(30).sun);
    expect(at(-1).sun).toBe(0);
    expect(at(-18).sky).toBeLessThan(0.01);
    expect(at(0.01).sky).toBeCloseTo(at(0).sky, -3);
  });

  it('warmes Licht ist rötlich, kaltes bläulich, 6500 Kelvin nahezu weiß', () => {
    const [warm, white, cold] = [2700, 6500, 10_000].map(colorOfKelvin) as [
      [number, number, number],
      [number, number, number],
      [number, number, number],
    ];
    expect(warm[0]).toBe(1);
    expect(warm[2]).toBeLessThan(0.3);
    for (const part of white) expect(part).toBeGreaterThan(0.9);
    expect(cold[2]).toBe(1);
  });
});

describe('Leuchten und Decke', () => {
  const light = {
    levelId: LEVEL,
    name: 'Strahler',
    kind: 'spot' as const,
    position: [2000, 1000, 2400] as [number, number, number],
    lumens: 800,
    kelvin: 3000,
    beam: 60,
  };
  const walls = wallsAroundRoom(undefined, [0, 0], [4000, 3000], 200).map((wall) => ({
    ...wall,
    id: newId(),
  }));
  const base = () =>
    run(
      start(),
      addLevel,
      { type: 'addWalls', levelId: LEVEL, walls },
      { type: 'addLight', id: uid(90), light },
    );

  it('steht im Plan, lässt sich treffen, ändern und löschen', () => {
    const history = base();
    const shapes = drawPlan(history.document, LEVEL, 50);
    expect(shapes.filter(({ layer }) => layer === 'lights').length).toBe(6);
    expect(pick(history.document, LEVEL, shapes, [2000, 1000], 20)).toEqual({
      layer: 'lights',
      id: uid(90),
    });
    expect(() =>
      run(history, { type: 'updateLight', id: uid(90), changes: { lumens: 0 } }),
    ).toThrow('invalid');
    const removed = run(history, { type: 'removeLight', id: uid(90) });
    expect(planOfLevel(removed.document, LEVEL)!.lights).toEqual([]);
    expect(undo(removed).document.entities.lights[uid(90)]).toMatchObject(light);
    expect(() => run(history, { type: 'removeLevel', id: LEVEL })).toThrow('in-use');
  });

  it('die Decke erscheint nur auf Wunsch und deckt genau den Raum', () => {
    const plan = planOfLevel(base().document, LEVEL)!;
    expect(solidsOf(plan).some(({ kind }) => kind === 'ceiling')).toBe(false);
    const [ceiling] = solidsOf(plan, undefined, { ceiling: true }).filter(
      ({ kind }) => kind === 'ceiling',
    );
    expect(volumeOf(ceiling!) / 10).toBeCloseTo(4000 * 3000, 3);
    expect(ceiling!.bottom).toBe(plan.level.height);
  });

  it('die Lichteinstellungen gehören zum Projekt und werden geprüft', () => {
    const lighting: Lighting = {
      mode: 'real',
      latitude: 52.5,
      longitude: 13.4,
      north: 0,
      at: '2027-06-21T10:00:00Z',
      exposure: 0,
    };
    const set = run(base(), { type: 'setLighting', lighting });
    expect(set.document.settings.lighting).toEqual(lighting);
    expect(undo(set).document.settings.lighting).toBeUndefined();
    expect(() =>
      run(base(), { type: 'setLighting', lighting: { ...lighting, latitude: 91 } }),
    ).toThrow('invalid');
  });
});
