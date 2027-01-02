import type { Point3, Vec2, View as SavedView } from '@interior-studio/core';
import { Box3, PerspectiveCamera, Plane, Raycaster, Vector2, Vector3 } from 'three';

/** Kamera in Millimetern, wie sie im Projekt gespeichert wird. */
export type CameraState = SavedView['camera'];

/** Die einzige Stelle, an der aus Millimetern Meter werden und aus z die Höhe y (Dokument 5.2). */
export const METRE = 0.001;
export const toScene = ([x, y, z]: Readonly<Point3>): Vector3 =>
  new Vector3(x * METRE, z * METRE, -y * METRE);
export const fromScene = ({ x, y, z }: Vector3): Point3 => [x / METRE, -z / METRE, y / METRE];

const DEFAULT_FOV = 45;
const EYE = 1600;
/** Kurz vor der Senkrechten. Genau senkrecht hätte „oben“ keine Richtung mehr. */
const STEEP = Math.PI / 2 - 0.001;

interface Polar {
  turn: number;
  tilt: number;
  distance: number;
}
/** Blickrichtung als Winkel vom Ziel zur Kamera. */
function polar({ position, target }: CameraState): Polar {
  const [x, y, z] = position.map((value, i) => value - target[i]!) as Point3;
  const distance = Math.max(1, Math.hypot(x, y, z));
  return { turn: Math.atan2(y, x), tilt: Math.asin(z / distance), distance };
}
const offset = ({ turn, tilt, distance }: Polar): Point3 => [
  distance * Math.cos(tilt) * Math.cos(turn),
  distance * Math.cos(tilt) * Math.sin(turn),
  distance * Math.sin(tilt),
];
const clampTilt = (tilt: number) => Math.min(STEEP, Math.max(-STEEP, tilt));
const moved = (point: Point3, by: Point3, factor = 1): Point3 =>
  point.map((value, i) => value + by[i]! * factor) as Point3;

/** Dreht die Kamera um ihr Ziel. Winkel im Bogenmaß. */
export function orbit(camera: CameraState, turn: number, tilt: number): CameraState {
  const now = polar(camera);
  const next = { ...now, turn: now.turn + turn, tilt: clampTilt(now.tilt + tilt) };
  return { ...camera, position: moved(camera.target, offset(next)) };
}

/** Schaut sich am selben Ort um. */
export function look(camera: CameraState, turn: number, tilt: number): CameraState {
  const now = polar(camera);
  const next = { ...now, turn: now.turn + turn, tilt: clampTilt(now.tilt + tilt) };
  return { ...camera, target: moved(camera.position, offset(next), -1) };
}

/** Verschiebt Kamera und Ziel in der Bildebene, in Millimetern. */
export function pan(camera: CameraState, right: number, up: number): CameraState {
  const { turn, tilt } = polar(camera);
  const by: Point3 = [
    -Math.sin(turn) * right - Math.sin(tilt) * Math.cos(turn) * up,
    Math.cos(turn) * right - Math.sin(tilt) * Math.sin(turn) * up,
    Math.cos(tilt) * up,
  ];
  return { ...camera, position: moved(camera.position, by), target: moved(camera.target, by) };
}

/** Geht auf gleicher Höhe vor, zurück oder zur Seite. */
export function walk(camera: CameraState, forward: number, right: number): CameraState {
  const { turn } = polar(camera);
  const by: Point3 = [
    -Math.cos(turn) * forward - Math.sin(turn) * right,
    -Math.sin(turn) * forward + Math.cos(turn) * right,
    0,
  ];
  return { ...camera, position: moved(camera.position, by), target: moved(camera.target, by) };
}

/** Faktor unter 1 holt das Ziel näher. */
export function zoom(camera: CameraState, factor: number): CameraState {
  const now = polar(camera);
  const distance = Math.min(1e6, Math.max(100, now.distance * factor));
  return { ...camera, position: moved(camera.target, offset({ ...now, distance })) };
}

export type Direction = 'corner' | 'top' | 'front' | 'back' | 'left' | 'right';
const DIRECTIONS: Record<Direction, [turn: number, tilt: number]> = {
  corner: [-Math.PI / 3, Math.PI / 3.4],
  top: [-Math.PI / 2, STEEP],
  front: [-Math.PI / 2, 0],
  back: [Math.PI / 2, 0],
  left: [Math.PI, 0],
  right: [0, 0],
};

/** Zeigt den ganzen Quader aus dieser Richtung. */
export function frame(
  bounds: { min: Point3; max: Point3 },
  direction: Direction,
  aspect: number,
): CameraState {
  const target = bounds.min.map((value, i) => (value + bounds.max[i]!) / 2) as Point3;
  const [turn, tilt] = DIRECTIONS[direction];
  const half = Math.tan((DEFAULT_FOV * Math.PI) / 360);
  const camera = three({
    position: moved(target, offset({ turn, tilt, distance: 1000 })),
    target,
    fov: DEFAULT_FOV,
  });
  const inverse = camera.matrixWorld.clone().invert();
  let distance = 500;
  // Jede Ecke muss ins Bild passen, in Breite und Höhe.
  for (let i = 0; i < 8; i += 1) {
    const corner = [0, 1, 2].map((axis) =>
      (i >> axis) & 1 ? bounds.max[axis]! : bounds.min[axis]!,
    ) as Point3;
    const seen = toScene(corner).applyMatrix4(inverse).divideScalar(METRE);
    const needed = Math.max(Math.abs(seen.x) / aspect, Math.abs(seen.y)) / half;
    distance = Math.max(distance, 1000 + seen.z + needed * 1.1);
  }
  return { position: moved(target, offset({ turn, tilt, distance })), target, fov: DEFAULT_FOV };
}

/** In Augenhöhe an einer Stelle des Raums, Blick in eine Richtung des Plans. */
export const standAt = ([x, y]: readonly [number, number], turn = Math.PI / 2): CameraState => ({
  position: [x, y, EYE],
  target: [x + Math.cos(turn) * 1000, y + Math.sin(turn) * 1000, EYE],
  fov: 65,
});

/** Überträgt die Kamera auf ihr Gegenstück in Three.js. */
export function applyCamera(camera: PerspectiveCamera, state: CameraState, aspect: number): void {
  const { distance } = polar(state);
  camera.position.copy(toScene(state.position));
  camera.up.set(0, 1, 0);
  camera.lookAt(toScene(state.target));
  camera.fov = state.fov;
  camera.aspect = aspect;
  // Nah und fern wachsen mit, sonst flimmern weit entfernte Flächen.
  camera.near = Math.max(0.02, distance * METRE * 0.005);
  camera.far = Math.max(200, distance * METRE * 20);
  camera.updateProjectionMatrix();
  camera.updateMatrixWorld();
}
function three(state: CameraState, aspect = 1): PerspectiveCamera {
  const camera = new PerspectiveCamera();
  applyCamera(camera, state, aspect);
  return camera;
}

/** Stelle auf der waagerechten Ebene in Höhe `z`, auf die ein Bildpunkt (-1 bis 1) zeigt. */
export function onPlane(
  state: CameraState,
  aspect: number,
  [x, y]: Vec2,
  z: number,
): Vec2 | undefined {
  const ray = new Raycaster();
  ray.setFromCamera(new Vector2(x, y), three(state, aspect));
  const hit = ray.ray.intersectPlane(new Plane(new Vector3(0, 1, 0), -z * METRE), new Vector3());
  const point = hit && fromScene(hit);
  return point ? [point[0], point[1]] : undefined;
}

/** Millimeter, die ein Bildschirmpunkt auf Höhe des Ziels abdeckt. */
export const scaleAtTarget = (camera: CameraState, height: number): number =>
  (2 * polar(camera).distance * Math.tan((camera.fov * Math.PI) / 360)) / Math.max(1, height);

export function boundsOfBox(box: Box3): { min: Point3; max: Point3 } {
  const [a, b] = [fromScene(box.min), fromScene(box.max)];
  return {
    min: a.map((value, i) => Math.min(value, b[i]!)) as Point3,
    max: a.map((value, i) => Math.max(value, b[i]!)) as Point3,
  };
}

/** Wie weit entlang einer Geraden der Punkt liegt, der dem Sehstrahl am nächsten kommt. */
export function alongLine(
  state: CameraState,
  aspect: number,
  [x, y]: Vec2,
  from: Point3,
  direction: Point3,
): number | undefined {
  const ray = new Raycaster();
  ray.setFromCamera(new Vector2(x, y), three(state, aspect));
  const line = toScene(direction).normalize();
  const offset = toScene(from).sub(ray.ray.origin);
  const slope = line.dot(ray.ray.direction);
  // Schaut man fast genau in Richtung der Geraden, ist ihre Länge nicht mehr zu erkennen.
  if (1 - slope * slope < 1e-3) return undefined;
  const along = (slope * offset.dot(ray.ray.direction) - offset.dot(line)) / (1 - slope * slope);
  return along / METRE;
}
