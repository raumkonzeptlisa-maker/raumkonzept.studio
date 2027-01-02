import { buildBvh, cast, type Bvh, type Hit } from './bvh';

type Triple = [number, number, number];

/** Oberfläche mit linearen Farbanteilen. */
export interface TraceMaterial {
  color: Triple;
  roughness: number;
  metalness: number;
  emission: Triple;
  /** Scheibe: Licht geht gerade hindurch und wird ein wenig gespiegelt. */
  glass: boolean;
  /** Nummer der Leuchte, zu der die Fläche gehört. Ihr eigenes Licht geht hindurch. */
  lamp?: number;
  /** Bild und die Abbildung von Bildkoordinaten darauf, spaltenweise wie in Three.js. */
  image?: number;
  transform?: number[];
}
export interface TraceImage {
  width: number;
  height: number;
  /** RGBA in sRGB, oberste Zeile zuerst. */
  data: Uint8ClampedArray;
  /** Ob die oberste Zeile bei v = 1 liegt. */
  flip: boolean;
}
export interface TraceLight {
  position: Triple;
  /** Lichtstärke je Farbanteil. */
  intensity: Triple;
  /** Radius der leuchtenden Kugel, macht Schatten weich. */
  radius: number;
  /** Kosinus des halben Winkels, an dem der Strahler beginnt und aufhört. Fehlt er, strahlt es rundum. */
  cone?: { inner: number; outer: number };
}
/** Fenster oder Durchgang. Durch diese Flächen kommt der Himmel herein. */
export interface Portal {
  corner: Triple;
  a: Triple;
  b: Triple;
}
/** Alles für ein Bild, in Metern mit y nach oben. Lässt sich an Arbeiter verschicken. */
export interface TraceScene {
  width: number;
  height: number;
  camera: { position: Triple; right: Triple; up: Triple; forward: Triple };
  positions: Float32Array;
  normals: Float32Array;
  uvs: Float32Array;
  materialOf: Uint16Array;
  materials: TraceMaterial[];
  images: TraceImage[];
  lights: TraceLight[];
  /** Richtung zur Sonne und ihre Beleuchtungsstärke. */
  sun?: { direction: Triple; irradiance: Triple };
  sky: { zenith: Triple; horizon: Triple; ground: Triple };
  portals: Portal[];
}

/** Zahlen je Bildpunkt: Farbe, Quadrat der Helligkeit, Grundfarbe und Richtung der Fläche. */
export const CHANNELS = 10;

const MAX_BOUNCES = 8;
/** Halber Winkel der Sonnenscheibe. */
const SUN_RADIUS = 0.00465;
/** Einzelne Lichtwege sind höchstens so hell, sonst bleiben grelle Punkte stehen. */
const FIREFLY = 12;
const EPSILON = 1e-4;
/** Zahlen je Fenster in `portals`. */
const PORTAL = 15;

const linear = Float32Array.from({ length: 256 }, (_, i) => {
  const value = i / 255;
  return value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4;
});
export const luminance = (r: number, g: number, b: number) => 0.2126 * r + 0.7152 * g + 0.0722 * b;

/** Leuchtdichte des Himmels in einer Richtung, `up` ist ihr senkrechter Anteil. */
export function skyAt({ zenith, horizon, ground }: TraceScene['sky'], up: number): Triple {
  if (up < 0) return ground;
  const t = Math.exp(-up * 5);
  return [0, 1, 2].map((i) => zenith[i]! + (horizon[i]! - zenith[i]!) * t) as Triple;
}

/**
 * Verfolgt Lichtwege von der Kamera aus. Sonne, Leuchten und Fenster werden an jeder Stelle gezielt
 * befragt. Trifft ein zufälliger Weg den Himmel, zählt er mit dem passenden Gewicht, damit nichts
 * doppelt gerechnet wird.
 */
export class Tracer {
  private readonly bvh: Bvh;
  private readonly hit: Hit = { at: -1, distance: 0, u: 0, v: 0 };
  private readonly shadow: Hit = { at: -1, distance: 0, u: 0, v: 0 };
  /** Je Fenster: Ecke, zwei Kanten, Richtung, Fläche und die Quadrate der Kantenlängen. */
  private readonly portals: Float64Array;
  private state = 1;
  private through = 1;
  private lamp = -1;
  private readonly towards = new Float64Array(3);
  // Zwischenwerte in festen Feldern: Ein Bild braucht Milliarden davon, neue Objekte wären zu langsam.
  private readonly surface = new Float64Array(18);
  /** Anteil des Lichts, der zur Kamera geht, mit Kosinus, und die Dichte der Richtung. */
  private readonly answer = new Float64Array(4);
  private readonly way = new Float64Array(3);
  private readonly sum = new Float64Array(3);
  private readonly turn = new Float64Array(6);
  private readonly aim = new Float64Array(3);

  constructor(private readonly scene: TraceScene) {
    this.bvh = buildBvh(scene.positions);
    this.portals = Float64Array.from(
      scene.portals.flatMap(({ corner, a, b }) => {
        const cross = crossOf(a, b);
        const area = Math.hypot(...cross);
        const squares = [a, b].map((edge) => Math.hypot(...edge) ** 2);
        return [...corner, ...a, ...b, ...cross.map((value) => value / area), area, ...squares];
      }),
    );
  }

  /** Rechnet Zeilen mit einem Lichtweg je Punkt. Gleicher Durchgang ergibt immer dasselbe. */
  rows(from: number, to: number, pass: number): Float32Array<ArrayBuffer> {
    const { width } = this.scene;
    const out = new Float32Array((to - from) * width * CHANNELS);
    for (let y = from; y < to; y += 1)
      for (let x = 0; x < width; x += 1) {
        this.seed(x, y, pass);
        this.pixel(x, y, out, ((y - from) * width + x) * CHANNELS);
      }
    return out;
  }

  private seed(x: number, y: number, pass: number): void {
    let h =
      Math.imul(x + 1, 0x9e3779b1) ^ Math.imul(y + 1, 0x85ebca77) ^ Math.imul(pass + 1, 0xc2b2ae3d);
    h = Math.imul(h ^ (h >>> 15), 0x2c1b3c6d);
    h = Math.imul(h ^ (h >>> 12), 0x297a2d39);
    this.state = (h ^ (h >>> 15)) >>> 0 || 1;
  }
  private random(): number {
    // xorshift32, danach gemischt. Schnell, und der Zustand lässt sich je Punkt setzen.
    let s = this.state;
    s ^= s << 13;
    s ^= s >>> 17;
    s ^= s << 5;
    this.state = s >>> 0;
    return (Math.imul(s, 0x9e3779bb) >>> 0) / 4_294_967_296;
  }

  private pixel(x: number, y: number, out: Float32Array, at: number): void {
    const { width, height, camera, materials, materialOf, sky } = this.scene;
    const px = ((x + this.random()) / width) * 2 - 1;
    const py = 1 - ((y + this.random()) / height) * 2;
    let ox = camera.position[0];
    let oy = camera.position[1];
    let oz = camera.position[2];
    let dx = camera.forward[0] + px * camera.right[0] + py * camera.up[0];
    let dy = camera.forward[1] + px * camera.right[1] + py * camera.up[1];
    let dz = camera.forward[2] + px * camera.right[2] + py * camera.up[2];
    const size = 1 / lengthOf(dx, dy, dz);
    dx *= size;
    dy *= size;
    dz *= size;
    let tr = 1;
    let tg = 1;
    let tb = 1;
    const { way, sum } = this;
    sum.fill(0);
    /** Wahrscheinlichkeitsdichte der letzten Richtung. Ohne Streuung davor zählt der Himmel voll. */
    let density = 0;
    let fromX = ox;
    let fromY = oy;
    let fromZ = oz;
    let bounce = 0;
    let marked = false;
    const { hit } = this;

    for (let steps = 0; steps < 64; steps += 1) {
      if (!cast(this.bvh, ox, oy, oz, dx, dy, dz, Infinity, hit)) {
        const [sr, sg, sb] = skyAt(sky, dy);
        const other = density > 0 ? this.portalDensity(fromX, fromY, fromZ, dx, dy, dz) : 0;
        const weight = other > 0 ? (density * density) / (density * density + other * other) : 1;
        const limit =
          bounce > 1 ? clampOf(tr * sr * weight, tg * sg * weight, tb * sb * weight) : 1;
        sum[0]! += tr * sr * weight * limit;
        sum[1]! += tg * sg * weight * limit;
        sum[2]! += tb * sb * weight * limit;
        if (!marked) out.set([1, 1, 1, 0, 0, 0], at + 4);
        break;
      }
      const t = this.bvh.order[hit.at]!;
      const material = materials[materialOf[t]!]!;
      const k = hit.at * 9;
      const { triangles } = this.bvh;
      // Richtung der Fläche selbst, zur ankommenden Seite gedreht.
      let gx = triangles[k + 4]! * triangles[k + 8]! - triangles[k + 5]! * triangles[k + 7]!;
      let gy = triangles[k + 5]! * triangles[k + 6]! - triangles[k + 3]! * triangles[k + 8]!;
      let gz = triangles[k + 3]! * triangles[k + 7]! - triangles[k + 4]! * triangles[k + 6]!;
      const length = 1 / lengthOf(gx, gy, gz);
      const side = gx * dx + gy * dy + gz * dz > 0 ? -length : length;
      gx *= side;
      gy *= side;
      gz *= side;
      const { distance, u, v } = hit;
      const hx = ox + dx * distance;
      const hy = oy + dy * distance;
      const hz = oz + dz * distance;

      if (material.glass) {
        const facing = Math.abs(gx * dx + gy * dy + gz * dz);
        const mirrored = 0.04 + 0.96 * (1 - facing) ** 5;
        if (this.random() < mirrored) {
          const twice = 2 * (gx * dx + gy * dy + gz * dz);
          dx -= twice * gx;
          dy -= twice * gy;
          dz -= twice * gz;
          density = 0;
          ox = hx + gx * EPSILON;
          oy = hy + gy * EPSILON;
          oz = hz + gz * EPSILON;
        } else {
          tr *= material.color[0];
          tg *= material.color[1];
          tb *= material.color[2];
          ox = hx - gx * EPSILON;
          oy = hy - gy * EPSILON;
          oz = hz - gz * EPSILON;
        }
        continue;
      }

      const { normals } = this.scene;
      const n = t * 9;
      const w = 1 - u - v;
      let nx = normals[n]! * w + normals[n + 3]! * u + normals[n + 6]! * v;
      let ny = normals[n + 1]! * w + normals[n + 4]! * u + normals[n + 7]! * v;
      let nz = normals[n + 2]! * w + normals[n + 5]! * u + normals[n + 8]! * v;
      const stretch = lengthOf(nx, ny, nz);
      if (stretch < 1e-6) {
        nx = gx;
        ny = gy;
        nz = gz;
      } else {
        const turn = nx * gx + ny * gy + nz * gz < 0 ? -1 / stretch : 1 / stretch;
        nx *= turn;
        ny *= turn;
        nz *= turn;
        if (nx * dx + ny * dy + nz * dz > -1e-3) {
          nx = gx;
          ny = gy;
          nz = gz;
        }
      }
      let cr = material.color[0];
      let cg = material.color[1];
      let cb = material.color[2];
      if (material.image !== undefined) {
        const texel = this.sample(material, t, u, v);
        cr *= linear[texel[0]!]!;
        cg *= linear[texel[1]!]!;
        cb *= linear[texel[2]!]!;
      }
      sum[0]! += tr * material.emission[0];
      sum[1]! += tg * material.emission[1];
      sum[2]! += tb * material.emission[2];
      if (!marked) {
        marked = true;
        out.set([cr, cg, cb, nx, ny, nz], at + 4);
      }

      const { metalness } = material;
      const alpha = Math.max(0.0025, material.roughness * material.roughness);
      const f0r = 0.04 + (cr - 0.04) * metalness;
      const f0g = 0.04 + (cg - 0.04) * metalness;
      const f0b = 0.04 + (cb - 0.04) * metalness;
      const dr = cr * (1 - metalness);
      const dg = cg * (1 - metalness);
      const db = cb * (1 - metalness);
      const vx = -dx;
      const vy = -dy;
      const vz = -dz;
      const nv = Math.max(1e-4, nx * vx + ny * vy + nz * vz);
      const edge = (1 - nv) ** 5;
      const shine = luminance(f0r, f0g, f0b) * (1 - edge) + edge;
      const chance = Math.min(0.95, Math.max(0.1, shine / (shine + luminance(dr, dg, db) + 1e-6)));

      const { surface, answer } = this;
      surface[0] = nx;
      surface[1] = ny;
      surface[2] = nz;
      surface[3] = gx;
      surface[4] = gy;
      surface[5] = gz;
      surface[6] = vx;
      surface[7] = vy;
      surface[8] = vz;
      surface[9] = nv;
      surface[10] = alpha;
      surface[11] = chance;
      surface[12] = f0r;
      surface[13] = f0g;
      surface[14] = f0b;
      surface[15] = dr;
      surface[16] = dg;
      surface[17] = db;
      const sx = hx + gx * EPSILON;
      const sy = hy + gy * EPSILON;
      const sz = hz + gz * EPSILON;
      way[0] = tr;
      way[1] = tg;
      way[2] = tb;

      const { sun, lights, portals } = this.scene;
      // An der ersten Stelle alle Quellen, danach eine zufällige, die dann entsprechend mehr zählt.
      const kinds = (sun ? 1 : 0) + (lights.length > 0 ? 1 : 0) + (portals.length > 0 ? 1 : 0);
      const share = bounce === 0 ? 1 : kinds;
      const pick = bounce === 0 ? -1 : Math.floor(this.random() * kinds);
      const lampTurn = sun ? 1 : 0;
      const portalTurn = lampTurn + (lights.length > 0 ? 1 : 0);
      if (sun && pick <= 0) {
        this.around(sun.direction, SUN_RADIUS);
        const lx = this.aim[0]!;
        const ly = this.aim[1]!;
        const lz = this.aim[2]!;
        this.evaluate(lx, ly, lz);
        if (answer[3]! > 0) {
          const open = this.visible(sx, sy, sz, lx, ly, lz, Infinity) * share;
          if (open > 0)
            this.gather(
              bounce,
              sun.irradiance[0] * open,
              sun.irradiance[1] * open,
              sun.irradiance[2] * open,
            );
        }
      }
      if (lights.length > 0 && (pick < 0 || pick === lampTurn)) {
        const number = Math.min(lights.length - 1, Math.floor(this.random() * lights.length));
        const light = lights[number]!;
        this.onSphere();
        let lx = light.position[0] + this.aim[0]! * light.radius - sx;
        let ly = light.position[1] + this.aim[1]! * light.radius - sy;
        let lz = light.position[2] + this.aim[2]! * light.radius - sz;
        const away = lengthOf(lx, ly, lz);
        lx /= away;
        ly /= away;
        lz /= away;
        let strength = (share * lights.length) / Math.max(1e-4, away * away);
        if (light.cone) {
          const { inner, outer } = light.cone;
          const part = Math.min(1, Math.max(0, (ly - outer) / Math.max(1e-4, inner - outer)));
          strength *= part * part * (3 - 2 * part);
        }
        if (strength > 0) {
          this.evaluate(lx, ly, lz);
          if (answer[3]! > 0) {
            strength *= this.visible(sx, sy, sz, lx, ly, lz, away, number);
            if (strength > 0)
              this.gather(
                bounce,
                light.intensity[0] * strength,
                light.intensity[1] * strength,
                light.intensity[2] * strength,
              );
          }
        }
      }
      if (portals.length > 0 && (pick < 0 || pick === portalTurn)) {
        const index = Math.min(portals.length - 1, Math.floor(this.random() * portals.length));
        const { corner, a, b: c } = portals[index]!;
        const s1 = this.random();
        const s2 = this.random();
        let lx = corner[0] + a[0] * s1 + c[0] * s2 - sx;
        let ly = corner[1] + a[1] * s1 + c[1] * s2 - sy;
        let lz = corner[2] + a[2] * s1 + c[2] * s2 - sz;
        const away = lengthOf(lx, ly, lz);
        if (away > 1e-4) {
          lx /= away;
          ly /= away;
          lz /= away;
          this.evaluate(lx, ly, lz);
          const own = answer[3]! > 0 ? this.portalDensity(sx, sy, sz, lx, ly, lz) : 0;
          if (own > 0) {
            const open = this.visible(sx, sy, sz, lx, ly, lz, Infinity) * share;
            if (open > 0) {
              const [skyR, skyG, skyB] = skyAt(sky, ly);
              const weight = ((own * own) / (own * own + answer[3]! * answer[3]!) / own) * open;
              this.gather(bounce, skyR * weight, skyG * weight, skyB * weight);
            }
          }
        }
      }

      // Weiter in eine zufällige Richtung, öfter dorthin, woher viel Licht zur Kamera geht.
      let lx: number;
      let ly: number;
      let lz: number;
      const { turn } = this;
      basis(nx, ny, nz, turn);
      const tx = turn[0]!;
      const ty = turn[1]!;
      const tz = turn[2]!;
      const bx = turn[3]!;
      const by = turn[4]!;
      const bz = turn[5]!;

      if (this.random() < chance) {
        const e1 = this.random();
        const e2 = this.random();
        // Ausrichtung einer sichtbaren Mikrofläche nach Heitz (2018).
        let wx = (vx * tx + vy * ty + vz * tz) * alpha;
        let wy = (vx * bx + vy * by + vz * bz) * alpha;
        let wz = nv;
        const s = 1 / lengthOf(wx, wy, wz);
        wx *= s;
        wy *= s;
        wz *= s;
        const flat = wx * wx + wy * wy;
        const ax = flat > 1e-12 ? -wy / Math.sqrt(flat) : 1;
        const ay = flat > 1e-12 ? wx / Math.sqrt(flat) : 0;
        const cx = -wz * ay;
        const cy = wz * ax;
        const cz = wx * ay - wy * ax;
        const radius = Math.sqrt(e1);
        const phi = 2 * Math.PI * e2;
        const p1 = radius * Math.cos(phi);
        const blend = 0.5 * (1 + wz);
        const p2 =
          (1 - blend) * Math.sqrt(Math.max(0, 1 - p1 * p1)) + blend * radius * Math.sin(phi);
        const p3 = Math.sqrt(Math.max(0, 1 - p1 * p1 - p2 * p2));
        let mx = (p1 * ax + p2 * cx + p3 * wx) * alpha;
        let my = (p1 * ay + p2 * cy + p3 * wy) * alpha;
        let mz = Math.max(1e-6, p2 * cz + p3 * wz);
        const m = 1 / lengthOf(mx, my, mz);
        mx *= m;
        my *= m;
        mz *= m;
        const qx = tx * mx + bx * my + nx * mz;
        const qy = ty * mx + by * my + ny * mz;
        const qz = tz * mx + bz * my + nz * mz;
        const twice = 2 * (vx * qx + vy * qy + vz * qz);
        lx = qx * twice - vx;
        ly = qy * twice - vy;
        lz = qz * twice - vz;
      } else {
        const e1 = this.random();
        const e2 = this.random();
        const radius = Math.sqrt(e1);
        const phi = 2 * Math.PI * e2;
        const p = radius * Math.cos(phi);
        const q = radius * Math.sin(phi);
        const up = Math.sqrt(1 - e1);
        lx = tx * p + bx * q + nx * up;
        ly = ty * p + by * q + ny * up;
        lz = tz * p + bz * q + nz * up;
      }
      this.evaluate(lx, ly, lz);
      if (answer[3]! <= 0) break;
      tr *= answer[0]! / answer[3]!;
      tg *= answer[1]! / answer[3]!;
      tb *= answer[2]! / answer[3]!;
      density = answer[3]!;
      dx = lx;
      dy = ly;
      dz = lz;
      ox = sx;
      oy = sy;
      oz = sz;
      fromX = sx;
      fromY = sy;
      fromZ = sz;
      bounce += 1;
      if (bounce > MAX_BOUNCES) break;
      if (bounce > 1) {
        // Schwache Wege enden zufällig, die übrigen zählen dafür mehr. Im Mittel bleibt es gleich.
        const stay = Math.min(0.95, Math.max(tr, tg, tb));
        if (this.random() >= stay) break;
        tr /= stay;
        tg /= stay;
        tb /= stay;
      }
    }
    const light = luminance(sum[0]!, sum[1]!, sum[2]!);
    out[at] = sum[0]!;
    out[at + 1] = sum[1]!;
    out[at + 2] = sum[2]!;
    out[at + 3] = light * light;
  }

  private gather(bounce: number, r: number, g: number, b: number): void {
    const { way, answer, sum } = this;
    const x = way[0]! * answer[0]! * r;
    const y = way[1]! * answer[1]! * g;
    const z = way[2]! * answer[2]! * b;
    const limit = bounce > 0 ? clampOf(x, y, z) : 1;
    sum[0]! += x * limit;
    sum[1]! += y * limit;
    sum[2]! += z * limit;
  }

  /** Füllt `answer` für das Licht aus einer Richtung auf die Fläche in `surface`. */
  private evaluate(lx: number, ly: number, lz: number): void {
    const { surface: s, answer } = this;
    const nl = s[0]! * lx + s[1]! * ly + s[2]! * lz;
    if (nl <= 0 || s[3]! * lx + s[4]! * ly + s[5]! * lz <= 0) {
      answer.fill(0);
      return;
    }
    const nv = s[9]!;
    const alpha = s[10]!;
    const chance = s[11]!;
    let mx = lx + s[6]!;
    let my = ly + s[7]!;
    let mz = lz + s[8]!;
    const half = 1 / Math.sqrt(mx * mx + my * my + mz * mz);
    mx *= half;
    my *= half;
    mz *= half;
    const nh = Math.max(0, s[0]! * mx + s[1]! * my + s[2]! * mz);
    const vh = Math.max(0, s[6]! * mx + s[7]! * my + s[8]! * mz);
    const a2 = alpha * alpha;
    const q = nh * nh * (a2 - 1) + 1;
    const spread = a2 / (Math.PI * q * q);
    const maskV = nv + Math.sqrt(a2 + (1 - a2) * nv * nv);
    const maskL = nl + Math.sqrt(a2 + (1 - a2) * nl * nl);
    const gloss = (spread / (maskV * maskL)) * nl;
    const f = (1 - vh) ** 5;
    const matte = nl / Math.PI;
    for (let c = 0; c < 3; c += 1) {
      const fresnel = s[12 + c]! + (1 - s[12 + c]!) * f;
      answer[c] = s[15 + c]! * (1 - fresnel) * matte + fresnel * gloss;
    }
    // Sichtbare Mikroflächen nach Heitz: Maske(V) · D · VH / NV, geteilt durch 4 · VH.
    answer[3] = chance * (spread / (2 * maskV)) + (1 - chance) * matte;
  }

  /** Wie viel Licht auf dieser Strecke ankommt: 0 hinter einem Körper, hinter Glas etwas weniger. */
  private visible(
    ox: number,
    oy: number,
    oz: number,
    dx: number,
    dy: number,
    dz: number,
    limit: number,
    lamp = -1,
  ): number {
    this.through = 1;
    this.lamp = lamp;
    this.towards[0] = dx;
    this.towards[1] = dy;
    this.towards[2] = dz;
    const blocked = cast(
      this.bvh,
      ox,
      oy,
      oz,
      dx,
      dy,
      dz,
      limit - EPSILON,
      this.shadow,
      this.passes,
    );
    return blocked ? 0 : this.through;
  }
  private readonly passes = (at: number): boolean => {
    const material = this.scene.materials[this.scene.materialOf[this.bvh.order[at]!]!]!;
    if (material.lamp === this.lamp) return false;
    if (!material.glass) return true;
    const { triangles } = this.bvh;
    const k = at * 9;
    const x = triangles[k + 4]! * triangles[k + 8]! - triangles[k + 5]! * triangles[k + 7]!;
    const y = triangles[k + 5]! * triangles[k + 6]! - triangles[k + 3]! * triangles[k + 8]!;
    const z = triangles[k + 3]! * triangles[k + 7]! - triangles[k + 4]! * triangles[k + 6]!;
    const { towards } = this;
    const facing =
      Math.abs(x * towards[0]! + y * towards[1]! + z * towards[2]!) / lengthOf(x, y, z);
    this.through *= 0.96 * (1 - (1 - facing) ** 5) * material.color[1];
    return false;
  };

  /** Dichte, mit der die gezielte Frage nach einem Fenster diese Richtung gewählt hätte. */
  private portalDensity(
    ox: number,
    oy: number,
    oz: number,
    dx: number,
    dy: number,
    dz: number,
  ): number {
    const p = this.portals;
    let sum = 0;
    for (let i = 0; i < p.length; i += PORTAL) {
      const facing = p[i + 9]! * dx + p[i + 10]! * dy + p[i + 11]! * dz;
      const side = Math.abs(facing);
      if (side < 1e-6) continue;
      const x = p[i]! - ox;
      const y = p[i + 1]! - oy;
      const z = p[i + 2]! - oz;
      const t = (x * p[i + 9]! + y * p[i + 10]! + z * p[i + 11]!) / facing;
      if (t <= 1e-4) continue;
      const px = dx * t - x;
      const py = dy * t - y;
      const pz = dz * t - z;
      const u = px * p[i + 3]! + py * p[i + 4]! + pz * p[i + 5]!;
      const v = px * p[i + 6]! + py * p[i + 7]! + pz * p[i + 8]!;
      if (u < 0 || u > p[i + 13]! || v < 0 || v > p[i + 14]!) continue;
      sum += (t * t) / (side * p[i + 12]!);
    }
    return sum / Math.max(1, this.scene.portals.length);
  }

  private sample(material: TraceMaterial, t: number, u: number, v: number): Uint8ClampedArray {
    const { uvs, images } = this.scene;
    const { width, height, data, flip } = images[material.image!]!;
    const at = t * 6;
    const w = 1 - u - v;
    let x = uvs[at]! * w + uvs[at + 2]! * u + uvs[at + 4]! * v;
    let y = uvs[at + 1]! * w + uvs[at + 3]! * u + uvs[at + 5]! * v;
    const m = material.transform;
    if (m) [x, y] = [m[0]! * x + m[3]! * y + m[6]!, m[1]! * x + m[4]! * y + m[7]!];
    x -= Math.floor(x);
    y -= Math.floor(y);
    const column = Math.min(width - 1, Math.floor(x * width));
    const row = Math.min(height - 1, Math.floor((flip ? 1 - y : y) * height));
    const texel = (row * width + column) * 4;
    return data.subarray(texel, texel + 3);
  }

  /** Ein zufälliger Punkt auf der Einheitskugel, in `aim`. */
  private onSphere(): void {
    const z = 1 - 2 * this.random();
    const phi = 2 * Math.PI * this.random();
    const flat = Math.sqrt(Math.max(0, 1 - z * z));
    this.aim[0] = flat * Math.cos(phi);
    this.aim[1] = flat * Math.sin(phi);
    this.aim[2] = z;
  }
  /** Eine zufällige Richtung im schmalen Kegel um eine andere, in `aim`. */
  private around([x, y, z]: Triple, radius: number): void {
    const { turn, aim } = this;
    basis(x, y, z, turn);
    const away = Math.sqrt(this.random()) * radius;
    const phi = 2 * Math.PI * this.random();
    const p = away * Math.cos(phi);
    const q = away * Math.sin(phi);
    const size = 1 / Math.sqrt(1 + away * away);
    aim[0] = (x + turn[0]! * p + turn[3]! * q) * size;
    aim[1] = (y + turn[1]! * p + turn[4]! * q) * size;
    aim[2] = (z + turn[2]! * p + turn[5]! * q) * size;
  }
}

const lengthOf = (x: number, y: number, z: number) => Math.sqrt(x * x + y * y + z * z);

const clampOf = (r: number, g: number, b: number): number => {
  const brightest = Math.max(r, g, b);
  return brightest > FIREFLY ? FIREFLY / brightest : 1;
};

const crossOf = (a: Triple, b: Triple): Triple => [
  a[1] * b[2] - a[2] * b[1],
  a[2] * b[0] - a[0] * b[2],
  a[0] * b[1] - a[1] * b[0],
];

/** Zwei Richtungen quer zu einer dritten, nach Duff und anderen (2017). */
function basis(x: number, y: number, z: number, out: Float64Array): void {
  const sign = z >= 0 ? 1 : -1;
  const a = -1 / (sign + z);
  const b = x * y * a;
  out[0] = 1 + sign * x * x * a;
  out[1] = sign * b;
  out[2] = -sign * x;
  out[3] = b;
  out[4] = sign + y * y * a;
  out[5] = -y;
}
