import { isObject, migrate, type Migrations } from './migrate';
import { entitySchemas, SCHEMA_VERSION, type ProjectDocument } from './schema';
import {
  BOARDS,
  BODIES,
  FLOOR_PLAN,
  FURNISHING,
  PRESENTATIONS,
  PRODUCTS,
  UNDERLAYS,
} from './commands';
import { validateDocument, type Problem } from './validate';

/** Noch leer: Es gibt nur Schema v1. Jede neue Version bringt ihre Migration hier mit. */
const MIGRATIONS: Migrations = {};

/** Funktionen, die diese Programmversion versteht (Feld `requiredFeatures`). */
const KNOWN_FEATURES: ReadonlySet<string> = new Set([
  FLOOR_PLAN,
  BODIES,
  PRODUCTS,
  BOARDS,
  PRESENTATIONS,
  UNDERLAYS,
  FURNISHING,
]);

export type OpenResult =
  | {
      status: 'ok';
      document: ProjectDocument;
      /** Nicht leer: nur schreibgeschützt öffnen, denn diese Funktionen sind unbekannt. */
      unknownFeatures: string[];
      /** Gesetzt, wenn umgebaut wurde. Vor dem Überschreiben ist eine Sicherung nötig. */
      migratedFrom?: number;
    }
  | { status: 'invalid'; problems: Problem[] }
  | { status: 'no-version' }
  | { status: 'too-new' | 'unsupported'; version: number };

/** Nimmt gelesenes JSON entgegen, baut es bei Bedarf um und prüft es. Wirft nie. */
export function openDocument(raw: unknown): OpenResult {
  const migrated = migrate(raw, SCHEMA_VERSION, MIGRATIONS);
  if (migrated.status !== 'ok') return migrated;

  const candidate = withAllTables(migrated.document);
  const problems = validateDocument(candidate);
  if (problems.length > 0) return { status: 'invalid', problems };

  const document = candidate as ProjectDocument;
  return {
    status: 'ok',
    document,
    unknownFeatures: document.requiredFeatures.filter((name) => !KNOWN_FEATURES.has(name)),
    ...(migrated.from < SCHEMA_VERSION && { migratedFrom: migrated.from }),
  };
}

/** Ältere Dateien kennen später ergänzte Tabellen nicht. Sie gelten dann als leer. */
function withAllTables(document: Record<string, unknown>): unknown {
  if (!isObject(document.entities)) return document;
  const empty = Object.fromEntries(Object.keys(entitySchemas).map((table) => [table, {}]));
  return { ...document, entities: { ...empty, ...document.entities } };
}
