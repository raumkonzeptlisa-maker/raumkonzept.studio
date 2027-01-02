import {
  placeAt,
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
  type Camera,
  type Material,
  type Object3D,
  type Texture,
} from 'three';
import { boundsOfBox, fromScene, toScene } from './camera';
import { meshGeometry } from './mesh-geometry';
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
      const material =
        materialId !== undefined &&
        options.materials &&
        Object.hasOwn(options.materials, materialId)
          ? options.materials[materialId]
          : undefined;
      const fallback = colorOf({ kind, ...(slot !== undefined && { slot }) }, body);
      const image = material?.image && options.images?.get(material.image.sha256);
      const look: Look = {
        color: material?.color ?? fallback,
        roughness: material?.roughness ?? (kind === 'glass' ? 0.1 : 0.85),
        metalness: material?.metalness ?? 0,
        ...(material?.image &&
          image && { image, size: [material.image.width, material.image.height] }),
      };
      const key = JSON.stringify([
        solids,
        // Bei freien Körpern sagt der Quader nichts über die Form.
        body?.definition.kind === 'mesh' && [body.definition.updatedAt, body.placement, cut],
        { ...look, image: look.image?.uuid },
        model && [model.uuid, body!.placement.transform, body!.definition.size],
      ]);
      let part = this.parts.get(name);
      if (part?.key !== key) {
        if (part) this.drop(name, part);
        part = {
          ...(model
            ? buildModel(model, body!.definition.size, body!.placement.transform)
            : buildSolids(solids, look, kind, body, cut)),
          key,
          layer: LAYERS[kind],
          id,
          model,
        };
        part.node.userData = { id, kind };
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
        material.emissive.set(tint ?? '#000000');
        // Mit Bild nur schwach, damit das Material erkennbar bleibt.
        material.emissiveIntensity = tint ? (material.map ? 0.12 : 0.3) : 1;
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

  private drop(name: string, { node, model, materials }: Part): void {
    this.root.remove(node);
    this.parts.delete(name);
    for (const material of materials) {
      // Modelle teilen ihre Bilder, eigene Flächen haben eine Kopie mit eigener Größe.
      if (!model) material.map?.dispose();
      material.dispose();
    }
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

type Built = Pick<Part, 'node' | 'materials'>;

interface Look {
  color: string;
  roughness: number;
  metalness: number;
  image?: Texture;
  /** Fläche in Millimetern, die das Bild zeigt. */
  size?: [number, number];
}

function buildSolids(
  solids: Solid[],
  look: Look,
  kind: SolidKind,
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
      : geometryOf(solids, origin);
  const material = new MeshStandardMaterial({
    // Ein Bild bringt seine Farben mit, die Farbe des Materials gilt dann nicht.
    color: new Color(look.image ? '#ffffff' : look.color),
    roughness: look.roughness,
    metalness: look.metalness,
    ...(kind === 'glass' && { transparent: true, opacity: 0.35, depthWrite: false }),
  });
  if (look.image && look.size) {
    const map = look.image.clone();
    map.wrapS = map.wrapT = RepeatWrapping;
    map.repeat.set(1000 / look.size[0], 1000 / look.size[1]);
    material.map = map;
  }
  const mesh = new Mesh(geometry, material);
  mesh.name = 'target';
  mesh.castShadow = mesh.receiveShadow = kind !== 'glass';
  const node = new Group();
  node.add(mesh);
  if (kind === 'body' || kind === 'door' || kind === 'glass') {
    const line = new LineBasicMaterial({ color: '#3a3630', transparent: true, opacity: 0.5 });
    const edges = new LineSegments(new EdgesGeometry(geometry, 20), line);
    edges.name = 'edges';
    node.add(edges);
  }
  node.position.copy(toScene(origin));
  return { node, materials: [material] };
}

/** Ein Modell aus einer Datei, auf die Maße des Körpers gebracht. */
function buildModel(
  model: Object3D,
  size: Point3,
  { position, rotation }: { position: Point3; rotation: number },
): Built {
  const copy = model.clone();
  const [width, depth, height] = model.userData.size as Point3;
  copy.scale.set(size[0] / width, size[2] / height, size[1] / depth);
  // Das Netz bleibt für alle Kopien dasselbe. Eigene Materialien braucht nur die Färbung.
  const materials: MeshStandardMaterial[] = [];
  copy.traverse((object) => {
    if (!(object instanceof Mesh)) return;
    const own = (material: Material) => {
      const result = material.clone();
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
  return { node, materials };
}
