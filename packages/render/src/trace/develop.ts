import { CHANNELS, luminance } from './tracer';

/** Kantenlänge der Kacheln, über die zuerst gemittelt wird. */
const TILE = 12;

/**
 * Belichtung, bei der die mittlere Helligkeit des Bildes einem mittleren Grau entspricht. Gemittelt
 * wird über Kacheln, sonst machten die vielen noch dunklen Punkte des ersten Durchgangs alles hell.
 */
export function autoExposure(sum: Float32Array, width: number, passes: number): number {
  const height = sum.length / CHANNELS / width;
  let [total, tiles] = [0, 0];
  for (let top = 0; top < height; top += TILE)
    for (let left = 0; left < width; left += TILE) {
      let [light, count] = [0, 0];
      for (let y = top; y < Math.min(height, top + TILE); y += 1)
        for (let x = left; x < Math.min(width, left + TILE); x += 1) {
          const i = (y * width + x) * CHANNELS;
          // Himmel und andere Flächen ohne Richtung bestimmen die Belichtung nicht.
          if (sum[i + 7] === 0 && sum[i + 8] === 0 && sum[i + 9] === 0) continue;
          light += luminance(sum[i]!, sum[i + 1]!, sum[i + 2]!) / passes;
          count += 1;
        }
      if (count === 0) continue;
      total += Math.log(Math.max(1e-5, light / count));
      tiles += 1;
    }
  return tiles > 0 ? 0.22 / Math.exp(total / tiles) : 1;
}

/**
 * Glättet das Rauschen, ohne Kanten zu verwischen: Gemittelt wird nur über Nachbarn mit gleicher
 * Flächenrichtung und ähnlicher Helligkeit, gemessen am Rauschen der Stelle. Die Bilder auf den
 * Flächen bleiben scharf, weil nur das auftreffende Licht geglättet wird.
 */
export function denoise(
  sum: Float32Array,
  width: number,
  height: number,
  passes: number,
): Float32Array<ArrayBuffer> {
  const total = width * height;
  let light = new Float32Array(total * 3);
  let noise = new Float32Array(total);
  const base = new Float32Array(total * 3);
  const facing = new Float32Array(total * 3);
  /** Punkte, in denen mehrere Flächen zusammentreffen. Sie gehören zu keiner richtig. */
  const mixed = new Uint8Array(total);
  for (let i = 0; i < total; i += 1) {
    const at = i * CHANNELS;
    for (let c = 0; c < 3; c += 1) {
      base[i * 3 + c] = sum[at + 4 + c]! / passes + 0.02;
      light[i * 3 + c] = sum[at + c]! / passes / base[i * 3 + c]!;
    }
    const size = Math.hypot(sum[at + 7]!, sum[at + 8]!, sum[at + 9]!);
    mixed[i] = size > 1e-3 && size < passes * 0.985 ? 1 : 0;
    if (size > 1e-3) for (let c = 0; c < 3; c += 1) facing[i * 3 + c] = sum[at + 7 + c]! / size;
    const middle = luminance(sum[at]!, sum[at + 1]!, sum[at + 2]!) / passes;
    const scale = luminance(base[i * 3]!, base[i * 3 + 1]!, base[i * 3 + 2]!);
    noise[i] = Math.max(0, sum[at + 3]! / passes - middle * middle) / passes / (scale * scale);
  }
  const kernel = [1 / 16, 1 / 4, 3 / 8, 1 / 4, 1 / 16];
  for (let step = 1; step <= 16; step *= 2) {
    const nextLight = new Float32Array(total * 3);
    const nextNoise = new Float32Array(total);
    const calm = blur(noise, width, height);
    for (let y = 0; y < height; y += 1)
      for (let x = 0; x < width; x += 1) {
        const i = y * width + x;
        const own = luminance(light[i * 3]!, light[i * 3 + 1]!, light[i * 3 + 2]!);
        const allowed = 1 / (5 * Math.sqrt(calm[i]!) + 0.004 * own + 1e-6);
        let [r, g, b, v, weights] = [0, 0, 0, 0, 0];
        for (let dy = -2; dy <= 2; dy += 1) {
          const qy = y + dy * step;
          if (qy < 0 || qy >= height) continue;
          for (let dx = -2; dx <= 2; dx += 1) {
            const qx = x + dx * step;
            if (qx < 0 || qx >= width) continue;
            const q = qy * width + qx;
            const same =
              facing[i * 3]! * facing[q * 3]! +
              facing[i * 3 + 1]! * facing[q * 3 + 1]! +
              facing[i * 3 + 2]! * facing[q * 3 + 2]!;
            const sky =
              facing[i * 3]! === 0 && facing[i * 3 + 1]! === 0 && facing[i * 3 + 2]! === 0;
            const edge = mixed[i] === 1;
            // Auf Kanten zählen nur die direkten Nachbarn, dafür in jeder Richtung.
            if (q !== i && (edge ? step > 1 : !sky && same < 0.9)) continue;
            const other = luminance(light[q * 3]!, light[q * 3 + 1]!, light[q * 3 + 2]!);
            const weight =
              kernel[dy + 2]! *
              kernel[dx + 2]! *
              (sky || edge ? 1 : same ** 64) *
              (edge ? 1 : Math.exp(-Math.abs(own - other) * allowed));
            r += light[q * 3]! * weight;
            g += light[q * 3 + 1]! * weight;
            b += light[q * 3 + 2]! * weight;
            v += noise[q]! * weight * weight;
            weights += weight;
          }
        }
        nextLight[i * 3] = r / weights;
        nextLight[i * 3 + 1] = g / weights;
        nextLight[i * 3 + 2] = b / weights;
        nextNoise[i] = v / (weights * weights);
      }
    [light, noise] = [nextLight, nextNoise];
  }
  for (let i = 0; i < total * 3; i += 1) light[i]! *= base[i]!;
  return light;
}

/** Glättet das gemessene Rauschen, denn aus wenigen Wegen ist es selbst unsicher. */
function blur(values: Float32Array, width: number, height: number): Float32Array {
  const out = new Float32Array(values.length);
  for (let y = 0; y < height; y += 1)
    for (let x = 0; x < width; x += 1) {
      let [sum, count] = [0, 0];
      for (let qy = Math.max(0, y - 1); qy <= Math.min(height - 1, y + 1); qy += 1)
        for (let qx = Math.max(0, x - 1); qx <= Math.min(width - 1, x + 1); qx += 1) {
          sum += values[qy * width + qx]!;
          count += 1;
        }
      out[y * width + x] = sum / count;
    }
  return out;
}

/** Tonwerte nach ACES wie in Three.js, danach sRGB. `stride` ist der Abstand der Bildpunkte. */
export function develop(
  light: Float32Array,
  stride: number,
  scale: number,
  out: Uint8ClampedArray,
): void {
  for (let i = 0, at = 0; at < out.length; i += stride, at += 4) {
    const [r, g, b] = [light[i]! * scale, light[i + 1]! * scale, light[i + 2]! * scale].map(
      (value) => value / 0.6,
    ) as [number, number, number];
    const x = 0.59719 * r + 0.35458 * g + 0.04823 * b;
    const y = 0.076 * r + 0.90834 * g + 0.01566 * b;
    const z = 0.0284 * r + 0.13383 * g + 0.83777 * b;
    const [p, q, s] = [x, y, z].map(
      (v) => (v * (v + 0.0245786) - 0.000090537) / (v * (0.983729 * v + 0.432951) + 0.238081),
    ) as [number, number, number];
    out[at] = encode(1.60475 * p - 0.53108 * q - 0.07367 * s);
    out[at + 1] = encode(-0.10208 * p + 1.10813 * q - 0.00605 * s);
    out[at + 2] = encode(-0.00327 * p - 0.07276 * q + 1.07602 * s);
    out[at + 3] = 255;
  }
}
const encode = (value: number): number => {
  const v = Math.min(1, Math.max(0, value));
  return 255 * (v <= 0.0031308 ? v * 12.92 : 1.055 * v ** (1 / 2.4) - 0.055);
};
