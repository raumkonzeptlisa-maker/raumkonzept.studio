import { fitMesh, type Mesh } from '../space/mesh';
import { turnOf } from '../space/plan';
import { current } from 'immer';
import { analyzeWalls } from '../space/analyze';
import { moveCorners, rounded, slideWall, type Axis } from '../space/edit';
import { adoptRegions, regionAt, wallsOf } from '../space/plan';
import type { Vec2 } from '../space/vec';
import type { CuttingSettings } from '../cutting';
import { cuttingSchema, lightingSchema } from './schema';
import type {
  Board,
  BodyLight,
  Presentation,
  CatalogPin,
  CatalogRef,
  Client,
  Definition,
  Dimension,
  LayerSettings,
  Level,
  Light,
  Lighting,
  Material,
  Opening,
  Placement,
  PlanLayer,
  Point3,
  Product,
  Project,
  ProjectDocument,
  Room,
  TableName,
  Underlay,
  View,
  Wall,
} from './schema';

/** Alles, was ein Kundenverzeichnis über einen Kunden weiß, samt dessen Herkunft. */
export type ClientData = Omit<Client, 'id' | 'type' | 'createdAt' | 'updatedAt'>;

type Data<T> = Omit<T, 'id' | 'type' | 'createdAt' | 'updatedAt'>;
export type OpeningData = Data<Opening>;
export type DimensionData = Data<Dimension>;
export type ViewData = Data<View>;
export type MaterialData = Data<Material>;
export type LightData = Data<Light>;
export type ProductData = Data<Product>;
export type BoardData = Data<Board>;
export type PresentationData = Data<Presentation>;
export type UnderlayData = Data<Underlay>;
type DataOf<T> = T extends unknown ? Data<T> : never;
/** Ein Körper ohne Kennung: Quader oder Modell aus einer Datei. */
export type DefinitionData = DataOf<Definition>;

/** Programmfunktion, ohne die ein Projekt mit Wänden nur zum Lesen geöffnet wird. */
export const FLOOR_PLAN = 'floor-plan';
/** Ebenso für Körper und Ansichten. */
export const BODIES = 'bodies';
/** Ebenso für Artikel und Moodboards. */
export const PRODUCTS = 'products';
export const BOARDS = 'boards';
/** Ebenso für Präsentationen. */
export const PRESENTATIONS = 'presentations';
/** Ebenso für Vorlagen zum Nachzeichnen. */
export const UNDERLAYS = 'underlays';
/** Ebenso für Stoffe an Modellen, runde Möbelteile und Leuchten mit Artikel. */
export const FURNISHING = 'furnishing';

/** `null` entfernt ein freiwilliges Feld. Nicht genannte Felder bleiben, wie sie sind. */
export type Command =
  | {
      type: 'updateProject';
      changes: {
        number?: string;
        title?: string;
        status?: Project['status'];
        priceDate?: string | null;
        notes?: string | null;
      };
    }
  /** Legt den Kunden des Projekts fest. Ein anderer Kunde wird damit vollständig ersetzt. */
  | { type: 'setClient'; id: string; client: ClientData }
  | { type: 'removeClient' }
  | { type: 'addLevel'; id: string; name: string; elevation: number; height: number }
  | {
      type: 'updateLevel';
      id: string;
      changes: { name?: string; elevation?: number; height?: number };
    }
  | { type: 'removeLevel'; id: string }
  | {
      type: 'addRoom';
      id: string;
      levelId: string;
      name: string;
      number?: string;
      notes?: string;
      /** Ein Punkt in der umschlossenen Fläche. Ohne ihn ist der Raum nur ein Eintrag. */
      at?: Vec2;
    }
  | {
      type: 'updateRoom';
      id: string;
      changes: {
        name?: string;
        levelId?: string;
        number?: string | null;
        notes?: string | null;
        floorMaterialId?: string | null;
        /** Ordnet den Raum der Fläche an diesem Punkt zu. `null` löst ihn davon. */
        at?: Vec2 | null;
      };
    }
  | { type: 'removeRoom'; id: string }
  | {
      type: 'addWalls';
      levelId: string;
      walls: { id: string; start: Vec2; end: Vec2; thickness: number; height?: number }[];
      /** Legt im selben Schritt den Raum an, den die Wände umschließen. */
      room?: { id: string; name: string; number?: string; at: Vec2 };
    }
  | {
      type: 'updateWalls';
      ids: string[];
      changes: { thickness?: number; height?: number | null; materialId?: string | null };
    }
  /** Quer zur Achse, nach links positiv. Angeschlossene Wände gehen mit. */
  | { type: 'moveWall'; id: string; distance: number }
  | { type: 'moveCorner'; levelId: string; from: Vec2; to: Vec2 }
  /** Türen und Fenster darin verschwinden mit. */
  | { type: 'removeWalls'; ids: string[] }
  | { type: 'addOpening'; id: string; opening: OpeningData }
  | { type: 'updateOpening'; id: string; changes: Partial<OpeningData> }
  | { type: 'removeOpening'; id: string }
  | { type: 'addDimension'; id: string; dimension: DimensionData }
  | { type: 'updateDimension'; id: string; changes: Partial<DimensionData> }
  | { type: 'removeDimension'; id: string }
  | { type: 'setLayer'; layer: PlanLayer; changes: Partial<LayerSettings> }
  | {
      type: 'placeProduct';
      id: string;
      levelId: string;
      product: CatalogRef;
      /** Prüfsumme der Produktrevision, damit das Projekt reproduzierbar bleibt. */
      hash: string;
      position: Point3;
      rotation?: number;
      config?: Placement['config'];
    }
  | {
      type: 'updatePlacement';
      id: string;
      changes: {
        name?: string | null;
        levelId?: string;
        position?: Point3;
        rotation?: number;
        config?: Placement['config'];
      };
    }
  | { type: 'removePlacement'; id: string }
  /** Legt einen Körper an und stellt ihn auf. */
  | {
      type: 'addBody';
      id: string;
      definitionId: string;
      definition: DefinitionData;
      levelId: string;
      position: Point3;
      rotation: number;
      /** Der Artikel dazu, falls er noch nicht im Projekt ist. */
      product?: { id: string; data: ProductData };
    }
  /** Stellt denselben Körper noch einmal auf. Änderungen an ihm gelten dann für beide. */
  | { type: 'repeatBody'; id: string; placementId: string; position: Point3 }
  | {
      type: 'updateDefinition';
      id: string;
      changes: {
        name?: string;
        size?: Point3;
        color?: string;
        materialId?: string | null;
        productId?: string | null;
        /** Nur die genannten Parameter ändern sich. */
        parameters?: Record<string, number | string>;
        /** Material je Platz. `null` nimmt es wieder weg. */
        materials?: Record<string, string | null>;
        /** Nur Modelle: Farbe je Teil. `null` nimmt sie wieder weg. */
        colors?: Record<string, string | null>;
        light?: BodyLight | null;
      };
      /** Der neue Artikel, falls er noch nicht im Projekt ist. */
      product?: { id: string; data: ProductData };
    }
  /** Der aufgestellte Körper bekommt eine eigene Beschreibung und lässt sich allein ändern. */
  | { type: 'separateBody'; placementId: string; definitionId: string }
  /** Neue Form eines Quaders oder freien Körpers. Überall, wo er steht, bleibt der Rest am Ort. */
  | { type: 'reshape'; id: string; points: Point3[]; faces: number[][][] }
  | {
      type: 'addMaterial';
      id: string;
      material: MaterialData;
      product?: { id: string; data: ProductData };
    }
  | {
      type: 'updateMaterial';
      id: string;
      changes: Partial<Omit<MaterialData, 'image'>> & { image?: Material['image'] | null };
    }
  | { type: 'removeMaterial'; id: string }
  /** Neuere Fassung aus der Bibliothek. Körper mit diesem Artikel übernehmen Namen und Maße. */
  | { type: 'updateProduct'; id: string; product: ProductData; size?: Point3 }
  | { type: 'addBoard'; id: string; board: BoardData }
  | {
      type: 'updateBoard';
      id: string;
      changes: Partial<BoardData>;
      product?: { id: string; data: ProductData };
    }
  | { type: 'removeBoard'; id: string }
  | { type: 'addPresentation'; id: string; presentation: PresentationData }
  | { type: 'updatePresentation'; id: string; changes: Partial<PresentationData> }
  | { type: 'removePresentation'; id: string }
  | { type: 'setCutting'; cutting: CuttingSettings }
  | { type: 'addLight'; id: string; light: LightData }
  | {
      type: 'updateLight';
      id: string;
      changes: Partial<Omit<LightData, 'productId'>> & { productId?: string | null };
      product?: { id: string; data: ProductData };
    }
  | { type: 'removeLight'; id: string }
  | { type: 'setLighting'; lighting: Lighting }
  | { type: 'addView'; id: string; view: ViewData }
  | {
      type: 'updateView';
      id: string;
      changes: { name?: string; camera?: View['camera']; cut?: View['cut'] | null };
    }
  | { type: 'removeView'; id: string }
  | { type: 'addUnderlay'; id: string; underlay: UnderlayData }
  | { type: 'updateUnderlay'; id: string; changes: Partial<UnderlayData> }
  | { type: 'removeUnderlay'; id: string }
  /** Mehrere Befehle als ein Schritt, zum Beispiel ein eingelesenes Gebäude. */
  | { type: 'together'; commands: Command[] };

export type CommandErrorCode =
  | 'exists'
  | 'not-found'
  | 'in-use'
  | 'missing-reference'
  | 'invalid'
  | 'hash-conflict'
  /** An dieser Stelle umschließen Wände keine Fläche. */
  | 'no-region'
  /** Die Fläche gehört schon zu einem anderen Raum. */
  | 'region-taken'
  /** Eine Formel des Möbels geht nicht auf. Der Grund steht in `cause`. */
  | 'formula'
  /** Der Körper wäre offen oder leer. */
  | 'shape';

/** Der Befehl wurde abgelehnt, das Dokument ist unverändert. `code` ist der Textschlüssel. */
export class CommandError extends Error {
  override name = 'CommandError';
  constructor(
    readonly code: CommandErrorCode,
    detail: string,
    options?: { cause: unknown },
  ) {
    super(`${code}: ${detail}`, options);
  }
}

/** Die geänderten Objekte. Leer, wenn der Befehl nichts geändert hat. */
export type Touched = { table: TableName; id: string }[];

/** Ändert den Entwurf. Die Prüfung des Ergebnisses übernimmt `execute`. */
export function apply(draft: ProjectDocument, command: Command, at: string): Touched {
  const {
    projects,
    clients,
    levels,
    rooms,
    walls,
    openings,
    dimensions,
    materials,
    lights,
    boards,
    presentations,
    underlays,
    definitions,
    placements,
    views,
  } = draft.entities;
  switch (command.type) {
    case 'updateProject': {
      const { status } = command.changes;
      const before = get(projects, draft.projectId).status;
      const changes = {
        ...command.changes,
        ...(status !== undefined &&
          status !== before && {
            statusBeforeArchive: status === 'archived' ? before : null,
          }),
      };
      return update('projects', projects, draft.projectId, changes, at);
    }

    case 'setClient': {
      const { id, client } = command;
      const previous = get(projects, draft.projectId).clientId;
      if (previous === id) {
        const cleared = Object.fromEntries(OPTIONAL_CLIENT_FIELDS.map((field) => [field, null]));
        return update('clients', clients, id, { ...cleared, ...client }, at);
      }
      add(clients, { ...client, id, type: 'client', createdAt: at, updatedAt: at });
      const touched = update('projects', projects, draft.projectId, { clientId: id }, at);
      // Die Daten des bisherigen Kunden dürfen nicht unsichtbar im Projekt bleiben.
      if (previous !== undefined) touched.push(...remove('clients', clients, previous));
      return [{ table: 'clients', id }, ...touched];
    }
    case 'removeClient': {
      const { clientId } = get(projects, draft.projectId);
      if (clientId === undefined) return [];
      const touched = update('projects', projects, draft.projectId, { clientId: null }, at);
      return [...touched, ...remove('clients', clients, clientId)];
    }

    case 'addLevel': {
      const { id, name, elevation, height } = command;
      add(levels, { id, type: 'level', name, elevation, height, createdAt: at, updatedAt: at });
      return [{ table: 'levels', id }];
    }
    case 'updateLevel':
      return update('levels', levels, command.id, command.changes, at);

    case 'removeLevel':
      return remove('levels', levels, command.id);

    case 'addRoom': {
      const { id, levelId, name, number, notes, at: point } = command;
      add(rooms, {
        id,
        type: 'room',
        levelId,
        name,
        ...(number !== undefined && { number }),
        ...(notes !== undefined && { notes }),
        ...(point && { sides: sidesAt(draft, levelId, point, id) }),
        createdAt: at,
        updatedAt: at,
      });
      return [{ table: 'rooms', id }];
    }
    case 'updateRoom': {
      const { at: point, ...fields } = command.changes;
      const levelId = fields.levelId ?? get(rooms, command.id).levelId;
      // Auf einem anderen Geschoss stehen andere Wände.
      const moved = levelId !== get(rooms, command.id).levelId;
      const sides = point ? sidesAt(draft, levelId, point, command.id) : undefined;
      const detached = point === null || (moved && !point);
      return update('rooms', rooms, command.id, { ...fields, sides: detached ? null : sides }, at);
    }

    case 'removeRoom':
      return remove('rooms', rooms, command.id);

    case 'addWalls': {
      const { levelId, room } = command;
      const touched: Touched = [];
      for (const { id, start, end, thickness, height } of command.walls) {
        add(walls, {
          id,
          type: 'wall',
          levelId,
          start: rounded(start),
          end: rounded(end),
          thickness,
          ...(height !== undefined && { height }),
          createdAt: at,
          updatedAt: at,
        });
        touched.push({ table: 'walls', id });
      }
      if (touched.length === 0) return [];
      requireFeature(draft, FLOOR_PLAN);
      touched.push(...adoptRooms(draft, levelId, at));
      if (room) {
        const { at: point, ...rest } = room;
        touched.push(...apply(draft, { type: 'addRoom', levelId, ...rest, at: point }, at));
      }
      return touched;
    }
    case 'updateWalls':
      return command.ids.flatMap((id) => update('walls', walls, id, command.changes, at));

    case 'moveWall': {
      const { levelId } = get(walls, command.id);
      const others = wallsOf(current(draft.entities), levelId);
      return moveWalls(draft, levelId, slideWall(others, command.id, command.distance), at);
    }
    case 'moveCorner': {
      const { levelId, from, to } = command;
      const others = wallsOf(current(draft.entities), levelId);
      return moveWalls(draft, levelId, moveCorners(others, [{ from, to }]), at);
    }
    case 'removeWalls': {
      const ids = new Set(command.ids);
      const inside = Object.values(openings).filter(({ wallId }) => ids.has(wallId));
      return [
        ...inside.flatMap(({ id }) => remove('openings', openings, id)),
        ...[...ids].flatMap((id) => remove('walls', walls, id)),
      ];
    }

    case 'addOpening': {
      const { id, opening } = command;
      add(openings, { ...opening, id, type: 'opening', createdAt: at, updatedAt: at });
      return [{ table: 'openings', id }];
    }
    case 'updateOpening':
      return update('openings', openings, command.id, command.changes, at);
    case 'removeOpening':
      return remove('openings', openings, command.id);

    case 'addDimension': {
      const { id, dimension } = command;
      add(dimensions, { ...dimension, id, type: 'dimension', createdAt: at, updatedAt: at });
      return [{ table: 'dimensions', id }];
    }
    case 'updateDimension':
      return update('dimensions', dimensions, command.id, command.changes, at);
    case 'removeDimension':
      return remove('dimensions', dimensions, command.id);

    case 'addLight': {
      requireFeature(draft, BODIES);
      const { id, light } = command;
      if (light.productId) requireFeature(draft, FURNISHING);
      add(lights, { ...light, id, type: 'light', createdAt: at, updatedAt: at });
      return [{ table: 'lights', id }];
    }
    case 'updateLight': {
      const before = get(lights, command.id).productId;
      const extra = addProduct(draft, command.product, at);
      const touched = update('lights', lights, command.id, command.changes, at);
      if (get(lights, command.id).productId) requireFeature(draft, FURNISHING);
      return [...extra, ...touched, ...dropProduct(draft, before)];
    }
    case 'removeLight': {
      const { productId } = get(lights, command.id);
      return [...remove('lights', lights, command.id), ...dropProduct(draft, productId)];
    }
    case 'setLighting': {
      const { settings, projectId } = draft;
      if (sameValue(settings.lighting, command.lighting)) return [];
      const lighting = lightingSchema.safeParse(command.lighting);
      if (!lighting.success) throw new CommandError('invalid', 'lighting');
      requireFeature(draft, BODIES);
      settings.lighting = lighting.data;
      return [{ table: 'projects', id: projectId }];
    }

    case 'setCutting': {
      const { settings, projectId } = draft;
      if (sameValue(settings.cutting, command.cutting)) return [];
      const cutting = cuttingSchema.safeParse(command.cutting);
      if (!cutting.success) throw new CommandError('invalid', 'cutting');
      settings.cutting = cutting.data;
      return [{ table: 'projects', id: projectId }];
    }

    case 'setLayer': {
      const { settings, projectId } = draft;
      const before = settings.layers?.[command.layer] ?? { hidden: false, locked: false };
      const after = { ...before, ...command.changes };
      if (sameValue(before, after)) return [];
      settings.layers = { ...settings.layers, [command.layer]: after };
      return [{ table: 'projects', id: projectId }];
    }

    case 'placeProduct': {
      const { id, levelId, product, hash, position, rotation = 0, config = {} } = command;
      add(placements, {
        id,
        type: 'placement',
        levelId,
        ref: { ...product },
        transform: { position: [...position], rotation },
        config: { ...config },
        createdAt: at,
        updatedAt: at,
      });
      pinProduct(draft, { kind: 'product', ...product, hash });
      return [{ table: 'placements', id }];
    }
    case 'updatePlacement': {
      const { position, rotation, ...fields } = command.changes;
      const { transform } = get(placements, command.id);
      const changes = {
        ...fields,
        transform: {
          ...transform,
          position: position ?? transform.position,
          rotation: rotation ?? transform.rotation,
        },
      };
      return update('placements', placements, command.id, changes, at);
    }
    case 'removePlacement': {
      const { ref } = get(placements, command.id);
      const touched = remove('placements', placements, command.id);
      // Der letzte aufgestellte Körper nimmt seine Beschreibung mit.
      if (!('definitionId' in ref) || placedBodies(draft, ref.definitionId).length > 0)
        return touched;
      const gone = definitions[ref.definitionId];
      const productId = gone && 'productId' in gone ? gone.productId : undefined;
      return [
        ...touched,
        ...remove('definitions', definitions, ref.definitionId),
        ...dropProduct(draft, productId),
      ];
    }

    case 'addBody': {
      const { id, definitionId, definition, levelId, position, rotation } = command;
      requireFeature(draft, BODIES);
      const times = { createdAt: at, updatedAt: at };
      const extra = addProduct(draft, command.product, at);
      add(definitions, { ...definition, id: definitionId, type: 'definition', ...times });
      if (isFurnishing(definition)) requireFeature(draft, FURNISHING);
      add(placements, {
        id,
        type: 'placement',
        levelId,
        ref: { definitionId },
        transform: { position: [...position], rotation },
        config: {},
        ...times,
      });
      return [...extra, { table: 'definitions', id: definitionId }, { table: 'placements', id }];
    }
    case 'repeatBody': {
      const { id, placementId, position } = command;
      const { name, levelId, ref, transform, config } =
        current(draft).entities.placements[get(placements, placementId).id]!;
      add(placements, {
        id,
        type: 'placement',
        ...(name !== undefined && { name }),
        levelId,
        ref,
        transform: { ...transform, position },
        config,
        createdAt: at,
        updatedAt: at,
      });
      return [{ table: 'placements', id }];
    }
    case 'updateDefinition': {
      const old = get(definitions, command.id);
      const before = 'productId' in old ? old.productId : undefined;
      if (command.changes.productId && old.kind === 'mesh')
        throw new CommandError('invalid', 'productId');
      const extra = addProduct(draft, command.product, at);
      const touched = updateDefinition(draft, command.id, command.changes, at);
      return [...extra, ...touched, ...dropProduct(draft, before)];
    }
    case 'separateBody': {
      const { placementId, definitionId } = command;
      const { ref } = get(placements, placementId);
      if (!('definitionId' in ref)) throw new CommandError('invalid', 'ref');
      const copy = current(draft).entities.definitions[ref.definitionId]!;
      add(definitions, { ...copy, id: definitionId, createdAt: at, updatedAt: at });
      return [
        { table: 'definitions', id: definitionId },
        ...update('placements', placements, placementId, { ref: { definitionId } }, at),
      ];
    }
    case 'reshape':
      return reshape(draft, command.id, command, at);

    case 'addMaterial': {
      requireFeature(draft, BODIES);
      const { id, material } = command;
      const extra = addProduct(draft, command.product, at);
      add(materials, { ...material, id, type: 'material', createdAt: at, updatedAt: at });
      return [...extra, { table: 'materials', id }];
    }
    case 'updateMaterial':
      return update('materials', materials, command.id, command.changes, at);
    case 'removeMaterial':
      return removeMaterial(draft, command.id, at);

    case 'updateProduct': {
      const { id, product, size } = command;
      const { products } = draft.entities;
      const before = get(products, id).name;
      const changed = update(
        'products',
        products,
        id,
        {
          variantId: null,
          salesPrice: null,
          orgId: null,
          ...product,
        },
        at,
      );
      const { name } = product;
      for (const definition of Object.values(definitions))
        if ('productId' in definition && definition.productId === id)
          changed.push(
            ...updateDefinition(
              draft,
              definition.id,
              {
                ...(definition.name === before && { name }),
                ...(size && definition.kind !== 'furniture' && { size }),
              },
              at,
            ),
          );
      return changed;
    }

    case 'addBoard':
      requireFeature(draft, BOARDS);
      add(boards, {
        ...command.board,
        id: command.id,
        type: 'board',
        createdAt: at,
        updatedAt: at,
      });
      return [{ table: 'boards', id: command.id }];
    case 'updateBoard': {
      const before = new Set(productsOn(get(boards, command.id)));
      const extra = addProduct(draft, command.product, at);
      const touched = update('boards', boards, command.id, command.changes, at);
      for (const id of productsOn(get(boards, command.id))) before.delete(id);
      return [...extra, ...touched, ...[...before].flatMap((id) => dropProduct(draft, id))];
    }
    case 'removeBoard': {
      const used = productsOn(get(boards, command.id));
      // Eine Seite ohne ihr Moodboard wäre leer, also geht sie mit.
      const shown = Object.values(presentations).flatMap(({ id, items }) =>
        items.some(({ boardId }) => boardId === command.id)
          ? update(
              'presentations',
              presentations,
              id,
              { items: items.filter(({ boardId }) => boardId !== command.id) },
              at,
            )
          : [],
      );
      const touched = [...shown, ...remove('boards', boards, command.id)];
      return [...touched, ...[...new Set(used)].flatMap((id) => dropProduct(draft, id))];
    }

    case 'addPresentation':
      requireFeature(draft, PRESENTATIONS);
      add(presentations, {
        ...command.presentation,
        id: command.id,
        type: 'presentation',
        createdAt: at,
        updatedAt: at,
      });
      return [{ table: 'presentations', id: command.id }];
    case 'updatePresentation':
      return update('presentations', presentations, command.id, command.changes, at);
    case 'removePresentation':
      return remove('presentations', presentations, command.id);

    case 'addView':
      requireFeature(draft, BODIES);
      add(views, { ...command.view, id: command.id, type: 'view', createdAt: at, updatedAt: at });
      return [{ table: 'views', id: command.id }];
    case 'updateView':
      return update('views', views, command.id, command.changes, at);
    case 'removeView':
      return remove('views', views, command.id);

    case 'addUnderlay':
      requireFeature(draft, UNDERLAYS);
      add(underlays, {
        ...command.underlay,
        id: command.id,
        type: 'underlay',
        createdAt: at,
        updatedAt: at,
      });
      return [{ table: 'underlays', id: command.id }];
    case 'updateUnderlay':
      return update('underlays', underlays, command.id, command.changes, at);
    case 'removeUnderlay':
      return remove('underlays', underlays, command.id);

    case 'together': {
      const touched = new Map<string, Touched[number]>();
      for (const inner of command.commands)
        for (const entry of apply(draft, inner, at))
          touched.set(`${entry.table}:${entry.id}`, entry);
      return [...touched.values()];
    }
  }
}

function updateDefinition(
  draft: ProjectDocument,
  id: string,
  {
    parameters,
    materials,
    colors,
    ...changes
  }: Extract<Command, { type: 'updateDefinition' }>['changes'],
  at: string,
): Touched {
  const definition = current(draft).entities.definitions[get(draft.entities.definitions, id).id]!;
  const more: Record<string, unknown> = {};
  if (parameters && definition.kind === 'furniture') {
    const own = { ...definition.parameters };
    for (const [name, value] of Object.entries(parameters)) {
      if (!Object.hasOwn(own, name)) throw new CommandError('not-found', name);
      own[name] = { ...own[name]!, value };
    }
    more.parameters = own;
  }
  if (materials && (definition.kind === 'furniture' || definition.kind === 'model'))
    more.materials = merged(definition.materials, materials);
  if (colors && definition.kind === 'model') more.colors = merged(definition.colors, colors);
  if (changes.size && !changes.light && 'light' in definition && definition.light) {
    const factor = changes.size[2] / definition.size[2];
    more.light = { ...definition.light, height: definition.light.height * factor };
  }
  if (changes.size && definition.kind === 'mesh') {
    const factor = changes.size.map((value, axis) => value / definition.size[axis]!);
    more.points = definition.points.map((point) => point.map((value, i) => value * factor[i]!));
  }
  const touched = update(
    'definitions',
    draft.entities.definitions,
    id,
    { ...changes, ...more },
    at,
  );
  if (touched.length > 0 && isFurnishing(current(draft).entities.definitions[id]!))
    requireFeature(draft, FURNISHING);
  return touched;
}

/** Alte und neue Zuordnungen zusammen. `null` heißt: keine übrig. */
function merged(old: Record<string, string> | undefined, next: Record<string, string | null>) {
  const entries = Object.entries({ ...old, ...next }).filter(([, value]) => value !== null);
  return entries.length > 0 ? Object.fromEntries(entries) : null;
}

/** Ob ein älteres Programm an diesem Körper etwas übersehen würde. */
function isFurnishing(definition: DefinitionData): boolean {
  if ('light' in definition && definition.light) return true;
  if (definition.kind === 'model') return Boolean(definition.materials ?? definition.colors);
  if (definition.kind !== 'furniture') return false;
  return (
    definition.productId !== undefined ||
    definition.rules.some(
      ({ shape, hole, board, drawn }) => shape ?? hole ?? drawn ?? board === false,
    )
  );
}

function reshape(draft: ProjectDocument, id: string, { points, faces }: Mesh, at: string): Touched {
  const { definitions, placements } = draft.entities;
  const old = current(draft).entities.definitions[get(definitions, id).id]!;
  if (old.kind !== 'box' && old.kind !== 'mesh') throw new CommandError('invalid', 'kind');
  const used = new Set(faces.flat(2));
  if ([...used].some((index) => !points[index])) throw new CommandError('shape', 'points');
  const { mesh, offset, size } = fitMesh({ points, faces });
  definitions[id] = { ...old, kind: 'mesh', size, ...mesh, updatedAt: at };
  // Der Ort zählt ab der Mitte der Grundfläche. Die wandert mit, wenn der Körper wächst.
  const x = offset[0] + (size[0] - old.size[0]) / 2;
  const y = offset[1] + (size[1] - old.size[1]) / 2;
  const moved = placedBodies(draft, id).flatMap((placement) => {
    const { position, rotation } = placement.transform;
    const [cos, sin] = turnOf(rotation);
    const next: Point3 = [
      position[0] + x * cos - y * sin,
      position[1] + x * sin + y * cos,
      position[2] + offset[2],
    ];
    if (next.every((value, axis) => value === position[axis])) return [];
    placements[placement.id]!.transform.position = next;
    placements[placement.id]!.updatedAt = at;
    return [{ table: 'placements' as const, id: placement.id }];
  });
  return [{ table: 'definitions', id }, ...moved];
}

/** Wo das Material verwendet war, gilt wieder die neutrale Farbe. */
function removeMaterial(draft: ProjectDocument, id: string, at: string): Touched {
  const { walls, rooms, definitions, materials } = draft.entities;
  const { productId } = get(materials, id);
  const touched = remove('materials', materials, id);
  for (const wall of Object.values(walls))
    if (wall.materialId === id)
      touched.push(...update('walls', walls, wall.id, { materialId: null }, at));
  for (const room of Object.values(rooms))
    if (room.floorMaterialId === id)
      touched.push(...update('rooms', rooms, room.id, { floorMaterialId: null }, at));
  for (const definition of Object.values(definitions)) {
    if ('materialId' in definition && definition.materialId === id)
      touched.push(...updateDefinition(draft, definition.id, { materialId: null }, at));
    if (definition.kind !== 'furniture' && definition.kind !== 'model') continue;
    const used = Object.entries(definition.materials ?? {}).filter(([, own]) => own === id);
    if (used.length === 0) continue;
    const cleared = Object.fromEntries(used.map(([slot]) => [slot, null]));
    touched.push(...updateDefinition(draft, definition.id, { materials: cleared }, at));
  }
  return [...touched, ...dropProduct(draft, productId)];
}

const productsOn = (board: Board) =>
  board.items.flatMap(({ productId }) => (productId ? [productId] : []));

function addProduct(
  draft: ProjectDocument,
  product: { id: string; data: ProductData } | undefined,
  at: string,
): Touched {
  if (!product) return [];
  requireFeature(draft, PRODUCTS);
  const { id, data } = product;
  add(draft.entities.products, { ...data, id, type: 'product', createdAt: at, updatedAt: at });
  return [{ table: 'products', id }];
}

/** Ein Artikel ohne Verwendung bleibt nicht unsichtbar im Projekt zurück. */
function dropProduct(draft: ProjectDocument, id: string | undefined): Touched {
  const { products, materials, definitions, boards, lights } = draft.entities;
  if (id === undefined || !products[id]) return [];
  const used =
    Object.values(materials).some((material) => material.productId === id) ||
    Object.values(lights).some((light) => light.productId === id) ||
    Object.values(definitions).some((one) => 'productId' in one && one.productId === id) ||
    Object.values(boards).some((board) => productsOn(board).includes(id));
  return used ? [] : remove('products', products, id);
}

const placedBodies = (draft: ProjectDocument, definitionId: string) =>
  Object.values(draft.entities.placements).filter(
    ({ ref }) => 'definitionId' in ref && ref.definitionId === definitionId,
  );

function requireFeature(draft: ProjectDocument, feature: string): void {
  if (!draft.requiredFeatures.includes(feature)) draft.requiredFeatures.push(feature);
}

const regionsOf = (draft: ProjectDocument, levelId: string) =>
  analyzeWalls(wallsOf(current(draft.entities), levelId), []).regions;

function sidesAt(draft: ProjectDocument, levelId: string, point: Vec2, roomId: string) {
  const regions = regionsOf(draft, levelId);
  const region = regionAt(regions, point);
  if (!region) throw new CommandError('no-region', point.join());
  const own = new Set(region.sides.map(({ wallId, side }) => `${wallId}:${side}`));
  for (const { id, sides } of Object.values(draft.entities.rooms)) {
    if (id === roomId || sides?.length !== own.size) continue;
    if (sides.every(({ wallId, side }) => own.has(`${wallId}:${side}`)))
      throw new CommandError('region-taken', id);
  }
  return region.sides;
}

function adoptRooms(draft: ProjectDocument, levelId: string, at: string): Touched {
  const { rooms } = draft.entities;
  const own = Object.values(current(draft.entities).rooms).filter(
    (room) => room.levelId === levelId && room.sides,
  );
  if (own.length === 0) return [];
  return adoptRegions(regionsOf(draft, levelId), own).flatMap(({ id, sides }) =>
    update('rooms', rooms, id, { sides }, at),
  );
}

function moveWalls(
  draft: ProjectDocument,
  levelId: string,
  axes: Map<string, Axis>,
  at: string,
): Touched {
  const touched = [...axes].flatMap(([id, axis]) =>
    update('walls', draft.entities.walls, id, axis, at),
  );
  return touched.length === 0 ? [] : [...touched, ...adoptRooms(draft, levelId, at)];
}

/** Was ein Kunde haben kann, aber nicht muss. Fehlt es in der neuen Fassung, wird es entfernt. */
const OPTIONAL_CLIENT_FIELDS = [
  'orgId',
  'orgClientId',
  'deviceClientId',
  'kind',
  'company',
  'email',
  'phone',
  'notes',
] as const satisfies (keyof ClientData)[];

type Entity =
  | Project
  | Client
  | Level
  | Room
  | Wall
  | Opening
  | Dimension
  | Material
  | Product
  | Board
  | Presentation
  | Underlay
  | Light
  | Definition
  | Placement
  | View;

function get<T extends Entity>(table: Record<string, T>, id: string): T {
  const entity = Object.hasOwn(table, id) ? table[id] : undefined;
  if (!entity) throw new CommandError('not-found', id);
  return entity;
}

function add<T extends Entity>(table: Record<string, T>, entity: T): void {
  if (Object.hasOwn(table, entity.id)) throw new CommandError('exists', entity.id);
  table[entity.id] = entity;
}

function remove<T extends Entity>(name: TableName, table: Record<string, T>, id: string): Touched {
  get(table, id);
  delete table[id];
  return [{ table: name, id }];
}

function update<T extends Entity>(
  name: TableName,
  table: Record<string, T>,
  id: string,
  changes: object,
  at: string,
): Touched {
  const entity = get(table, id);
  const target = entity as unknown as Record<string, unknown>;
  let changed = false;
  for (const [key, value] of Object.entries(changes)) {
    if (value === undefined) continue;
    if (value === null) {
      if (!(key in target)) continue;
      delete target[key];
    } else {
      if (sameValue(target[key], value)) continue;
      target[key] = value;
    }
    changed = true;
  }
  if (!changed) return [];
  entity.updatedAt = at;
  return [{ table: name, id }];
}

function pinProduct(draft: ProjectDocument, pin: CatalogPin): void {
  const existing = draft.catalogPins.find(
    (other) => other.kind === pin.kind && other.id === pin.id && other.rev === pin.rev,
  );
  if (!existing) draft.catalogPins.push(pin);
  // Dieselbe Revision mit anderem Inhalt darf es nicht geben: Revisionen sind unveränderlich.
  else if (existing.hash !== pin.hash) throw new CommandError('hash-conflict', pin.id);
}

function sameValue(a: unknown, b: unknown): boolean {
  if (Object.is(a, b)) return true;
  if (typeof a !== 'object' || typeof b !== 'object' || !a || !b) return false;
  const left = Object.entries(a);
  const right = b as Record<string, unknown>;
  return (
    left.length === Object.keys(b).length &&
    left.every(([key, value]) => Object.hasOwn(right, key) && sameValue(value, right[key]))
  );
}
