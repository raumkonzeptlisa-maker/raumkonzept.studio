import {
  colorOfKelvin,
  daylight,
  sunDirection,
  sunPosition,
  type LevelPlan,
  type Light,
  type Lighting,
  type PlanLayer,
} from '@interior-studio/core';
import {
  Box3,
  Color,
  DirectionalLight,
  Group,
  HemisphereLight,
  Mesh,
  MeshBasicMaterial,
  PointLight,
  SphereGeometry,
  SpotLight,
  Raycaster,
  Vector2,
  Vector3,
  type Camera,
} from 'three';
import { fromScene, METRE, toScene } from './camera';
import type { Hit } from './scene-model';

/** So viele Leuchten rechnet die Arbeitsansicht gleichzeitig. Das gerechnete Bild kennt alle. */
export const MAX_LIVE_LIGHTS = 12;

/** Was gerade leuchtet. Das Licht eines Möbels gehört zur Ebene der Möbel. */
export const shownLamps = (
  { lights, lamps }: LevelPlan,
  hidden: ReadonlySet<PlanLayer> = new Set(),
): Light[] => lamps.filter((lamp) => !hidden.has(lights.includes(lamp) ? 'lights' : 'furniture'));

export interface RigOptions {
  hidden?: ReadonlySet<PlanLayer>;
  selected?: ReadonlySet<string>;
  highlight?: string;
}

/** Farbe der Leuchte, so bemessen, dass ihr Lichtstrom zur Farbe passt. */
export function lampColor(kelvin: number): Color {
  const color = new Color().setRGB(...colorOfKelvin(kelvin));
  return color.multiplyScalar(1 / (0.2126 * color.r + 0.7152 * color.g + 0.0722 * color.b));
}

/** Lichtstärke in Candela: rundum oder gebündelt in den Kegel des Strahlers. */
export function candela({ kind, lumens, beam }: Pick<Light, 'kind' | 'lumens' | 'beam'>): number {
  const space =
    kind === 'lamp' ? 4 * Math.PI : 2 * Math.PI * (1 - Math.cos((beam * Math.PI) / 360));
  return lumens / space;
}

/** Was an Tageslicht ankommt und wie hell die Kamera es wiedergibt. */
export function dayOf(lighting: Lighting, lamps: boolean) {
  const position = sunPosition(new Date(lighting.at), lighting.latitude, lighting.longitude);
  const { sun, sky } = daylight(position);
  const direction = sunDirection(position, lighting.north);
  // Worauf sich die Kamera einstellt. Nachts zählen nur die Leuchten, üblich sind 150 Lux im Raum.
  const expected = Math.max(sky + 0.25 * sun * Math.max(0, direction[2]), lamps ? 150 : 1);
  return {
    position,
    sun,
    sky,
    direction,
    /** Macht aus Lux die Helligkeit auf dem Bildschirm. Eine weiße Fläche wird dabei weiß. */
    scale: (Math.PI / expected) * 2 ** lighting.exposure,
    sunColor: new Color().setRGB(
      ...colorOfKelvin(2200 + 3600 * Math.min(1, Math.max(0, position.altitude) / 30)),
    ),
    skyColor: new Color('#cfe0ff'),
  };
}

/** Sonne, Himmel und Leuchten eines Geschosses. */
export class LightRig {
  readonly root = new Group();
  /** Farbe hinter den Fenstern. Im Arbeitslicht bleibt der Hintergrund der App. */
  background: Color | undefined;
  private readonly hemisphere = new HemisphereLight();
  private readonly sun = new DirectionalLight();
  private readonly lamps = new Group();
  private readonly markers = new Map<string, Mesh<SphereGeometry, MeshBasicMaterial>>();
  private key = '';

  constructor() {
    this.sun.shadow.mapSize.set(2048, 2048);
    this.sun.shadow.bias = -0.0005;
    this.sun.shadow.normalBias = 0.03;
    this.sun.castShadow = true;
    this.root.add(this.hemisphere, this.sun, this.sun.target, this.lamps);
  }

  update(
    plan: LevelPlan,
    lighting: Lighting | undefined,
    { hidden, selected, highlight = '#3b82f6' }: RigOptions = {},
  ): void {
    const real = lighting?.mode === 'real' ? lighting : undefined;
    const lights = shownLamps(plan, hidden);
    const single = new Set(plan.lights.map(({ id }) => id));
    const day = real && dayOf(real, lights.length > 0);
    const { center, reach } = extent(plan);
    if (day) {
      this.hemisphere.color.copy(day.skyColor);
      this.hemisphere.groundColor.set('#6f675c');
      this.hemisphere.intensity = day.sky * day.scale;
      this.sun.color.copy(day.sunColor);
      this.sun.intensity = day.sun * day.scale;
      this.sun.position.copy(toScene(day.direction).multiplyScalar((reach * 2) / METRE));
      this.background = day.skyColor.clone().multiplyScalar(Math.min(1, day.sky * day.scale * 0.4));
    } else {
      this.hemisphere.color.set('#ffffff');
      this.hemisphere.groundColor.set('#b9ada0');
      this.hemisphere.intensity = 1.6;
      this.sun.color.set('#ffffff');
      this.sun.intensity = 2.2;
      this.sun.position.set(reach * 0.5, reach * 1.6, reach * 0.9);
      this.background = undefined;
    }
    this.sun.visible = this.sun.intensity > 0;
    this.sun.position.add(center);
    this.sun.target.position.copy(center);
    const { camera } = this.sun.shadow;
    if (camera.right !== reach) {
      camera.left = camera.bottom = -reach;
      camera.right = camera.top = reach;
      camera.near = 0.1;
      camera.far = reach * 5;
      camera.updateProjectionMatrix();
    }

    const scale = day?.scale ?? 0;
    const key = JSON.stringify([lights, scale, [...single]]);
    if (key !== this.key) {
      this.key = key;
      this.clearLamps();
      lights.forEach((light, index) => {
        // Eine Leuchte mit Körper ist selbst zu sehen und lässt sich daran anfassen.
        if (single.has(light.id)) {
          const color = new Color().setRGB(...colorOfKelvin(light.kelvin));
          const marker = new Mesh(
            new SphereGeometry(0.05, 16, 12),
            new MeshBasicMaterial({ color }),
          );
          marker.position.copy(toScene(light.position));
          marker.name = 'marker';
          marker.userData = { id: light.id };
          this.markers.set(light.id, marker);
          this.lamps.add(marker);
        }
        // Im gleichmäßigen Arbeitslicht zeigen die Kugeln nur, wo Leuchten sitzen.
        if (!day || index >= MAX_LIVE_LIGHTS) return;
        this.lamps.add(...lampOf(light, scale));
      });
    }
    for (const light of lights) {
      const marker = this.markers.get(light.id);
      if (!marker) continue;
      if (selected?.has(light.id)) marker.material.color.set(highlight);
      else marker.material.color.setRGB(...colorOfKelvin(light.kelvin));
      marker.scale.setScalar(selected?.has(light.id) ? 1.6 : 1);
    }
  }

  /** Die Leuchte unter einer Stelle des Bildes. Knapp daneben zählt auch, die Kugeln sind klein. */
  pick(camera: Camera, [x, y]: readonly [number, number]): Hit | undefined {
    this.root.updateMatrixWorld();
    const ray = new Raycaster();
    ray.setFromCamera(new Vector2(x, y), camera);
    let best: { id: string; at: Vector3; distance: number } | undefined;
    for (const [id, { position }] of this.markers) {
      const distance = position.distanceTo(ray.ray.origin);
      const reach = Math.max(0.06, distance * 0.012);
      if (ray.ray.distanceToPoint(position) > reach || distance >= (best?.distance ?? Infinity))
        continue;
      best = { id, at: position, distance };
    }
    return best && { layer: 'lights', id: best.id, point: fromScene(best.at) };
  }

  dispose(): void {
    this.clearLamps();
    this.sun.dispose();
    this.hemisphere.dispose();
  }

  private clearLamps(): void {
    for (const marker of this.markers.values()) {
      marker.geometry.dispose();
      marker.material.dispose();
    }
    this.markers.clear();
    for (const child of this.lamps.children)
      if (child instanceof PointLight || child instanceof SpotLight) child.dispose();
    this.lamps.clear();
  }
}

/** Die Lichtquelle einer Leuchte, beim Strahler samt Ziel senkrecht darunter. */
function lampOf(light: Light, scale: number): (PointLight | SpotLight | Group)[] {
  const color = lampColor(light.kelvin);
  const at = toScene(light.position);
  if (light.kind === 'lamp') {
    const lamp = new PointLight(color, candela(light) * scale);
    lamp.position.copy(at);
    return [lamp];
  }
  const half = (light.beam * Math.PI) / 360;
  const spot = new SpotLight(color, candela(light) * scale, 0, half, 0.35);
  spot.position.copy(at);
  const target = new Group();
  target.position.copy(at).y -= 1;
  spot.target = target as unknown as SpotLight['target'];
  return [spot, target];
}

function extent(plan: LevelPlan): { center: Vector3; reach: number } {
  const box = new Box3();
  for (const { wall } of plan.walls.values())
    for (const [x, y] of [wall.start, wall.end]) box.expandByPoint(toScene([x, y, 0]));
  for (const { footprint } of plan.bodies)
    for (const [x, y] of footprint) box.expandByPoint(toScene([x, y, 0]));
  if (box.isEmpty()) return { center: new Vector3(), reach: 8 };
  const size = box.getSize(new Vector3());
  // In ganzen Metern, damit eine kleine Bewegung nicht den Schatten flackern lässt.
  return {
    center: box.getCenter(new Vector3()),
    reach: Math.max(8, Math.ceil(Math.hypot(size.x, size.z) * 0.6 + plan.level.height * METRE)),
  };
}
