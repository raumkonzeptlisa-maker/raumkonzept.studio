import * as z from 'zod';

/**
 * Projektdokument, Schema v1 (Spezifikation v0.4.1, Abschnitt 3.4).
 *
 * Umgesetzt sind die Objektarten, die schon gebraucht werden. Weitere kommen als neue Tabelle dazu,
 * ohne die Schemaversion zu erhöhen. Die Schemas prüfen nur: Ihre Ausgabe wird nie übernommen,
 * damit unbekannte Felder und Tabellen aus neueren Programmversionen erhalten bleiben.
 */
export const SCHEMA_VERSION = 1;

const id = z.uuidv7();
const mm = z.number();
const positiveMm = z.number().positive();
const time = z.iso.datetime();
const date = z.iso.date();
const text = z.string().min(1);

const ref = z.object({ id, rev: z.int().positive() });

const pin = z.object({
  kind: text,
  id,
  rev: z.int().positive(),
  hash: z.string().regex(/^sha256:[0-9a-f]{64}$/),
});

const common = { id, createdAt: time, updatedAt: time };

export const PROJECT_STATUS = [
  'draft',
  'offer',
  'ordered',
  'production',
  'installed',
  'archived',
] as const;

const project = z.object({
  ...common,
  type: z.literal('project'),
  number: text,
  title: text,
  status: z.enum(PROJECT_STATUS),
  /** Nur bei archivierten Projekten: der Status, mit dem sie zurückkommen. */
  statusBeforeArchive: z.enum(PROJECT_STATUS).exclude(['archived']).optional(),
  clientId: id.optional(),
  priceDate: date.optional(),
  notes: z.string().optional(),
});

/**
 * Kopie eines Kunden, damit das Projekt auch offline und als Datei vollständig ist. Maßgeblich ist
 * das Kundenverzeichnis: im Studio (`orgId` und `orgClientId`) oder auf einem Gerät
 * (`deviceClientId`). Ohne diese Angaben stammt der Kunde aus keinem Verzeichnis.
 */
const client = z.object({
  ...common,
  type: z.literal('client'),
  orgId: id.optional(),
  orgClientId: id.optional(),
  deviceClientId: id.optional(),
  kind: z.enum(['private', 'business']).optional(),
  name: text,
  company: z.string().optional(),
  address: z.object({
    street: z.string(),
    zip: z.string(),
    city: z.string(),
    country: z.string(),
  }),
  email: z.string().optional(),
  phone: z.string().optional(),
  notes: z.string().optional(),
});

const level = z.object({
  ...common,
  type: z.literal('level'),
  name: text,
  elevation: mm,
  height: positiveMm,
});

/** Punkt im Grundriss. Mehr als ein Kilometer vom Ursprung ist ein Versehen. */
const coordinate = z.number().min(-1_000_000).max(1_000_000);
const point = z.tuple([coordinate, coordinate]);
const wallSide = z.object({ wallId: id, side: z.enum(['left', 'right']) });

const room = z.object({
  ...common,
  type: z.literal('room'),
  levelId: id,
  name: text,
  number: z.string().optional(),
  notes: z.string().optional(),
  /** Begrenzende Wandseiten. Fehlen sie, ist der Raum noch nicht gezeichnet. */
  sides: z.array(wallSide).max(1000).optional(),
  floorMaterialId: id.optional(),
});

/** Gerade Wand. Umriss, Anschlüsse und Räume werden daraus abgeleitet und nie gespeichert. */
const wall = z
  .object({
    ...common,
    type: z.literal('wall'),
    levelId: id,
    /** Achse, in der Mitte der Dicke. */
    start: point,
    end: point,
    thickness: z.number().min(10).max(2000),
    /** Fehlt sie, gilt die Höhe des Geschosses. */
    height: positiveMm.optional(),
    materialId: id.optional(),
  })
  .refine(({ start, end }) => Math.hypot(end[0] - start[0], end[1] - start[1]) >= 1, 'zu kurz');

export const OPENING_KINDS = ['door', 'window', 'passage'] as const;
const opening = z.object({
  ...common,
  type: z.literal('opening'),
  wallId: id,
  kind: z.enum(OPENING_KINDS),
  /** Vom Anfang der Wandachse bis zur näheren Kante. */
  offset: coordinate,
  width: z.number().min(50).max(50_000),
  height: z.number().min(50).max(20_000),
  /** Unterkante über dem Fußboden. */
  sill: z.number().min(0).max(20_000),
  /** Nur Türen: Kante mit den Bändern und Seite, zu der sie aufgeht. */
  hinge: z.enum(['start', 'end']).optional(),
  opensTo: z.enum(['left', 'right']).optional(),
});

/** Ein Maß hängt an einer Wandecke oder Öffnungskante. Fehlt sie, gilt der gespeicherte Punkt. */
const dimensionPoint = z.object({
  point,
  anchor: z
    .union([
      z.object({ wallId: id, end: z.enum(['start', 'end']), side: z.enum(['left', 'right']) }),
      z.object({
        openingId: id,
        edge: z.enum(['start', 'end']),
        side: z.enum(['left', 'right']),
      }),
    ])
    .optional(),
});
const dimension = z.object({
  ...common,
  type: z.literal('dimension'),
  levelId: id,
  /** Zwei Punkte ergeben ein Maß, mehr eine Maßkette. */
  points: z.array(dimensionPoint).min(2).max(200),
  /** Richtung der Maßlinie in Grad. */
  angle: z.number(),
  /** Ein Punkt, durch den die Maßlinie läuft. */
  through: point,
});

export const PLAN_LAYERS = [
  'walls',
  'openings',
  'rooms',
  'furniture',
  'lights',
  'dimensions',
] as const;
const layerSettings = z.object({ hidden: z.boolean(), locked: z.boolean() });

const placement = z.object({
  ...common,
  type: z.literal('placement'),
  name: text.optional(),
  levelId: id,
  hostId: id.optional(),
  /** Festes Produkt aus der Bibliothek oder Konstruktion aus diesem Projekt. */
  ref: z.union([ref, z.object({ definitionId: id })]),
  transform: z.object({
    position: z.tuple([mm, mm, mm]),
    /** Grad um die Hochachse. */
    rotation: z.number(),
  }),
  config: z.record(z.string(), z.union([z.string(), z.number(), z.boolean()])),
});

/** Breite, Tiefe, Höhe. */
const bodySize = z.tuple([z.number().min(1), z.number().min(1), z.number().min(1)]);
export const LIGHT_KINDS = ['lamp', 'spot'] as const;
/** Eine Leuchte: rundum strahlend oder als Strahler nach unten. */
const light = z.object({
  ...common,
  type: z.literal('light'),
  levelId: id,
  name: text,
  kind: z.enum(LIGHT_KINDS),
  /** Über dem Fußboden des Geschosses. */
  position: z.tuple([coordinate, coordinate, z.number().min(0).max(20_000)]),
  lumens: z.number().min(1).max(200_000),
  kelvin: z.number().min(1000).max(15_000),
  /** Öffnungswinkel des Strahlers in Grad. */
  beam: z.number().min(5).max(170),
  /** Der Artikel dazu, damit die Leuchte im Angebot steht. */
  productId: id.optional(),
});
/** Licht, das zu einem Körper gehört und sich mit ihm bewegt. */
export const bodyLightSchema = z.object({
  kind: z.enum(LIGHT_KINDS),
  lumens: z.number().min(1).max(200_000),
  kelvin: z.number().min(1000).max(15_000),
  beam: z.number().min(5).max(170),
  /** Mitte der Lichtquelle über der Unterkante des Körpers. */
  height: z.number().min(0).max(20_000),
});
/** Ort, Zeit und Himmelsrichtung für das Tageslicht. */
export const lightingSchema = z.object({
  /** Gleichmäßiges Arbeitslicht oder Sonne, Himmel und Leuchten. */
  mode: z.enum(['neutral', 'real']),
  latitude: z.number().min(-90).max(90),
  longitude: z.number().min(-180).max(180),
  /** Um so viel Grad weicht Norden im Uhrzeigersinn von „oben“ auf dem Plan ab. */
  north: z.number().min(0).max(360),
  at: z.iso.datetime(),
  /** Heller oder dunkler, in Blendenstufen. */
  exposure: z.number().min(-8).max(8),
});

const color = z.string().regex(/^#[0-9a-f]{6}$/);
const fingerprint = z.string().regex(/^[0-9a-f]{64}$/);

/**
 * Kopie eines Artikels in genau der Fassung, mit der geplant wurde. Die Bibliothek ändert sie nie
 * von selbst. Einkaufspreise stehen hier nicht, denn jedes Mitglied kann das Projekt lesen.
 */
const product = z.object({
  ...common,
  type: z.literal('product'),
  /** Herkunft: das Studio, sonst die Bibliothek eines Geräts. */
  orgId: id.optional(),
  sourceId: id,
  rev: z.int().positive(),
  variantId: id.optional(),
  name: text,
  manufacturer: z.string(),
  articleNumber: z.string(),
  category: z.string(),
  variant: z.string(),
  unit: z.enum(['piece', 'm', 'm2', 'h', 'flat']),
  link: z.string(),
  /** Netto in der Währung des Projekts. */
  salesPrice: z.number().nonnegative().optional(),
});

/**
 * Zeichnung oder Bild zum Nachzeichnen. Die Datei liegt bei den Projektdateien. Sie gehört nicht
 * zum Plan: Weder Mengen noch PDF kennen sie.
 */
const underlay = z.object({
  ...common,
  type: z.literal('underlay'),
  levelId: id,
  name: text,
  kind: z.enum(['dxf', 'image']),
  sha256: fingerprint,
  /**
   * Bezugspunkt in der Vorlage. Fehlt er, ist es ihr Nullpunkt, bei Bildern die Ecke links unten.
   * Lagepläne liegen oft Tausende Kilometer vom Nullpunkt entfernt.
   */
  origin: z.tuple([z.number(), z.number()]).optional(),
  /** Wo der Bezugspunkt im Plan liegt. */
  position: point,
  rotation: z.number(),
  /** Millimeter je Einheit der Zeichnung oder je Bildpunkt. */
  scale: z.number().min(1e-6).max(1e6),
  /** Nur Bilder: Breite und Höhe in Bildpunkten. */
  pixels: z.tuple([z.int().positive(), z.int().positive()]).optional(),
  opacity: z.number().min(0.1).max(1),
  hidden: z.boolean(),
  /** Ausgeblendete Ebenen der Zeichnung. */
  hiddenLayers: z.array(z.string()).max(10_000),
});

export const BOARD_ITEMS = ['image', 'text', 'color'] as const;
/** Ein Moodboard im Querformat 16:9. Lage und Größe sind Anteile der Breite. */
const boardItem = z.object({
  id,
  kind: z.enum(BOARD_ITEMS),
  x: z.number().min(-1).max(2),
  y: z.number().min(-1).max(2),
  width: z.number().min(0.01).max(2),
  height: z.number().min(0.01).max(2),
  /** Bild aus den Projektdateien. */
  sha256: z
    .string()
    .regex(/^[0-9a-f]{64}$/)
    .optional(),
  color: z
    .string()
    .regex(/^#[0-9a-f]{6}$/)
    .optional(),
  text: z.string().max(500).optional(),
  productId: id.optional(),
});
const board = z.object({
  ...common,
  type: z.literal('board'),
  title: text,
  background: z.string().regex(/^#[0-9a-f]{6}$/),
  items: z.array(boardItem).max(300),
});

export const PRESENTATION_ITEMS = ['image', 'board', 'text', 'products'] as const;
/** Eine Seite. Ein Angebot kommt erst beim Veröffentlichen dazu, denn es ändert sich nicht mehr. */
const presentationItem = z.object({
  id,
  kind: z.enum(PRESENTATION_ITEMS),
  title: z.string().max(200),
  text: z.string().max(5000),
  /** Bild aus den Projektdateien. */
  sha256: z
    .string()
    .regex(/^[0-9a-f]{64}$/)
    .optional(),
  boardId: id.optional(),
  /** Ob der Auftraggeber diese Seite freigeben soll. */
  approval: z.boolean(),
});
const presentation = z.object({
  ...common,
  type: z.literal('presentation'),
  title: text,
  intro: z.string().max(5000),
  items: z.array(presentationItem).max(100),
});

const boardSize = z.number().min(100).max(10_000);
/** Womit Platten zugeschnitten werden, siehe `cutting.ts`. */
export const cuttingSchema = z.object({
  kerf: z.number().min(0).max(20),
  trim: z.number().min(0).max(100),
  edge: z.number().min(0).max(10),
  boards: z.record(
    z.string().max(200),
    z.object({ length: boardSize, width: boardSize, grain: z.boolean() }),
  ),
});

/** Oberfläche, wie sie das Modell zeigt und die Mengenliste zählt. */
const material = z.object({
  ...common,
  type: z.literal('material'),
  name: text,
  productId: id.optional(),
  color,
  roughness: z.number().min(0).max(1),
  metalness: z.number().min(0).max(1),
  /** Bild aus den Projektdateien und die Fläche, die es in Wirklichkeit zeigt. */
  image: z
    .object({
      sha256: fingerprint,
      width: z.number().min(1).max(100_000),
      height: z.number().min(1).max(100_000),
    })
    .optional(),
});

const formula = z.union([z.number(), z.string().min(1).max(500)]);
const name = z
  .string()
  .regex(/^[\p{Ll}_][\p{Ll}\d_]*$/u)
  .max(60);
const partRule = z.object({
  key: text,
  label: text,
  slot: name,
  count: formula,
  origin: z.tuple([formula, formula, formula]),
  size: z.tuple([formula, formula, formula]),
  /** Wie viele lange und kurze Kanten einen Anleimer bekommen. */
  edges: z.object({ long: z.int().min(0).max(2), short: z.int().min(0).max(2) }).optional(),
  /** Ohne Angabe ein Quader. Ein Zylinder steht aufrecht und kann oval sein. */
  shape: z.enum(['rounded', 'cylinder']).optional(),
  /** Nur bei `rounded`. */
  radius: formula.optional(),
  /** Ausschnitt von oben nach unten: Abstand von links und vorn, Breite und Tiefe. */
  hole: z.tuple([formula, formula, formula, formula]).optional(),
  /** `false`: kein Plattenmaterial. Zuschnitt und Kalkulation für Möbel nach Maß lassen es aus. */
  board: z.literal(false).optional(),
  /** Der Plan zeigt den Umriss dieses Teils. */
  drawn: z.literal(true).optional(),
});

/** Name eines Teils im Modell, siehe `readModel`. */
const modelPart = z.string().min(1).max(100);

/** Ein Körper aus diesem Projekt. Mehrere Platzierungen können ihn gemeinsam nutzen. */
const definition = z.discriminatedUnion('kind', [
  z.object({
    ...common,
    type: z.literal('definition'),
    kind: z.literal('box'),
    name: text,
    productId: id.optional(),
    size: bodySize,
    color,
    materialId: id.optional(),
    light: bodyLightSchema.optional(),
  }),
  z.object({
    ...common,
    type: z.literal('definition'),
    /** Frei geformter Körper. Ob er geschlossen ist, prüft jede Änderung. */
    kind: z.literal('mesh'),
    name: text,
    size: bodySize,
    color,
    materialId: id.optional(),
    points: z
      .array(z.tuple([mm, mm, mm]))
      .min(4)
      .max(20_000),
    faces: z
      .array(z.array(z.array(z.int().nonnegative()).min(3).max(20_000)).min(1).max(2_000))
      .min(4)
      .max(20_000),
  }),
  z.object({
    ...common,
    type: z.literal('definition'),
    kind: z.literal('model'),
    name: text,
    productId: id.optional(),
    size: bodySize,
    /** Fingerabdruck der GLB-Datei in den Projektdateien. */
    sha256: fingerprint,
    /** Material je Teil des Modells. Ohne Eintrag gilt, was in der Datei steht. */
    materials: z.record(modelPart, id).optional(),
    /** Farbe je Teil, zum Beispiel aus einer Ausführung. Ein Material geht vor. */
    colors: z.record(modelPart, color).optional(),
    light: bodyLightSchema.optional(),
  }),
  z.object({
    ...common,
    type: z.literal('definition'),
    kind: z.literal('furniture'),
    name: text,
    productId: id.optional(),
    size: bodySize,
    /** Zahlen oder Formeln. Abgeleitete Werte zeigt die Oberfläche nicht als Eingabe. */
    parameters: z.record(
      name,
      z.object({
        label: text,
        value: formula,
        unit: z.enum(['mm', 'count']),
        derived: z.boolean().optional(),
      }),
    ),
    rules: z.array(partRule).min(1).max(200),
    /** Material je Platz. Fehlt eines, gilt eine neutrale Farbe. */
    materials: z.record(name, id).optional(),
    light: bodyLightSchema.optional(),
  }),
]);

const point3 = z.tuple([mm, mm, mm]);
/** Senkrechter Schnitt quer zu einer Achse oder waagerecht in einer Höhe. */
const sectionCut = z.object({
  axis: z.enum(['x', 'y', 'z']),
  at: mm,
  /** Welche Hälfte stehen bleibt: `low` heißt links, vorn oder unten. */
  keep: z.enum(['low', 'high']),
});
const view = z.object({
  ...common,
  type: z.literal('view'),
  name: text,
  levelId: id,
  camera: z.object({
    position: point3,
    target: point3,
    /** Senkrechter Öffnungswinkel in Grad. */
    fov: z.number().min(10).max(120),
  }),
  cut: sectionCut.optional(),
});

/** Schema je Tabelle. Eine neue Objektart wird hier eingetragen. */
export const entitySchemas = {
  projects: project,
  clients: client,
  levels: level,
  rooms: room,
  walls: wall,
  openings: opening,
  dimensions: dimension,
  products: product,
  underlays: underlay,
  boards: board,
  presentations: presentation,
  materials: material,
  lights: light,
  definitions: definition,
  placements: placement,
  views: view,
};

export const documentSchema = z.object({
  schemaVersion: z.literal(SCHEMA_VERSION),
  projectId: id,
  revision: z.int().nonnegative(),
  requiredFeatures: z.array(text),
  settings: z.object({
    locale: text,
    currency: z.string().regex(/^[A-Z]{3}$/),
    taxProfile: text,
    lengthDisplay: z.enum(['mm', 'cm', 'm']),
    areaRule: text,
    /** Fehlende Ebenen sind sichtbar und nicht gesperrt. */
    layers: z.partialRecord(z.enum(PLAN_LAYERS), layerSettings).optional(),
    lighting: lightingSchema.optional(),
    cutting: cuttingSchema.optional(),
  }),
  catalogPins: z.array(pin),
  entities: z.object({
    projects: z.record(z.string(), project),
    clients: z.record(z.string(), client),
    levels: z.record(z.string(), level),
    rooms: z.record(z.string(), room),
    walls: z.record(z.string(), wall),
    openings: z.record(z.string(), opening),
    dimensions: z.record(z.string(), dimension),
    products: z.record(z.string(), product),
    underlays: z.record(z.string(), underlay),
    boards: z.record(z.string(), board),
    presentations: z.record(z.string(), presentation),
    materials: z.record(z.string(), material),
    lights: z.record(z.string(), light),
    definitions: z.record(z.string(), definition),
    placements: z.record(z.string(), placement),
    views: z.record(z.string(), view),
  }),
});

export type ProjectDocument = z.infer<typeof documentSchema>;
export type TableName = keyof typeof entitySchemas;
export type Project = z.infer<typeof project>;
export type Client = z.infer<typeof client>;
export type Level = z.infer<typeof level>;
export type Room = z.infer<typeof room>;
export type Wall = z.infer<typeof wall>;
export type Opening = z.infer<typeof opening>;
export type OpeningKind = Opening['kind'];
export type Dimension = z.infer<typeof dimension>;
export type DimensionPoint = z.infer<typeof dimensionPoint>;
export type PlanLayer = (typeof PLAN_LAYERS)[number];
export type LayerSettings = z.infer<typeof layerSettings>;
export type Placement = z.infer<typeof placement>;
export type Definition = z.infer<typeof definition>;
export type Light = z.infer<typeof light>;
export type Lighting = z.infer<typeof lightingSchema>;
export type Material = z.infer<typeof material>;
export type Product = z.infer<typeof product>;
export type Underlay = z.infer<typeof underlay>;
export type Board = z.infer<typeof board>;
export type BoardItem = z.infer<typeof boardItem>;
export type Presentation = z.infer<typeof presentation>;
export type PresentationItem = z.infer<typeof presentationItem>;
export type SectionCut = z.infer<typeof sectionCut>;
export type BodyLight = z.infer<typeof bodyLightSchema>;
export type View = z.infer<typeof view>;
export type CatalogPin = z.infer<typeof pin>;
export type CatalogRef = z.infer<typeof ref>;
export type Point3 = Placement['transform']['position'];
