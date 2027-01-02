import { describe, expect, it } from 'vitest';
import { buildBvh, cast, type Hit } from '../src/trace/bvh';
import { autoExposure, denoise, develop } from '../src/trace/develop';
import { CHANNELS, Tracer, type TraceMaterial, type TraceScene } from '../src/trace/tracer';

type Triple = [number, number, number];
let seed = 5;
const random = () => {
  seed = (seed * 48_271) % 2_147_483_647;
  return seed / 2_147_483_647;
};

/** Ein Viereck aus Ecke und zwei Kanten. */
const quad = (c: Triple, a: Triple, b: Triple): number[][] => {
  const at = (s: number, t: number) => c.map((v, i) => v + a[i]! * s + b[i]! * t);
  return [
    [...at(0, 0), ...at(1, 0), ...at(1, 1)],
    [...at(0, 0), ...at(1, 1), ...at(0, 1)],
  ];
};
const box = (size: number): number[][] => [
  ...quad([0, 0, 0], [size, 0, 0], [0, 0, size]),
  ...quad([0, size, 0], [size, 0, 0], [0, 0, size]),
  ...quad([0, 0, 0], [size, 0, 0], [0, size, 0]),
  ...quad([0, 0, size], [size, 0, 0], [0, size, 0]),
  ...quad([0, 0, 0], [0, size, 0], [0, 0, size]),
  ...quad([size, 0, 0], [0, size, 0], [0, 0, size]),
];
const matte = (value: number, changes: Partial<TraceMaterial> = {}): TraceMaterial => ({
  color: [value, value, value],
  roughness: 1,
  metalness: 0,
  emission: [0, 0, 0],
  glass: false,
  ...changes,
});
const sky = (value: number) => {
  const all: Triple = [value, value, value];
  return { zenith: all, horizon: all, ground: all };
};
const scene = (triangles: number[][], changes: Partial<TraceScene> = {}): TraceScene => ({
  width: 24,
  height: 24,
  camera: { position: [0, 3, 0], right: [0.1, 0, 0], up: [0, 0, -0.1], forward: [0, -1, 0] },
  positions: new Float32Array(triangles.flat()),
  normals: new Float32Array(triangles.length * 9),
  uvs: new Float32Array(triangles.length * 6),
  materialOf: new Uint16Array(triangles.length),
  materials: [matte(0.5)],
  images: [],
  lights: [],
  sky: sky(0),
  portals: [],
  ...changes,
});
function render(input: TraceScene, passes: number): Float32Array<ArrayBuffer> {
  const tracer = new Tracer(input);
  const sum = new Float32Array(input.width * input.height * CHANNELS);
  for (let pass = 0; pass < passes; pass += 1)
    tracer.rows(0, input.height, pass).forEach((value, i) => (sum[i]! += value));
  return sum;
}
const mean = (sum: Float32Array, passes: number, channel = 1) => {
  let total = 0;
  for (let i = channel; i < sum.length; i += CHANNELS) total += sum[i]!;
  return total / (sum.length / CHANNELS) / passes;
};
const floor = quad([-50, 0, -50], [100, 0, 0], [0, 0, 100]);

describe('Suchbaum', () => {
  it('findet auf jedem Strahl dasselbe Dreieck wie das Durchsuchen von allen', () => {
    const triangles = Array.from({ length: 800 }, () => {
      const c = [random() * 10, random() * 10, random() * 10];
      return Array.from({ length: 9 }, (_, i) => c[i % 3]! + random() * 1.5);
    });
    const positions = new Float32Array(triangles.flat());
    const bvh = buildBvh(positions);
    const each = triangles.map((triangle) => buildBvh(new Float32Array(triangle)));
    const [hit, single]: Hit[] = [
      { at: -1, distance: 0, u: 0, v: 0 },
      { at: -1, distance: 0, u: 0, v: 0 },
    ] as [Hit, Hit];
    let hits = 0;
    for (let i = 0; i < 1500; i += 1) {
      const from: Triple = [random() * 20 - 5, random() * 20 - 5, random() * 20 - 5];
      const to = [random() * 10, random() * 10, random() * 10];
      // Jeder zehnte Strahl liegt genau in einer Achse, dort teilt man leicht durch null.
      const ray: Triple =
        i % 10 === 0 ? [0, i % 20 === 0 ? 1 : -1, 0] : (to.map((v, k) => v - from[k]!) as Triple);
      let nearest = Infinity;
      for (const one of each)
        if (cast(one, ...from, ...ray, nearest, single!)) nearest = single!.distance;
      const found = cast(bvh, ...from, ...ray, Infinity, hit!);
      expect(found).toBe(nearest < Infinity);
      if (found) expect(hit!.distance).toBeCloseTo(nearest, 4);
      if (found) hits += 1;
    }
    expect(hits).toBeGreaterThan(300);
  });
});

describe('Lichtwege', () => {
  it('eine matte Fläche unter gleichmäßigem Himmel gibt genau ihren Anteil zurück', () => {
    // Ohne Glanz wäre es exakt 0,5. Der Glanz nimmt mindestens 4 % davon weg und gibt bei
    // Rauheit 1 nur 0,04 · (1 - ln 2) zurück: 0,48 + 0,012, am Rand etwas mehr Spiegelung.
    const value = mean(render(scene(floor, { sky: sky(1) }), 200), 200);
    expect(value).toBeGreaterThan(0.485);
    expect(value).toBeLessThan(0.5);
  });

  it('keine Oberfläche gibt mehr Licht zurück, als auf sie fällt', () => {
    for (const roughness of [0.05, 0.3, 0.7, 1])
      for (const metalness of [0, 1]) {
        const materials = [matte(1, { roughness, metalness })];
        const value = mean(render(scene(floor, { sky: sky(1), materials }), 120), 120);
        expect(value, `${roughness}/${metalness}`).toBeLessThan(1.01);
        if (roughness < 0.5) expect(value, `${roughness}/${metalness}`).toBeGreaterThan(0.93);
        // Senkrecht auf ganz raues Metall geschaut, lässt sich das Integral ausrechnen: 1 - ln 2.
        if (roughness === 1 && metalness === 1)
          expect(Math.abs(value - (1 - Math.LN2))).toBeLessThan(0.01);
      }
  });

  it('eine Leuchte beleuchtet nach dem Abstandsgesetz, die Sonne mit ihrem Kosinus', () => {
    const lights = [
      { position: [0, 2, 0] as Triple, intensity: [100, 100, 100] as Triple, radius: 0.01 },
    ];
    const camera = {
      position: [0, 1, 0] as Triple,
      right: [0.02, 0, 0] as Triple,
      up: [0, 0, -0.02] as Triple,
      forward: [0, -1, 0] as Triple,
    };
    // 100 cd in 2 m Höhe ergeben 25 lx. Matt mit 0,5 heißt 25 · 0,5 / π, dazu etwas Glanz.
    const lit = mean(render(scene(floor, { lights, camera }), 60), 60);
    expect(lit / ((25 * 0.5) / Math.PI)).toBeGreaterThan(0.95);
    expect(lit / ((25 * 0.5) / Math.PI)).toBeLessThan(1.1);
    const height = Math.SQRT1_2;
    const sun = { direction: [height, height, 0] as Triple, irradiance: [10, 10, 10] as Triple };
    const sunny = mean(render(scene(floor, { sun }), 60), 60);
    expect(sunny / ((10 * height * 0.5) / Math.PI)).toBeGreaterThan(0.94);
    expect(sunny / ((10 * height * 0.5) / Math.PI)).toBeLessThan(1.1);
  });

  it('ein Strahler leuchtet nur in seinem Kegel, ein Körper wirft Schatten', () => {
    const light = {
      position: [0, 2, 0] as Triple,
      intensity: [100, 100, 100] as Triple,
      radius: 0.01,
      cone: { inner: Math.cos(0.1), outer: Math.cos(0.2) },
    };
    const beside = {
      position: [3, 1, 0] as Triple,
      right: [0.02, 0, 0] as Triple,
      up: [0, 0, -0.02] as Triple,
      forward: [0, -1, 0] as Triple,
    };
    expect(mean(render(scene(floor, { lights: [light], camera: beside }), 10), 10)).toBe(0);
    const shade = quad([-1, 1.5, -1], [2, 0, 0], [0, 0, 2]);
    const below = { ...beside, position: [0, 1, 0] as Triple };
    const round = { position: light.position, intensity: light.intensity, radius: 0.01 };
    const shaded = scene([...floor, ...shade], { lights: [round], camera: below });
    const open = scene(floor, { lights: [round], camera: below });
    // Ganz dunkel ist es nicht: Der helle Boden daneben strahlt über die Unterseite zurück.
    expect(mean(render(shaded, 40), 40)).toBeLessThan(mean(render(open, 40), 40) / 200);
  });

  it('durch den eigenen Schirm geht das Licht einer Leuchte, durch einen fremden nicht', () => {
    const light = {
      position: [0, 2, 0] as Triple,
      intensity: [100, 100, 100] as Triple,
      radius: 0.01,
    };
    const camera = {
      position: [0, 1, 0] as Triple,
      right: [0.02, 0, 0] as Triple,
      up: [0, 0, -0.02] as Triple,
      forward: [0, -1, 0] as Triple,
    };
    const shade = quad([-1, 1.5, -1], [2, 0, 0], [0, 0, 2]);
    const below = (lamp: number) => {
      const materialOf = new Uint16Array([0, 0, 1, 1]);
      const materials = [matte(0.5), matte(0.5, { lamp })];
      const input = scene([...floor, ...shade], { lights: [light], camera, materialOf, materials });
      return mean(render(input, 40), 40);
    };
    const open = mean(render(scene(floor, { lights: [light], camera }), 40), 40);
    expect(below(0) / open).toBeGreaterThan(0.95);
    expect(below(1) / open).toBeLessThan(0.05);
  });

  it('in einem geschlossenen Raum stimmt das mehrfach zurückgeworfene Licht', () => {
    // Ulbricht: mittlere Beleuchtung der Wände aus Rückwürfen = Φ/A · ρ/(1-ρ).
    const rho = 0.5;
    const materials = [matte(rho, { roughness: 1 })];
    const lights = [
      { position: [1, 1, 1] as Triple, intensity: [1, 1, 1] as Triple, radius: 0.01 },
    ];
    let total = 0;
    const views: [Triple, Triple, Triple][] = [
      [
        [1, 0, 0],
        [0, 1, 0],
        [0, 0, -1],
      ],
      [
        [1, 0, 0],
        [0, 1, 0],
        [0, 0, 1],
      ],
      [
        [0, 0, 1],
        [0, 1, 0],
        [1, 0, 0],
      ],
      [
        [0, 0, 1],
        [0, 1, 0],
        [-1, 0, 0],
      ],
      [
        [1, 0, 0],
        [0, 0, 1],
        [0, 1, 0],
      ],
      [
        [1, 0, 0],
        [0, 0, 1],
        [0, -1, 0],
      ],
    ];
    for (const [right, up, forward] of views) {
      // Aus der Mitte sieht jede Ansicht genau eine Wand ganz. Gewichtet wird nach Fläche.
      const input = scene(box(2), {
        materials,
        lights,
        camera: { position: [1, 1, 1], right, up, forward },
      });
      total += mean(render(input, 80), 80) / 6;
    }
    const flux = 4 * Math.PI;
    const area = 6 * 4;
    const expected = ((flux / area) * (1 + rho / (1 - rho)) * rho) / Math.PI;
    expect(total / expected).toBeGreaterThan(0.95);
    expect(total / expected).toBeLessThan(1.08);
  });

  it('die gezielte Suche nach dem Fenster ändert das Ergebnis nicht, nur das Rauschen', () => {
    // Ein Raum mit einem Loch in der Decke, 0,5 m mal 0,5 m.
    const lid = [
      ...quad([0, 2, 0], [2, 0, 0], [0, 0, 0.75]),
      ...quad([0, 2, 1.25], [2, 0, 0], [0, 0, 0.75]),
      ...quad([0, 2, 0.75], [0.75, 0, 0], [0, 0, 0.5]),
      ...quad([1.25, 2, 0.75], [0.75, 0, 0], [0, 0, 0.5]),
    ];
    const room = [...box(2).filter((_, i) => i !== 2 && i !== 3), ...lid];
    const camera = {
      position: [1, 1, 1] as Triple,
      right: [1, 0, 0] as Triple,
      up: [0, 0, -1] as Triple,
      forward: [0, -1, 0] as Triple,
    };
    const portal = { corner: [0.75, 2, 0.75], a: [0.5, 0, 0], b: [0, 0, 0.5] } as const;
    const input = scene(room, { sky: sky(1), camera });
    const plain = render(input, 400);
    const guided = render(
      { ...input, portals: [portal as unknown as TraceScene['portals'][number]] },
      400,
    );
    expect(mean(guided, 400) / mean(plain, 400)).toBeGreaterThan(0.96);
    expect(mean(guided, 400) / mean(plain, 400)).toBeLessThan(1.04);
    const spread = (sum: Float32Array) => mean(sum, 400, 3) - mean(sum, 400) ** 2;
    expect(spread(guided)).toBeLessThan(spread(plain) / 4);
  }, 20_000);

  it('Glas lässt Sonne durch und gleicher Durchgang ergibt dasselbe Bild', () => {
    const pane = quad([-5, 1, -5], [10, 0, 0], [0, 0, 10]);
    const sun = { direction: [0, 1, 0] as Triple, irradiance: [10, 10, 10] as Triple };
    const input = scene([...floor, ...pane], {
      sun,
      materials: [matte(0.5), matte(1, { glass: true })],
      materialOf: new Uint16Array([0, 0, 1, 1]),
      camera: {
        position: [0, 0.5, 0],
        right: [0.1, 0, 0],
        up: [0, 0, -0.1],
        forward: [0, -1, 0],
      },
    });
    const value = mean(render(input, 30), 30) / ((10 * 0.5) / Math.PI);
    expect(value).toBeGreaterThan(0.9);
    expect(value).toBeLessThan(1.05);
    expect(render(input, 2)).toEqual(render(input, 2));
  });
});

describe('Entwickeln', () => {
  it('die Belichtung hängt am Mittel der Flächen, nicht an einzelnen dunklen Punkten', () => {
    const [width, height] = [48, 48];
    const even = new Float32Array(width * height * CHANNELS);
    const grainy = new Float32Array(width * height * CHANNELS);
    for (let i = 0; i < width * height; i += 1) {
      const normal = [1, 1, 1, 0, 1, 0];
      even.set([0.1, 0.1, 0.1, 0.01, ...normal], i * CHANNELS);
      const light = i % 4 === 0 ? 0.4 : 0;
      grainy.set([light, light, light, light * light, ...normal], i * CHANNELS);
    }
    expect(autoExposure(even, width, 1)).toBeCloseTo(2.2, 2);
    expect(autoExposure(grainy, width, 1)).toBeCloseTo(2.2, 2);
    expect(autoExposure(new Float32Array(CHANNELS), 1, 1)).toBe(1);
  });

  it('glättet Rauschen, lässt Kanten stehen und trifft Schwarz, Grau und Weiß', () => {
    const [width, height] = [32, 32];
    const sum = new Float32Array(width * height * CHANNELS);
    for (let i = 0; i < width * height; i += 1) {
      const left = i % width < 16;
      const value = (left ? 0.2 : 0.8) * (0.5 + random());
      const light = value * 0.5;
      sum.set(
        [light, light, light, light * light * 1.1, 0.5, 0.5, 0.5, left ? 1 : 0, left ? 0 : 1, 0],
        i * CHANNELS,
      );
    }
    const smooth = denoise(sum, width, height, 1);
    const column = (x: number) =>
      Array.from({ length: height }, (_, y) => smooth[(y * width + x) * 3]!);
    const spread = (values: number[]) => Math.max(...values) - Math.min(...values);
    expect(spread(column(4))).toBeLessThan(0.05);
    const [dark, bright] = [15, 16].map((x) => column(x).reduce((a, b) => a + b) / height);
    expect(dark).toBeGreaterThan(0.08);
    expect(dark).toBeLessThan(0.12);
    expect(bright).toBeGreaterThan(0.33);

    const out = new Uint8ClampedArray(12);
    develop(new Float32Array([0, 0, 0, 0.18, 0.18, 0.18, 50, 50, 50]), 3, 1, out);
    expect(out[0]).toBe(0);
    expect(out[4]).toBeGreaterThan(90);
    expect(out[4]).toBeLessThan(150);
    expect(out[8]).toBeGreaterThan(250);
  });
});
