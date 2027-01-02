import {
  tightRectangle,
  vec,
  type BuildingLevel,
  type BuildingWall,
  type Point3,
  type Vec2,
} from '@interior-studio/core';
import {
  IFCANNOTATION,
  IFCBUILDINGSTOREY,
  IFCCOVERING,
  IFCDOOR,
  IFCELEMENT,
  IFCOPENINGELEMENT,
  IFCRELAGGREGATES,
  IFCRELCONTAINEDINSPATIALSTRUCTURE,
  IFCRELDEFINESBYTYPE,
  IFCRELFILLSELEMENT,
  IFCRELVOIDSELEMENT,
  IFCROOF,
  IFCSLAB,
  IFCSPACE,
  IFCUNITASSIGNMENT,
  IFCVIRTUALELEMENT,
  IFCWALL,
  IFCWINDOW,
  IfcAPI,
  LogLevel,
} from 'web-ifc';
import { ExchangeError } from './dxf-read';
import { boundsOfMeshes, type RawMesh } from './raw-mesh';

export interface IfcBuilding {
  levels: (BuildingLevel & {
    /** Alles, was sich nicht in Wände, Öffnungen und Räume übersetzen lässt. Der Ort ist die Ecke. */
    rest: { meshes: RawMesh[]; origin: Point3; size: Point3; count: number } | undefined;
  })[];
  /** Gebogene, geneigte oder zusammengesetzte Wände. Sie stehen mit im Rest. */
  oddWalls: number;
  /** Nischen und Öffnungen, die keiner geraden Wand gehören. */
  oddOpenings: number;
  /** Decken, Dächer und Beläge. Die App kennt dafür keine Bauteile. */
  ignored: number;
  /** Lag das Gebäude weit vom Nullpunkt entfernt, wurde es um diesen Betrag verschoben. */
  shift: Vec2;
}

/** So viel von seinem Rechteck muss ein Wandumriss füllen, damit die Wand als gerade gilt. */
const STRAIGHT = 0.85;
/** Höher über dem Boden beginnende Wände sind Brüstungen oder Stürze. */
const FLOATING = 300;
const FAR = 200_000;

interface Line {
  expressID: number;
  [name: string]: unknown;
}
interface Triangles {
  /** Ecken in Millimetern, mit Z nach oben. */
  points: Point3[];
  parts: { indices: number[]; color: RawMesh['color'] }[];
}

const valueOf = (field: unknown): unknown =>
  typeof field === 'object' && field !== null && 'value' in field ? field.value : undefined;
const textOf = (field: unknown): string => {
  const value = valueOf(field);
  return typeof value === 'string' ? value.trim() : '';
};
const numberOf = (field: unknown): number | undefined => {
  const value = valueOf(field);
  return typeof value === 'number' && Number.isFinite(value) ? value : undefined;
};
const refOf = (field: unknown): number | undefined => numberOf(field);
const refsOf = (field: unknown): number[] =>
  (Array.isArray(field) ? field : [field]).flatMap((item) => refOf(item) ?? []);
const median = (values: number[]): number | undefined =>
  [...values].sort((a, b) => a - b)[Math.floor(values.length / 2)];
const round = (value: number) => Math.round(value * 10) / 10;

/** Liest Geschosse, Wände, Öffnungen und Räume. `locate` nennt den Ort der WASM-Datei. */
export async function readIfc(bytes: Uint8Array, locate?: string): Promise<IfcBuilding> {
  if (!new TextDecoder('latin1').decode(bytes.subarray(0, 2000)).includes('ISO-10303-21'))
    throw new ExchangeError('wrong-format');
  const api = new IfcAPI();
  await api.Init(locate === undefined ? undefined : () => locate, true);
  api.SetLogLevel(LogLevel.LOG_LEVEL_OFF);
  let model = -1;
  try {
    model = api.OpenModel(bytes, { COORDINATE_TO_ORIGIN: false, CIRCLE_SEGMENTS: 24 });
    if (model < 0 || api.GetModelSchema(model) === undefined) throw new ExchangeError('damaged');
    return new Reader(api, model).read();
  } catch (error) {
    throw error instanceof ExchangeError ? error : new ExchangeError('damaged', { cause: error });
  } finally {
    if (model >= 0) api.CloseModel(model);
    api.Dispose();
  }
}

class Reader {
  constructor(
    private readonly api: IfcAPI,
    private readonly model: number,
  ) {}

  private ids(type: number, inherited = true): number[] {
    const vector = this.api.GetLineIDsWithType(this.model, type, inherited);
    return Array.from({ length: vector.size() }, (_, i) => vector.get(i));
  }
  private line = (id: number) => this.api.GetLine(this.model, id) as Line;

  /** Millimeter je Einheit der Zahlen in der Datei. Formen rechnet die Bibliothek selbst um. */
  private unit(): number {
    const prefixes: Record<string, number> = {
      KILO: 1e6,
      DECI: 100,
      CENTI: 10,
      MILLI: 1,
      MICRO: 1e-3,
    };
    const meter = (unit: Line) => prefixes[String(valueOf(unit.Prefix) ?? '')] ?? 1000;
    for (const id of this.ids(IFCUNITASSIGNMENT))
      for (const ref of refsOf(this.line(id).Units)) {
        const unit = this.line(ref);
        if (valueOf(unit.UnitType) !== 'LENGTHUNIT') continue;
        const factor = refOf(unit.ConversionFactor);
        if (factor === undefined) return meter(unit);
        const measure = this.line(factor);
        const base = refOf(measure.UnitComponent);
        return (
          (numberOf(measure.ValueComponent) ?? 1) *
          (base === undefined ? 1000 : meter(this.line(base)))
        );
      }
    return 1000;
  }

  private triangles(id: number): Triangles {
    const mesh = this.api.GetFlatMesh(this.model, id);
    const result: Triangles = { points: [], parts: [] };
    for (let g = 0; g < mesh.geometries.size(); g += 1) {
      const { geometryExpressID, flatTransformation: m, color } = mesh.geometries.get(g);
      const geometry = this.api.GetGeometry(this.model, geometryExpressID);
      const vertices = this.api.GetVertexArray(
        geometry.GetVertexData(),
        geometry.GetVertexDataSize(),
      );
      const indices = this.api.GetIndexArray(geometry.GetIndexData(), geometry.GetIndexDataSize());
      const first = result.points.length;
      // Je Ecke drei Zahlen für den Ort und drei für die Normale, in Metern mit Y nach oben.
      for (let i = 0; i + 5 < vertices.length; i += 6) {
        const [x, y, z] = [vertices[i]!, vertices[i + 1]!, vertices[i + 2]!];
        const axis = (row: number) =>
          (m[row]! * x + m[row + 4]! * y + m[row + 8]! * z + m[row + 12]!) * 1000;
        result.points.push([axis(0), -axis(2), axis(1)]);
      }
      result.parts.push({
        indices: Array.from(indices, (index) => index + first),
        color: [color.x, color.y, color.z, color.w],
      });
      geometry.delete();
    }
    return result;
  }

  read(): IfcBuilding {
    const unit = this.unit();
    const parents = new Map<number, number>();
    for (const id of this.ids(IFCRELAGGREGATES)) {
      const line = this.line(id);
      const parent = refOf(line.RelatingObject);
      if (parent !== undefined)
        for (const child of refsOf(line.RelatedObjects)) parents.set(child, parent);
    }
    for (const id of this.ids(IFCRELCONTAINEDINSPATIALSTRUCTURE)) {
      const line = this.line(id);
      const parent = refOf(line.RelatingStructure);
      if (parent !== undefined)
        for (const child of refsOf(line.RelatedElements)) parents.set(child, parent);
    }
    const storeys = this.ids(IFCBUILDINGSTOREY)
      .map((id) => {
        const line = this.line(id);
        const elevation = (numberOf(line.Elevation) ?? 0) * unit;
        return { id, name: textOf(line.LongName) || textOf(line.Name), elevation };
      })
      .sort((a, b) => a.elevation - b.elevation);
    if (storeys.length === 0) storeys.push({ id: -1, name: '', elevation: 0 });
    const known = new Set(storeys.map(({ id }) => id));
    const storeyOf = (id: number): number | undefined => {
      let current: number | undefined = id;
      for (let depth = 0; current !== undefined && depth < 50; depth += 1) {
        if (known.has(current)) return current;
        current = parents.get(current);
      }
      return undefined;
    };
    /** Ohne Zuordnung zählt das höchste Geschoss, das nicht darüber liegt. */
    const byHeight = (z: number) =>
      (storeys.filter(({ elevation }) => elevation <= z + 500).at(-1) ?? storeys[0]!).id;

    const openingsOf = new Map<number, number[]>();
    for (const id of this.ids(IFCRELVOIDSELEMENT)) {
      const line = this.line(id);
      const host = refOf(line.RelatingBuildingElement);
      const gap = refOf(line.RelatedOpeningElement);
      if (host !== undefined && gap !== undefined)
        openingsOf.set(host, [...(openingsOf.get(host) ?? []), gap]);
    }
    const fillingOf = new Map<number, number>();
    for (const id of this.ids(IFCRELFILLSELEMENT)) {
      const line = this.line(id);
      const gap = refOf(line.RelatingOpeningElement);
      const filling = refOf(line.RelatedBuildingElement);
      if (gap !== undefined && filling !== undefined) fillingOf.set(gap, filling);
    }
    const typeOf = new Map<number, number>();
    for (const id of this.ids(IFCRELDEFINESBYTYPE)) {
      const line = this.line(id);
      const type = refOf(line.RelatingType);
      if (type !== undefined)
        for (const made of refsOf(line.RelatedObjects)) typeOf.set(made, type);
    }
    const [doors, windows] = [new Set(this.ids(IFCDOOR)), new Set(this.ids(IFCWINDOW))];

    const walls = this.ids(IFCWALL)
      // Eine zusammengesetzte Wand hat selbst keine Form, nur ihre Teile.
      .map((id) => ({ id, shape: this.triangles(id) }))
      .filter(({ shape }) => shape.points.length > 0)
      .map((wall) => {
        const zs = wall.shape.points.map(([, , z]) => z);
        const bottom = zs.reduce((a, b) => Math.min(a, b));
        const top = zs.reduce((a, b) => Math.max(a, b));
        return { ...wall, bottom, top, storey: storeyOf(wall.id) ?? byHeight(bottom) };
      });
    const shift = this.shiftOf(walls.map(({ shape }) => shape));
    const flat = ({ points }: Triangles) =>
      points.map(([x, y]): Vec2 => [x - shift[0], y - shift[1]]);

    const result: IfcBuilding = { levels: [], oddWalls: 0, oddOpenings: 0, ignored: 0, shift };
    const used = new Set<number>();
    const floorOf = new Map<number, number>();
    const drafts = storeys.map((storey, index) => {
      const own = walls.filter((wall) => wall.storey === storey.id);
      // Der fertige Fußboden liegt oft etwas über oder unter der angegebenen Höhe.
      const floor = median(own.map(({ bottom }) => bottom)) ?? storey.elevation;
      floorOf.set(storey.id, floor);
      const straight = own.flatMap(({ id, shape, bottom, top }): BuildingWall[] => {
        const rectangle = tightRectangle(flat(shape));
        const fits =
          rectangle &&
          rectangle.filled >= STRAIGHT &&
          rectangle.thickness >= 10 &&
          rectangle.thickness <= 2000 &&
          bottom - floor < FLOATING &&
          top - floor >= 10;
        if (!fits) {
          result.oddWalls += 1;
          return [];
        }
        used.add(id);
        const { start, end, thickness } = rectangle;
        const wall: BuildingWall = {
          start: start.map(round) as Vec2,
          end: end.map(round) as Vec2,
          thickness: round(thickness),
          height: round(top - floor),
          openings: [],
        };
        for (const gap of openingsOf.get(id) ?? []) {
          const filling = fillingOf.get(gap);
          const kind =
            filling === undefined
              ? 'passage'
              : doors.has(filling)
                ? 'door'
                : windows.has(filling)
                  ? 'window'
                  : 'passage';
          const opening = this.openingIn(wall, this.triangles(gap), flat, floor, kind);
          if (opening) {
            const swing =
              kind === 'door' ? this.swingOf(filling!, typeOf.get(filling!), wall) : undefined;
            wall.openings.push({ ...opening, ...swing });
            if (filling !== undefined) used.add(filling);
          } else result.oddOpenings += 1;
        }
        return [wall];
      });
      const next = storeys.slice(index + 1).find(({ elevation }) => elevation > storey.elevation);
      const highest = median(own.map(({ top }) => top - floor));
      const height = next ? next.elevation - storey.elevation : (highest ?? 2500);
      return {
        storey,
        name: storey.name || `Geschoss ${index + 1}`,
        elevation: Math.round(storey.elevation),
        height: Math.min(20_000, Math.max(100, Math.round(height))),
        walls: straight,
        rooms: [] as BuildingLevel['rooms'],
      };
    });

    for (const id of this.ids(IFCSPACE)) {
      const draft = drafts.find(({ storey }) => storey.id === storeyOf(id));
      const at = draft && this.pointIn(this.triangles(id));
      if (!draft || !at) continue;
      const line = this.line(id);
      const [long, short] = [textOf(line.LongName), textOf(line.Name)];
      draft.rooms.push({
        name: long || short || `Raum ${draft.rooms.length + 1}`,
        ...(long && short && short !== long && { number: short }),
        at: vec.minus(at, shift).map(round) as Vec2,
      });
    }

    const rests = this.rest(used, storeyOf, byHeight, shift, floorOf, result);
    result.levels = drafts
      .map(({ storey, ...level }) => ({ ...level, rest: rests.get(storey.id) }))
      .filter(({ walls: list, rooms, rest }) => list.length + rooms.length > 0 || rest);
    if (result.levels.length === 0) throw new ExchangeError('empty');
    return result;
  }

  /** Lagepläne zählen vom Nullpunkt des Landes. Hier beginnt das Gebäude in der Nähe der Null. */
  private shiftOf(shapes: readonly Triangles[]): Vec2 {
    const points = shapes.flatMap(({ points: list }) => list);
    if (points.length === 0) return [0, 0];
    const low = (axis: 0 | 1) =>
      points.reduce((least, point) => Math.min(least, point[axis]), Infinity);
    const [x, y] = [low(0), low(1)];
    if (Math.abs(x) < FAR && Math.abs(y) < FAR) return [0, 0];
    return [Math.floor(x / 1000) * 1000, Math.floor(y / 1000) * 1000];
  }

  private openingIn(
    { start, end, thickness }: BuildingWall,
    shape: Triangles,
    flat: (shape: Triangles) => Vec2[],
    floor: number,
    kind: 'door' | 'window' | 'passage',
  ): BuildingWall['openings'][number] | undefined {
    if (shape.points.length === 0) return undefined;
    const along = vec.unit(vec.minus(end, start));
    const size = vec.distance(start, end);
    const local = flat(shape).map((point): Vec2 => {
      const [x, y] = vec.minus(point, start);
      return [x * along[0] + y * along[1], y * along[0] - x * along[1]];
    });
    const range = (values: number[]): [number, number] => [
      values.reduce((a, b) => Math.min(a, b)),
      values.reduce((a, b) => Math.max(a, b)),
    ];
    const [from, to] = range(local.map(([x]) => x));
    const [near, far] = range(local.map(([, y]) => y));
    const [bottom, top] = range(shape.points.map(([, , z]) => z - floor));
    // Eine Nische geht nicht durch die ganze Wand.
    const through = Math.min(far, thickness / 2) - Math.max(near, -thickness / 2);
    const [left, right] = [Math.max(0, from), Math.min(size, to)];
    const sill = Math.max(0, round(bottom));
    if (through < thickness * 0.8 || right - left < 50 || top - sill < 50) return undefined;
    return {
      kind,
      offset: round(left),
      width: round(right - left),
      height: round(top - sill),
      // Ein paar Millimeter Schwelle sind keine Brüstung.
      sill: kind !== 'window' && sill < 50 ? 0 : sill,
    };
  }

  /**
   * Die Angabe gilt mit Blick in Richtung der Y-Achse der Tür, und dorthin schlägt sie auf. Türen,
   * die schieben, falten oder rollen, haben hier keinen Anschlag.
   */
  private swingOf(
    door: number,
    type: number | undefined,
    { start, end }: BuildingWall,
  ): { hinge: 'start' | 'end'; opensTo: 'left' | 'right' } | undefined {
    const line = this.line(door);
    const named = [line, ...(type === undefined ? [] : [this.line(type)])]
      .map(({ OperationType }) => String(valueOf(OperationType) ?? ''))
      .find((value) => value !== '' && value !== 'NOTDEFINED');
    if (named !== undefined && /SLIDING|FOLDING|ROLL|REVOLV|LIFT|FIXED/.test(named))
      return undefined;
    const placement = refOf(line.ObjectPlacement);
    const [along, y] = [vec.minus(end, start), this.axisY(placement)];
    const left = y === undefined || along[0] * y[1] - along[1] * y[0] >= 0;
    const hingedLeft = !named?.includes('RIGHT');
    return { hinge: hingedLeft === left ? 'start' : 'end', opensTo: left ? 'left' : 'right' };
  }

  /** Richtung der Y-Achse im Plan. */
  private axisY(placement: number | undefined): Vec2 | undefined {
    if (placement === undefined) return undefined;
    const m = this.api.GetWorldTransformMatrix(this.model, placement);
    // Anders als bei den Formen zeigt hier Z nach oben.
    const y: Vec2 = [m[4]!, m[5]!];
    return Math.hypot(...y) > 1e-9 ? y : undefined;
  }

  /** Ein Punkt, der sicher im Raum liegt: die Mitte des größten Dreiecks am Boden. */
  private pointIn({ points, parts }: Triangles): Vec2 | undefined {
    if (points.length === 0) return undefined;
    const floor = points.reduce((low, [, , z]) => Math.min(low, z), Infinity);
    let best: { area: number; at: Vec2 } | undefined;
    for (const { indices } of parts)
      for (let i = 0; i + 2 < indices.length; i += 3) {
        const [a, b, c] = [0, 1, 2].map((k) => points[indices[i + k]!]!) as [
          Point3,
          Point3,
          Point3,
        ];
        if ([a, b, c].some(([, , z]) => z - floor > 50)) continue;
        const area = Math.abs((b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0])) / 2;
        if (area > (best?.area ?? 1))
          best = { area, at: [(a[0] + b[0] + c[0]) / 3, (a[1] + b[1] + c[1]) / 3] };
      }
    return best?.at;
  }

  private rest(
    used: ReadonlySet<number>,
    storeyOf: (id: number) => number | undefined,
    byHeight: (z: number) => number,
    shift: Vec2,
    floorOf: ReadonlyMap<number, number>,
    result: IfcBuilding,
  ): Map<number, IfcBuilding['levels'][number]['rest']> {
    const silent = new Set(
      [IFCOPENINGELEMENT, IFCVIRTUALELEMENT, IFCANNOTATION].flatMap((type) => this.ids(type)),
    );
    const surfaces = new Set([IFCSLAB, IFCROOF, IFCCOVERING].flatMap((type) => this.ids(type)));
    const groups = new Map<number, { meshes: RawMesh[]; count: number }>();
    for (const id of this.ids(IFCELEMENT)) {
      if (used.has(id) || silent.has(id)) continue;
      const { points, parts } = this.triangles(id);
      if (points.length === 0) continue;
      if (surfaces.has(id)) {
        result.ignored += 1;
        continue;
      }
      const bottom = points.reduce((low, [, , z]) => Math.min(low, z), Infinity);
      const storey = storeyOf(id) ?? byHeight(bottom);
      const group = groups.get(storey) ?? { meshes: [], count: 0 };
      groups.set(storey, group);
      group.count += 1;
      const floor = floorOf.get(storey) ?? 0;
      const name = textOf(this.line(id).Name) || 'Teil';
      for (const { indices, color } of parts) {
        // Jedes Netz bekommt nur seine eigenen Ecken.
        const own = new Map<number, number>();
        const positions: number[] = [];
        const local = indices.map((index) => {
          const seen = own.get(index);
          if (seen !== undefined) return seen;
          const [x, y, z] = points[index]!;
          positions.push(x - shift[0], y - shift[1], z - floor);
          own.set(index, own.size);
          return own.size - 1;
        });
        if (local.length > 0)
          group.meshes.push({
            name,
            positions: new Float32Array(positions),
            indices: new Uint32Array(local),
            color,
          });
      }
    }
    return new Map(
      [...groups].map(([storey, { meshes, count }]) => {
        const { min, max } = boundsOfMeshes(meshes);
        const size = max.map((value, axis) => Math.max(1, round(value - min[axis]!))) as Point3;
        return [storey, { meshes, count, origin: min.map(round) as Point3, size }];
      }),
    );
  }
}
