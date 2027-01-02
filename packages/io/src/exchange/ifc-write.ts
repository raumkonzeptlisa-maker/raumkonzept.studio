import {
  colorOf,
  planOfLevel,
  shapeOf,
  solidMesh,
  turnOf,
  vec,
  type BodyPlan,
  type LevelPlan,
  type Mesh,
  type Point3,
  type ProjectDocument,
  type Vec2,
} from '@interior-studio/core';
import { Int, Ref, StepText, Word, type Value } from './step-text';

/** Texte, die in der Datei an Teilen ohne eigenen Namen stehen. */
export interface IfcNames {
  wall: string;
  door: string;
  window: string;
  passage: string;
  corner: string;
  light: string;
}
export interface IfcOptions {
  at: string;
  names: IfcNames;
}
export interface IfcFile {
  content: string;
  /** Modelle aus Dateien. Sie stehen als Quader in ihren Maßen darin. */
  simplified: string[];
}

const AREA = 1e-6;
const DIGITS = '0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz_$';

/** Die Kennung eines Objekts in der Schreibweise von IFC: 128 Bit in 22 Zeichen. */
export function ifcGuid(uuid: string): string {
  const bits = BigInt(`0x${uuid.replaceAll('-', '')}`);
  return Array.from({ length: 22 }, (_, i) =>
    DIGITS.charAt(Number((bits >> BigInt(6 * (21 - i))) & 63n)),
  ).join('');
}

/** Gleicher Text, gleiche Kennung. So bleibt ein Bauteil beim nächsten Export dasselbe. */
function derivedGuid(text: string): string {
  const part = (seed: number) => {
    let hash = seed;
    for (let i = 0; i < text.length; i += 1)
      hash = Math.imul(hash ^ text.charCodeAt(i), 0x01000193) >>> 0;
    return hash.toString(16).padStart(8, '0');
  };
  const hex = [0x811c9dc5, 0x1f83d9ab, 0x5be0cd19, 0x9b05688c].map(part).join('');
  // Kennzeichnet eine selbst vergebene UUID der Fassung 8.
  return ifcGuid(`${hex.slice(0, 12)}8${hex.slice(13, 16)}a${hex.slice(17)}`);
}

/** Schreibt alle Geschosse als IFC4 in Millimetern. Kunden stehen nicht in der Datei. */
export function writeIfc(document: ProjectDocument, { at, names }: IfcOptions): IfcFile {
  const project = document.entities.projects[document.projectId]!;
  const { materials } = document.entities;
  const file = new StepText();
  const simplified = new Set<string>();

  const point3 = (x: number, y: number, z: number) =>
    file.once('IFCCARTESIANPOINT', [x, y, z] satisfies Value);
  const point2 = ([x, y]: Vec2) => file.once('IFCCARTESIANPOINT', [x, y] satisfies Value);
  const direction = (...values: number[]) => file.once('IFCDIRECTION', values);
  const axes = (x = 0, y = 0, z = 0, along?: Vec2) =>
    along
      ? file.once(
          'IFCAXIS2PLACEMENT3D',
          point3(x, y, z),
          direction(0, 0, 1),
          direction(along[0], along[1], 0),
        )
      : file.once('IFCAXIS2PLACEMENT3D', point3(x, y, z), null, null);
  const placed = (parent: Ref | null, position: Ref) =>
    file.add('IFCLOCALPLACEMENT', parent, position);

  const owner = null;
  const units = file.add('IFCUNITASSIGNMENT', [
    file.add('IFCSIUNIT', undefined, new Word('LENGTHUNIT'), new Word('MILLI'), new Word('METRE')),
    file.add('IFCSIUNIT', undefined, new Word('AREAUNIT'), null, new Word('SQUARE_METRE')),
    file.add('IFCSIUNIT', undefined, new Word('VOLUMEUNIT'), null, new Word('CUBIC_METRE')),
    file.add('IFCSIUNIT', undefined, new Word('PLANEANGLEUNIT'), null, new Word('RADIAN')),
  ]);
  const context = file.add(
    'IFCGEOMETRICREPRESENTATIONCONTEXT',
    null,
    'Model',
    new Int(3),
    0.01,
    axes(),
    null,
  );
  const subcontext = (name: string, view: string) =>
    file.add(
      'IFCGEOMETRICREPRESENTATIONSUBCONTEXT',
      name,
      'Model',
      undefined,
      undefined,
      undefined,
      undefined,
      context,
      null,
      new Word(view),
      null,
    );
  const bodyContext = subcontext('Body', 'MODEL_VIEW');
  const axisContext = subcontext('Axis', 'GRAPH_VIEW');
  const root = file.add(
    'IFCPROJECT',
    ifcGuid(project.id),
    owner,
    `${project.number} ${project.title}`,
    null,
    null,
    null,
    null,
    [context],
    units,
  );
  const group = (key: string, parent: Ref, children: readonly Ref[]) =>
    children.length > 0 &&
    file.add('IFCRELAGGREGATES', derivedGuid(key), owner, null, null, parent, children);

  const style = (color: string, opacity = 1): Ref => {
    const [r, g, b] = [1, 3, 5].map((i) => parseInt(color.slice(i, i + 2), 16) / 255);
    const rgb = file.once('IFCCOLOURRGB', null, r!, g!, b!);
    const shading = file.once('IFCSURFACESTYLESHADING', rgb, 1 - opacity);
    return file.once('IFCSURFACESTYLE', null, new Word('BOTH'), [shading]);
  };
  const colored = (item: Ref, color: string, opacity?: number) => {
    file.add('IFCSTYLEDITEM', item, [style(color, opacity)], null);
    return item;
  };
  const profile = (ring: readonly Vec2[], holes: readonly Vec2[][] = []) => {
    const curve = (points: readonly Vec2[]) => {
      const refs = points.map(point2);
      return file.add('IFCPOLYLINE', [...refs, refs[0]!]);
    };
    const area = new Word('AREA');
    return holes.length === 0
      ? file.add('IFCARBITRARYCLOSEDPROFILEDEF', area, null, curve(ring))
      : file.add(
          'IFCARBITRARYPROFILEDEFWITHVOIDS',
          area,
          null,
          curve(ring),
          holes.map((hole) => curve(hole)),
        );
  };
  const extruded = (ring: readonly Vec2[], bottom: number, height: number, holes?: Vec2[][]) =>
    file.add(
      'IFCEXTRUDEDAREASOLID',
      profile(ring, holes),
      axes(0, 0, bottom),
      direction(0, 0, 1),
      height,
    );
  const box = (x: number, y: number, z: number, width: number, depth: number, height: number) =>
    extruded(
      [
        [x, y],
        [x + width, y],
        [x + width, y + depth],
        [x, y + depth],
      ],
      z,
      height,
    );
  const facets = ({ points, faces }: Mesh) => {
    const list = file.add('IFCCARTESIANPOINTLIST3D', points);
    const ring = (indices: readonly number[]) => indices.map((i) => new Int(i + 1));
    return file.add(
      'IFCPOLYGONALFACESET',
      list,
      new Word('T'),
      faces.map(([outer, ...holes]) =>
        holes.length === 0
          ? file.add('IFCINDEXEDPOLYGONALFACE', ring(outer!))
          : file.add('IFCINDEXEDPOLYGONALFACEWITHVOIDS', ring(outer!), holes.map(ring)),
      ),
      null,
    );
  };
  const shape = (items: readonly Ref[], kind: string, extra: readonly Ref[] = []) =>
    file.add('IFCPRODUCTDEFINITIONSHAPE', null, null, [
      ...extra,
      file.add('IFCSHAPEREPRESENTATION', bodyContext, 'Body', kind, items),
    ]);

  const sitePlacement = placed(null, axes());
  const site = file.add(
    'IFCSITE',
    derivedGuid(`${project.id}:site`),
    owner,
    project.title,
    null,
    null,
    sitePlacement,
    null,
    null,
    new Word('ELEMENT'),
    null,
    null,
    null,
    null,
    null,
  );
  const buildingPlacement = placed(sitePlacement, axes());
  const building = file.add(
    'IFCBUILDING',
    derivedGuid(`${project.id}:building`),
    owner,
    project.title,
    null,
    null,
    buildingPlacement,
    null,
    null,
    new Word('ELEMENT'),
    null,
    null,
    null,
  );
  group(`${project.id}:project-site`, root, [site]);
  group(`${project.id}:site-building`, site, [building]);

  const writeWalls = (plan: LevelPlan, storey: Ref): Ref[] => {
    const wallColor = (materialId?: string) =>
      colorOf(
        { kind: 'wall', ...(materialId !== undefined && { materialId }) },
        undefined,
        materials,
      );
    const layers = new Map<number, { set: Ref; walls: Ref[] }>();
    const walls = [...plan.walls].flatMap(([id, { wall, pieces, length }], index): Ref[] => {
      // Eine Wand, die ganz auf einer anderen liegt, hat keinen eigenen Körper.
      if (pieces.length === 0) return [];
      const along = vec.unit(vec.minus(wall.end, wall.start));
      const local = (point: Vec2): Vec2 => {
        const [x, y] = vec.minus(point, wall.start);
        return [x * along[0] + y * along[1], y * along[0] - x * along[1]];
      };
      const height = wall.height ?? plan.level.height;
      const placement = placed(storey, axes(wall.start[0], wall.start[1], 0, along));
      const axis = file.add('IFCSHAPEREPRESENTATION', axisContext, 'Axis', 'Curve2D', [
        file.add('IFCPOLYLINE', [point2([0, 0]), point2([length, 0])]),
      ]);
      const solids = pieces.map((piece) =>
        colored(extruded(piece.map(local), 0, height), wallColor(wall.materialId)),
      );
      const ref = file.add(
        'IFCWALL',
        ifcGuid(id),
        owner,
        `${names.wall} ${index + 1}`,
        null,
        null,
        placement,
        shape(solids, 'SweptSolid', [axis]),
        null,
        new Word('NOTDEFINED'),
      );
      const { thickness } = wall;
      const layer = layers.get(thickness) ?? { set: wallLayers(thickness), walls: [] };
      layer.walls.push(ref);
      layers.set(thickness, layer);

      const fillings = plan.openings
        .filter(({ wallId }) => wallId === id)
        .flatMap((opening): Ref[] => {
          const { kind, offset, width, sill } = opening;
          const high = Math.min(opening.height, height - sill);
          if (high <= 0) return [];
          const openingPlacement = placed(placement, axes(offset, 0, sill));
          const gap = file.add(
            'IFCOPENINGELEMENT',
            derivedGuid(`${opening.id}:opening`),
            owner,
            names[kind],
            null,
            null,
            openingPlacement,
            shape([box(0, -thickness / 2, 0, width, thickness, high)], 'SweptSolid'),
            null,
            new Word('OPENING'),
          );
          const voids = derivedGuid(`${opening.id}:voids`);
          file.add('IFCRELVOIDSELEMENT', voids, owner, null, null, ref, gap);
          if (kind === 'passage') return [];
          const window = kind === 'window';
          const turned = !window && opening.opensTo === 'right';
          const thick = Math.min(window ? 24 : 40, thickness);
          const panel = colored(
            box(0, -thick / 2, 0, width, thick, high),
            colorOf({ kind: window ? 'glass' : 'door' }, undefined),
            window ? 0.35 : 1,
          );
          const filling = file.add(
            window ? 'IFCWINDOW' : 'IFCDOOR',
            ifcGuid(opening.id),
            owner,
            names[kind],
            null,
            null,
            // Eine Tür schlägt in IFC immer zu ihrer eigenen Y-Seite auf.
            placed(openingPlacement, turned ? axes(width, 0, 0, [-1, 0]) : axes()),
            shape([panel], 'SweptSolid'),
            null,
            high,
            width,
            new Word(window ? 'WINDOW' : 'DOOR'),
            new Word(window ? 'NOTDEFINED' : swingOf(opening)),
            null,
          );
          const fills = derivedGuid(`${opening.id}:fills`);
          file.add('IFCRELFILLSELEMENT', fills, owner, null, null, gap, filling);
          return [filling];
        });
      return [ref, ...fillings];
    });
    for (const [thickness, { set, walls: used }] of layers)
      file.add(
        'IFCRELASSOCIATESMATERIAL',
        derivedGuid(`${plan.level.id}:layer:${thickness}`),
        owner,
        null,
        null,
        used,
        set,
      );
    const corners = plan.joints.map((polygon, i) =>
      file.add(
        'IFCBUILDINGELEMENTPROXY',
        derivedGuid(`${plan.level.id}:joint:${i}`),
        owner,
        names.corner,
        null,
        null,
        placed(storey, axes()),
        shape([colored(extruded(polygon, 0, plan.level.height), wallColor())], 'SweptSolid'),
        null,
        new Word('NOTDEFINED'),
      ),
    );
    return [...walls, ...corners];
  };
  const wallLayers = (thickness: number) => {
    const material = file.once('IFCMATERIAL', names.wall, null, null);
    const layer = file.add('IFCMATERIALLAYER', material, thickness, null, null, null, null, null);
    return file.add(
      'IFCMATERIALLAYERSETUSAGE',
      file.add('IFCMATERIALLAYERSET', [layer], null, null),
      new Word('AXIS2'),
      new Word('POSITIVE'),
      -thickness / 2,
      null,
    );
  };

  const writeBody = (body: BodyPlan, storey: Ref): Ref => {
    const { placement, definition, parts } = body;
    const { position, rotation } = placement.transform;
    const [width, depth, height] = definition.size;
    const [cos, sin] = turnOf(rotation);
    // Der Ort eines Körpers ist die Mitte seiner Grundfläche, seine Teile zählen ab der Ecke.
    // Runde Teile gehen nur als Flächen, und je Darstellung ist nur eine Art erlaubt.
    const round = parts?.some(({ shape }) => shape) ?? false;
    const items =
      definition.kind === 'mesh'
        ? [
            colored(
              facets({
                points: definition.points.map(([x, y, z]) => [x - width / 2, y - depth / 2, z]),
                faces: definition.faces,
              }),
              colorOf({ kind: 'body', ...surfaceOf(definition) }, body, materials),
            ),
          ]
        : definition.kind === 'furniture' && parts
          ? parts.map((part) => {
              const { slot, origin, size, hole } = part;
              const [x, y, z] = [origin[0] - width / 2, origin[1] - depth / 2, origin[2]];
              const area = (left: number, front: number, across: number, deep: number): Vec2[] => [
                [left, front],
                [left + across, front],
                [left + across, front + deep],
                [left, front + deep],
              ];
              const outline = area(x, y, size[0], size[1]);
              const holes = hole
                ? [area(x + hole.origin[0], y + hole.origin[1], hole.size[0], hole.size[1])]
                : [];
              const placedPart = (): Mesh => {
                const form = shapeOf(part);
                if (!form)
                  return solidMesh({
                    kind: 'body',
                    id: placement.id,
                    polygon: outline,
                    holes,
                    bottom: z,
                    top: z + size[2],
                  });
                const points = form.points.map(([px, py, pz]): Point3 => [px + x, py + y, pz + z]);
                return { faces: form.faces, points };
              };
              return colored(
                round ? facets(placedPart()) : extruded(outline, z, size[2], holes),
                colorOf(
                  {
                    kind: 'body',
                    slot,
                    ...surfaceOf({ materialId: definition.materials?.[slot] }),
                  },
                  body,
                  materials,
                ),
              );
            })
          : [
              colored(
                box(-width / 2, -depth / 2, 0, width, depth, height),
                colorOf(
                  { kind: 'body', ...surfaceOf('materialId' in definition ? definition : {}) },
                  body,
                  materials,
                ),
              ),
            ];
    if (definition.kind === 'model') simplified.add(definition.name);
    return file.add(
      'IFCFURNITURE',
      ifcGuid(placement.id),
      owner,
      definition.name,
      null,
      null,
      placed(storey, axes(position[0], position[1], position[2], [cos, sin])),
      shape(items, definition.kind === 'mesh' || round ? 'Tessellation' : 'SweptSolid'),
      null,
      null,
      new Word('NOTDEFINED'),
    );
  };

  const writeSpaces = (plan: LevelPlan, storey: Ref): Ref[] =>
    plan.rooms.flatMap(({ room, region }): Ref[] => {
      if (!region) return [];
      const solid = extruded(region.polygon, 0, plan.level.height, region.holes);
      const space = file.add(
        'IFCSPACE',
        ifcGuid(room.id),
        owner,
        room.number ?? room.name,
        null,
        null,
        placed(storey, axes()),
        shape([solid], 'SweptSolid'),
        room.name,
        new Word('ELEMENT'),
        new Word('INTERNAL'),
        null,
      );
      const area = file.add(
        'IFCQUANTITYAREA',
        'NetFloorArea',
        null,
        null,
        region.area * AREA,
        null,
      );
      const quantities = file.add(
        'IFCELEMENTQUANTITY',
        derivedGuid(`${room.id}:quantities`),
        owner,
        'Qto_SpaceBaseQuantities',
        null,
        null,
        [area],
      );
      file.add(
        'IFCRELDEFINESBYPROPERTIES',
        derivedGuid(`${room.id}:defines`),
        owner,
        null,
        null,
        [space],
        quantities,
      );
      return [space];
    });

  const levels = Object.values(document.entities.levels).sort((a, b) => a.elevation - b.elevation);
  const storeys = levels.map((level) => {
    const plan = planOfLevel(document, level.id)!;
    const placement = placed(buildingPlacement, axes(0, 0, level.elevation));
    const storey = file.add(
      'IFCBUILDINGSTOREY',
      ifcGuid(level.id),
      owner,
      level.name,
      null,
      null,
      placement,
      null,
      null,
      new Word('ELEMENT'),
      level.elevation,
    );
    const lights = plan.lights.map((light) =>
      file.add(
        'IFCLIGHTFIXTURE',
        ifcGuid(light.id),
        owner,
        light.name || names.light,
        null,
        null,
        placed(placement, axes(...light.position)),
        shape([colored(box(-50, -50, 0, 100, 100, 50), '#f6e7b0')], 'SweptSolid'),
        null,
        new Word('NOTDEFINED'),
      ),
    );
    const contents = [
      ...writeWalls(plan, placement),
      ...plan.bodies.map((body) => writeBody(body, placement)),
      ...lights,
    ];
    if (contents.length > 0)
      file.add(
        'IFCRELCONTAINEDINSPATIALSTRUCTURE',
        derivedGuid(`${level.id}:contents`),
        owner,
        null,
        null,
        contents,
        storey,
      );
    group(`${level.id}:spaces`, storey, writeSpaces(plan, placement));
    return storey;
  });
  group(`${project.id}:storeys`, building, storeys);

  return {
    content: file.finish({
      description: ['ViewDefinition [DesignTransferView_V1.0]'],
      name: `${project.number} ${project.title}.ifc`,
      at,
      schema: 'IFC4',
    }),
    simplified: [...simplified],
  };
}

const surfaceOf = ({ materialId }: { materialId?: string | undefined }) =>
  materialId === undefined ? {} : { materialId };

/** IFC beschreibt den Anschlag mit Blick in Richtung der Öffnung. */
function swingOf({ hinge = 'start', opensTo = 'left' }: LevelPlan['openings'][number]): string {
  return (hinge === 'start') === (opensTo === 'left') ? 'SINGLE_SWING_LEFT' : 'SINGLE_SWING_RIGHT';
}
