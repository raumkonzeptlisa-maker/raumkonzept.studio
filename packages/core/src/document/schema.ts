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

const PROJECT_STATUS = [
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

/** Noch ohne Wände und Fläche. Beides kommt in Phase 3 an denselben Räumen dazu. */
const room = z.object({
  ...common,
  type: z.literal('room'),
  levelId: id,
  name: text,
  number: z.string().optional(),
  notes: z.string().optional(),
});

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

/** Schema je Tabelle. Eine neue Objektart wird hier eingetragen. */
export const entitySchemas = {
  projects: project,
  clients: client,
  levels: level,
  rooms: room,
  placements: placement,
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
  }),
  catalogPins: z.array(pin),
  entities: z.object({
    projects: z.record(z.string(), project),
    clients: z.record(z.string(), client),
    levels: z.record(z.string(), level),
    rooms: z.record(z.string(), room),
    placements: z.record(z.string(), placement),
  }),
});

export type ProjectDocument = z.infer<typeof documentSchema>;
export type TableName = keyof typeof entitySchemas;
export type Project = z.infer<typeof project>;
export type Client = z.infer<typeof client>;
export type Level = z.infer<typeof level>;
export type Room = z.infer<typeof room>;
export type Placement = z.infer<typeof placement>;
export type CatalogPin = z.infer<typeof pin>;
export type CatalogRef = z.infer<typeof ref>;
export type Point3 = Placement['transform']['position'];
