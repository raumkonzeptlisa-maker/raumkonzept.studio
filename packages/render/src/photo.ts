import {
  vec,
  type LevelPlan,
  type Lighting,
  type Material as ProjectMaterial,
  type PlanLayer,
  type Point3,
  type SectionCut,
  type Vec2,
} from '@interior-studio/core';
import {
  Color,
  Matrix3,
  Mesh,
  MeshStandardMaterial,
  PerspectiveCamera,
  Vector3,
  type Object3D,
  type Texture,
} from 'three';
import { applyCamera, toScene, type CameraState } from './camera';
import { candela, dayOf, lampColor, shownLamps } from './light-rig';
import { SceneModel } from './scene-model';
import {
  skyAt,
  type Portal,
  type TraceImage,
  type TraceMaterial,
  type TraceScene,
} from './trace/tracer';

export interface PhotoOptions {
  width: number;
  height: number;
  camera: CameraState;
  lighting: Lighting | undefined;
  hidden: ReadonlySet<PlanLayer>;
  cut?: SectionCut | undefined;
  materials: Readonly<Record<string, ProjectMaterial>>;
  models?: ReadonlyMap<string, Object3D> | undefined;
  images?: ReadonlyMap<string, Texture> | undefined;
}

/** Steht die Kamera in einem Raum unter der Decke? Dann gehört die Decke ins Bild. */
export function isInside(plan: LevelPlan, { position }: CameraState): boolean {
  const [x, y, z] = position;
  return (
    z > 0 &&
    z < plan.level.height &&
    plan.regions.some(({ polygon }) => vec.contains(polygon, [x, y]))
  );
}

type Triple = [number, number, number];
const triple = ({ x, y, z }: Vector3): Triple => [x, y, z];
const tint = (color: Color, strength = 1): Triple => [
  color.r * strength,
  color.g * strength,
  color.b * strength,
];
const WHITE = new Color('#ffffff');

/** Himmel, der auf eine freie waagerechte Fläche genau diese Beleuchtungsstärke bringt. */
function skyOf(irradiance: number, zenith: Color): TraceScene['sky'] {
  const shape = { zenith: tint(zenith), horizon: tint(WHITE), ground: [0, 0, 0] as Triple };
  let sum = 0;
  const steps = 200;
  for (let i = 0; i < steps; i += 1) {
    const up = (i + 0.5) / steps;
    const [r, g, b] = skyAt(shape, up);
    sum += ((0.2126 * r + 0.7152 * g + 0.0722 * b) * up * 2 * Math.PI) / steps;
  }
  const strength = irradiance / sum;
  return {
    zenith: tint(zenith, strength),
    horizon: tint(WHITE, strength),
    // Der Boden draußen wirft etwa ein Fünftel zurück.
    ground: tint(new Color('#d8d0c4'), (irradiance / Math.PI) * 0.25),
  };
}

/** Fenster und offene Durchgänge. Nur mit Decke lohnt es sich, gezielt nach ihnen zu suchen. */
function portalsOf(plan: LevelPlan): Portal[] {
  return plan.openings.flatMap(({ wallId, kind, offset, width, height, sill }): Portal[] => {
    const wall = plan.walls.get(wallId)?.wall;
    if (!wall || kind === 'door') return [];
    const direction = vec.unit(vec.minus(wall.end, wall.start));
    const at = (along: number): Vec2 => vec.plus(wall.start, vec.times(direction, along));
    const top = Math.min(wall.height ?? plan.level.height, sill + height);
    if (top - sill < 1) return [];
    const corner = toScene([...at(offset), sill]);
    const a = toScene([...at(offset + width), sill]).sub(corner);
    const b = toScene([...at(offset), top]).sub(corner);
    return [{ corner: triple(corner), a: triple(a), b: triple(b) }];
  });
}

/** Bildpunkte einer Textur. Im Browser liegt dahinter eine Zeichenfläche oder ein Bild. */
export type ReadPixels = (texture: Texture) => TraceImage | undefined;

/** Übersetzt Geschoss, Licht und Blick in reine Zahlen für die Lichtwege. */
export function traceScene(
  plan: LevelPlan,
  options: PhotoOptions,
  readPixels: ReadPixels,
): TraceScene {
  const inside = isInside(plan, options.camera);
  const model = new SceneModel();
  model.update(plan, {
    hidden: options.hidden,
    cut: options.cut,
    materials: options.materials,
    ...(options.models && { models: options.models }),
    ...(options.images && { images: options.images }),
    ceiling: inside && !options.cut,
    lit: options.lighting?.mode === 'real',
  });
  model.root.updateMatrixWorld(true);

  const lamps = shownLamps(plan, options.hidden);
  const bodyOf = new Map(lamps.map(({ id }, index) => [id, index]));
  const materials: TraceMaterial[] = [];
  const images: TraceImage[] = [];
  const known = new Map<MeshStandardMaterial, number>();
  const sources = new Map<unknown, number | undefined>();
  const materialIndex = (source: MeshStandardMaterial, glass: boolean, lamp?: number): number => {
    const found = known.get(source);
    if (found !== undefined) return found;
    const material: TraceMaterial = {
      color: glass ? [0.97, 0.98, 0.98] : tint(source.color),
      roughness: source.roughness,
      metalness: source.metalness,
      emission: glass ? [0, 0, 0] : tint(source.emissive, source.emissiveIntensity),
      glass,
      ...(lamp !== undefined && { lamp }),
    };
    if (source.map && !glass) {
      const { map } = source;
      if (!sources.has(map.source)) {
        const pixels = readPixels(map);
        sources.set(map.source, pixels && images.push(pixels) - 1);
      }
      const image = sources.get(map.source);
      if (image !== undefined) {
        map.updateMatrix();
        Object.assign(material, { image, transform: [...map.matrix.elements] });
      }
    }
    known.set(source, materials.length);
    return materials.push(material) - 1;
  };

  const meshes: { mesh: Mesh; glass: boolean; lamp: number | undefined }[] = [];
  for (const node of model.root.children) {
    if (!node.visible) continue;
    node.traverse((object) => {
      if (object instanceof Mesh)
        meshes.push({
          mesh: object,
          glass: node.userData.clear === true,
          lamp: bodyOf.get(node.userData.id as string),
        });
    });
  }
  const positions: number[] = [];
  const normals: number[] = [];
  const uvs: number[] = [];
  const materialOf: number[] = [];
  const point = new Vector3();
  for (const { mesh, glass, lamp } of meshes) {
    const { geometry, matrixWorld } = mesh;
    const position = geometry.getAttribute('position');
    const normal = geometry.getAttribute('normal');
    const uv = geometry.getAttribute('uv');
    const turned = new Matrix3().getNormalMatrix(matrixWorld);
    const count = geometry.index?.count ?? position.count;
    const list = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
    const groups =
      geometry.groups.length > 0 && Array.isArray(mesh.material)
        ? geometry.groups
        : [{ start: 0, count, materialIndex: 0 }];
    for (const group of groups) {
      const source = list[group.materialIndex ?? 0];
      if (!(source instanceof MeshStandardMaterial) || !source.visible) continue;
      const index = materialIndex(source, glass, lamp);
      const end = Math.min(count, group.start + group.count);
      for (let i = group.start; i + 2 < end; i += 3) {
        for (const at of [i, i + 1, i + 2]) {
          const vertex = geometry.index ? geometry.index.getX(at) : at;
          positions.push(...point.fromBufferAttribute(position, vertex).applyMatrix4(matrixWorld));
          if (normal)
            normals.push(
              ...point.fromBufferAttribute(normal, vertex).applyMatrix3(turned).normalize(),
            );
          else normals.push(0, 0, 0);
          uvs.push(uv ? uv.getX(vertex) : 0, uv ? uv.getY(vertex) : 0);
        }
        materialOf.push(index);
      }
    }
  }
  model.dispose();

  const day =
    options.lighting?.mode === 'real' ? dayOf(options.lighting, lamps.length > 0) : undefined;
  const { width, height } = options;
  const eye = new PerspectiveCamera();
  applyCamera(eye, options.camera, width / height);
  const half = Math.tan((options.camera.fov * Math.PI) / 360);
  const [right, up, back] = [new Vector3(), new Vector3(), new Vector3()];
  eye.matrixWorld.extractBasis(right, up, back);
  return {
    width,
    height,
    camera: {
      position: triple(eye.position),
      right: triple(right.multiplyScalar((half * width) / height)),
      up: triple(up.multiplyScalar(half)),
      forward: triple(back.negate()),
    },
    positions: new Float32Array(positions),
    normals: new Float32Array(normals),
    uvs: new Float32Array(uvs),
    materialOf: new Uint16Array(materialOf),
    materials,
    images,
    // Im Arbeitslicht gibt es weder Sonne noch Leuchten, nur einen hellen, gleichmäßigen Himmel.
    lights: day
      ? lamps.map((light) => ({
          position: triple(toScene(light.position)),
          intensity: tint(lampColor(light.kelvin), candela(light) * day.scale),
          radius: 0.04,
          ...(light.kind === 'spot' && {
            cone: {
              inner: Math.cos(((light.beam * Math.PI) / 360) * 0.65),
              outer: Math.cos((light.beam * Math.PI) / 360),
            },
          }),
        }))
      : [],
    ...(day &&
      day.sun > 0 && {
        sun: {
          direction: triple(toScene(day.direction as Point3).normalize()),
          irradiance: tint(day.sunColor, day.sun * day.scale),
        },
      }),
    sky: day ? skyOf(day.sky * day.scale, day.skyColor) : skyOf(Math.PI, WHITE),
    portals: inside && !options.cut ? portalsOf(plan) : [],
  };
}
