import {
  formOf,
  isClear,
  placeAt,
  shineOf,
  solidsOf,
  type Material as ProjectMaterial,
  type LevelPlan,
  type PlanLayer,
  type Point3,
  type SectionCut,
  type Solid,
  type SolidKind,
  colorOf,
} from '@interior-studio/core';
import {
  Box3,
  BoxGeometry,
  Color,
  EdgesGeometry,
  Group,
  LineBasicMaterial,
  LineSegments,
  Mesh,
  MeshStandardMaterial,
  Raycaster,
  RepeatWrapping,
  Vector2,
  type BufferGeometry,
  type Camera,
  type Material,
  type Object3D,
  type Texture,
} from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { boundsOfBox, fromScene, toScene } from './camera';
import { lampColor } from './light-rig';
import { meshGeometry } from './mesh-geometry';
import { patternOf } from './pattern';
import { geometryOf } from './solid-geometry';

const LAYERS: Record<SolidKind, PlanLayer> = {
  wall: 'walls',
  floor: 'rooms',
  ceiling: 'rooms',
  glass: 'openings',
  door: 'openings',
  body: 'furniture',
};
export interface SceneOptions {
  cut?: SectionCut | undefined;
  /** Mit Decke, für den Blick aus dem Raum heraus. */
  ceiling?: boolean;
  hidden?: ReadonlySet<PlanLayer>;
  locked?: ReadonlySet<PlanLayer>;
  selected?: ReadonlySet<string>;
  colliding?: ReadonlySet<string>;
  /** Geladene Modelle nach Fingerabdruck, siehe `readModel`. */
  models?: ReadonlyMap<string, Object3D>;
  materials?: Readonly<Record<string, ProjectMaterial>>;
  /** Geladene Bilder der Materialien nach Fingerabdruck. */
  images?: ReadonlyMap<string, Texture>;
  highlight?: string;
  warning?: string;
  /** Ob Leuchten brennen. Dann leuchten auch ihre Schirme. */
  lit?: boolean;
}
export interface Hit {
  layer: PlanLayer;
  id: string;
  /** Getroffene Stelle in Millimetern. */
  point: Point3;
}

interface Part {
  /** Alles, wovon das Aussehen abhängt. Gleicher Schlüssel heißt: nichts zu tun. */
  key: string;
  node: Group;
  layer: PlanLayer;
  id: string | undefined;
  model: Object3D | undefined;
  materials: MeshStandardMaterial[];
  /** Eigene Kopien der Bilder. Die Bilder aus Modelldateien teilen sich alle Exemplare. */
  maps: Texture[];
}

/** Die Szene eines Geschosses. Nach einer Änderung wird nur neu gebaut, was sich geändert hat. */
export class SceneModel {
  readonly root = new Group();
  private readonly parts = new Map<string, Part>();
  private locked: ReadonlySet<PlanLayer> = new Set();

  /** Liefert, wie viele Teile neu gebaut wurden. */
  update(plan: LevelPlan, options: SceneOptions = {}): number {
    const { cut, hidden = new Set(), selected, colliding, models } = options;
    this.locked = options.locked ?? new Set();
    const groups = new Map<string, Solid[]>();
    for (const solid of solidsOf(plan, cut, { ceiling: options.ceiling ?? false })) {
      const surface = solid.materialId ?? solid.slot ?? '';
      const name = `${solid.kind}:${solid.id ?? ''}:${surface}`;
      const group = groups.get(name);
      if (group) group.push(solid);
      else groups.set(name, [solid]);
    }
    const bodies = new Map(plan.bodies.map((body) => [body.placement.id, body]));
    let built = 0;
    for (const [name, solids] of groups) {
      const { kind, id, materialId, slot } = solids[0]!;
      const body = kind === 'body' ? bodies.get(id!) : undefined;
      // Ein geschnittenes Modell zeigt den Quader, denn sein Netz lässt sich nicht sauber schließen.
      const whole = body && solids[0]!.polygon === body.footprint && !isCutHigh(solids[0]!, body);
      const model =
        whole && body.definition.kind === 'model' ? models?.get(body.definition.sha256) : undefined;
      const own = { kind, ...(slot !== undefined && { slot }) };
      const look: Look = lookOf(materialId, options) ?? {
        color: colorOf(own, body),
        ...shineOf(own),
      };
      const clear = isClear(solids[0]!);
      const looks = model ? partLooks(body!.definition, options) : [];
      const light = body && 'light' in body.definition ? body.definition.light : undefined;
      const glow = options.lit && slot === 'schirm' ? light?.kelvin : undefined;
      const key = JSON.stringify([
        solids,
        // Bei freien Körpern sagt der Quader nichts über die Form.
        body?.definition.kind === 'mesh' && [body.definition.updatedAt, body.placement, cut],
        cut && solids.some(({ form }) => form) && cut,
        { ...look, image: look.image?.uuid },
        glow,
        model && [
          model.uuid,
          body!.placement.transform,
          body!.definition.size,
          looks.map(([name, part]) => [name, { ...part, image: part.image?.uuid }]),
        ],
      ]);
      let part = this.parts.get(name);
      if (part?.key !== key) {
        if (part) this.drop(name, part);
        part = {
          ...(model
            ? buildModel(model, body!.definition.size, body!.placement.transform, new Map(looks))
            : buildSolids(solids, look, kind, clear, body, cut)),
          key,
          layer: LAYERS[kind],
          id,
          model,
        };
        part.node.userData = { id, kind, clear };
        this.parts.set(name, part);
        this.root.add(part.node);
        built += 1;
      }
      part.node.visible = !hidden.has(part.layer);
      const tint =
        id !== undefined && selected?.has(id)
          ? (options.highlight ?? '#3b82f6')
          : id !== undefined && colliding?.has(id)
            ? (options.warning ?? '#d97706')
            : undefined;
      for (const material of part.materials) {
        if (tint || glow === undefined) material.emissive.set(tint ?? '#000000');
        else material.emissive.copy(lampColor(glow)).multiply(material.color);
        // Mit Bild nur schwach, damit das Material erkennbar bleibt.
        material.emissiveIntensity = tint ? (material.map ? 0.12 : 0.3) : glow ? GLOW : 1;
      }
    }
    for (const [name, part] of this.parts) if (!groups.has(name)) this.drop(name, part);
    return built;
  }

  /** Was unter einer Stelle des Bildes liegt, von -1 bis 1 gemessen. */
  pick(camera: Camera, [x, y]: readonly [number, number]): Hit | undefined {
    this.root.updateMatrixWorld();
    const ray = new Raycaster();
    ray.setFromCamera(new Vector2(x, y), camera);
    let best: (Hit & { distance: number }) | undefined;
    for (const { node, layer, id } of this.parts.values()) {
      if (!node.visible || this.locked.has(layer) || id === undefined) continue;
      const targets = node.children.filter(({ name }) => name === 'target');
      const hit = ray.intersectObjects(targets, false)[0];
      if (hit && hit.distance < (best?.distance ?? Infinity))
        best = { layer, id, point: fromScene(hit.point), distance: hit.distance };
    }
    return best && { layer: best.layer, id: best.id, point: best.point };
  }

  bounds(): { min: Point3; max: Point3 } | undefined {
    this.root.updateMatrixWorld();
    const box = new Box3().setFromObject(this.root);
    return box.isEmpty() ? undefined : boundsOfBox(box);
  }

  dispose(): void {
    for (const [name, part] of this.parts) this.drop(name, part);
  }

  private drop(name: string, { node, model, materials, maps }: Part): void {
    this.root.remove(node);
    this.parts.delete(name);
    for (const map of maps) map.dispose();
    for (const material of materials) material.dispose();
    node.traverse((object) => {
      const shared = model !== undefined && object.name !== 'target';
      if (!shared && (object instanceof Mesh || object instanceof LineSegments)) {
        object.geometry.dispose();
        (object.material as Material).dispose();
      }
    });
  }
}

const isCutHigh = (
  { bottom, top }: Solid,
  { placement, definition }: LevelPlan['bodies'][number],
): boolean => {
  const base = placement.transform.position[2];
  return Math.abs(bottom - base) > 1e-6 || Math.abs(top - base - definition.size[2]) > 1e-6;
};

type Built = Pick<Part, 'node' | 'materials' | 'maps'>;
/** Helligkeit eines leuchtenden Schirms. Eine weiße Fläche im Licht hat 1. */
const GLOW = 0.7;

interface Look {
  color: string;
  roughness: number;
  metalness: number;
  image?: Texture;
  /** Fläche in Millimetern, die das Bild zeigt. */
  size?: [number, number];
}

/** Wie ein Material aus dem Projekt aussieht. */
function lookOf(id: string | undefined, { materials, images }: SceneOptions): Look | undefined {
  if (id === undefined || !materials || !Object.hasOwn(materials, id)) return undefined;
  const { color, roughness, metalness, image: file } = materials[id]!;
  const image = file && images?.get(file.sha256);
  return {
    color,
    roughness,
    metalness,
    ...(file && image && { image, size: [file.width, file.height] }),
  };
}

/** Was im Projekt für die Teile eines Modells gewählt ist. Alle anderen bleiben wie in der Datei. */
function partLooks(
  definition: LevelPlan['bodies'][number]['definition'],
  options: SceneOptions,
): [string, Partial<Look>][] {
  if (definition.kind !== 'model') return [];
  const { materials = {}, colors = {} } = definition;
  return [...new Set([...Object.keys(colors), ...Object.keys(materials)])].map((name) => [
    name,
    lookOf(Object.hasOwn(materials, name) ? materials[name] : undefined, options) ?? {
      ...(Object.hasOwn(colors, name) && { color: colors[name]! }),
    },
  ]);
}

/** Eigene Kopie eines Bildes, das sich je Meter Bildkoordinate in wirklicher Größe wiederholt. */
function patterned(image: Texture, [width, height]: [number, number], metres = 1, flip = false) {
  const map = image.clone();
  map.wrapS = map.wrapT = RepeatWrapping;
  map.repeat.set((metres * 1000) / width, ((flip ? -1 : 1) * (metres * 1000)) / height);
  return map;
}

/** Gerade und runde Teile als ein Netz. */
function partsGeometry(solids: Solid[], origin: Point3, cut?: SectionCut): BufferGeometry {
  const plain = solids.filter(({ form }) => !form);
  const pieces = solids.flatMap((solid) => {
    const mesh = formOf(solid);
    return mesh ? [meshGeometry(mesh, (point) => point, origin, cut)] : [];
  });
  if (plain.length > 0) pieces.push(geometryOf(plain, origin));
  if (pieces.length === 1) return pieces[0]!;
  const merged = mergeGeometries(pieces);
  for (const piece of pieces) piece.dispose();
  return merged;
}

function buildSolids(
  solids: Solid[],
  look: Look,
  kind: SolidKind,
  clear: boolean,
  body?: LevelPlan['bodies'][number],
  cut?: SectionCut,
): Built {
  const { polygon, bottom } = solids[0]!;
  const origin: Point3 = [polygon[0]![0], polygon[0]![1], bottom];
  const geometry =
    body?.definition.kind === 'mesh'
      ? meshGeometry(
          body.definition,
          placeAt(body.placement.transform, body.definition.size),
          origin,
          cut,
        )
      : partsGeometry(solids, origin, cut);
  const material = new MeshStandardMaterial({
    // Ein Bild bringt seine Farben mit, die Farbe des Materials gilt dann nicht.
    color: new Color(look.image ? '#ffffff' : look.color),
    roughness: look.roughness,
    metalness: look.metalness,
    ...(clear && { transparent: true, opacity: 0.35, depthWrite: false }),
  });
  const maps = look.image && look.size ? [patterned(look.image, look.size)] : [];
  material.map = maps[0] ?? null;
  const mesh = new Mesh(geometry, material);
  mesh.name = 'target';
  mesh.castShadow = mesh.receiveShadow = !clear;
  const node = new Group();
  node.add(mesh);
  if (kind === 'body' || kind === 'door' || kind === 'glass') {
    const line = new LineBasicMaterial({ color: '#3a3630', transparent: true, opacity: 0.5 });
    // Runde Kanten bestehen aus Streifen mit 22,5 Grad dazwischen. Sie sollen rund erscheinen.
    const angle = solids.some(({ form }) => form) ? 35 : 20;
    const edges = new LineSegments(new EdgesGeometry(geometry, angle), line);
    edges.name = 'edges';
    node.add(edges);
  }
  node.position.copy(toScene(origin));
  return { node, materials: [material], maps };
}

/** Ein Modell aus einer Datei, auf die Maße des Körpers gebracht. */
function buildModel(
  model: Object3D,
  size: Point3,
  { position, rotation }: { position: Point3; rotation: number },
  looks: ReadonlyMap<string, Partial<Look>>,
): Built {
  const copy = model.clone();
  const [width, depth, height] = model.userData.size as Point3;
  copy.scale.set(size[0] / width, size[2] / height, size[1] / depth);
  // Das Netz bleibt für alle Kopien dasselbe. Eigene Materialien braucht nur die Färbung.
  const materials: MeshStandardMaterial[] = [];
  const maps: Texture[] = [];
  const grown = Math.cbrt(copy.scale.x * copy.scale.y * copy.scale.z);
  const originals: Object3D[] = [];
  model.updateMatrixWorld(true);
  model.traverse((object) => originals.push(object));
  let index = -1;
  copy.traverse((object) => {
    index += 1;
    if (!(object instanceof Mesh)) return;
    const original = originals[index] as Mesh;
    const own = (material: Material) => {
      const look = looks.get(material.name);
      const result = look ? dressed(material, look) : material.clone();
      if (look?.image && look.size) {
        const { geometry, metres, flip } = patternOf(original);
        object.geometry = geometry;
        maps.push(patterned(look.image, look.size, metres * grown, flip));
        (result as MeshStandardMaterial).map = maps.at(-1)!;
      }
      if (result instanceof MeshStandardMaterial) materials.push(result);
      return result;
    };
    object.material = Array.isArray(object.material)
      ? object.material.map(own)
      : own(object.material as Material);
    object.castShadow = object.receiveShadow = true;
  });
  // Angefasst wird der Quader um das Modell. Das bleibt auch bei Millionen Dreiecken schnell.
  const scale = size.map((value) => value * 0.001) as Point3;
  const target = new Mesh(
    new BoxGeometry(scale[0], scale[2], scale[1]),
    new MeshStandardMaterial({ visible: false }),
  );
  target.name = 'target';
  target.position.y = scale[2] / 2;
  const node = new Group();
  node.add(copy, target);
  node.position.copy(toScene(position));
  node.rotation.y = (rotation * Math.PI) / 180;
  return { node, materials, maps };
}

/** Ersetzt ein Material der Datei. Eine bloße Farbe lässt Glanz und Durchsicht, wie sie sind. */
function dressed(material: Material, look: Partial<Look>): MeshStandardMaterial {
  const color = new Color(look.image ? '#ffffff' : look.color);
  const common = { name: material.name, side: material.side, color };
  if (look.roughness !== undefined)
    return new MeshStandardMaterial({
      ...common,
      roughness: look.roughness,
      metalness: look.metalness ?? 0,
    });
  const { roughness = 0.85, metalness = 0 } = material as Partial<MeshStandardMaterial>;
  const { transparent, opacity, depthWrite } = material;
  return new MeshStandardMaterial({
    ...common,
    roughness,
    metalness,
    transparent,
    opacity,
    depthWrite,
  });
}
