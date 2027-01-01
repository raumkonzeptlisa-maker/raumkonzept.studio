type Json = Record<string, unknown>;

/** Baut ein Dokument der Version N in Version N+1 um. Reine Funktion, das Original bleibt gleich. */
export type Migration = (document: Readonly<Json>) => Json;

/** Schlüssel ist die Ausgangsversion: `{ 1: vonV1NachV2 }`. */
export type Migrations = Readonly<Record<number, Migration>>;

export type MigrationResult =
  | { status: 'ok'; document: Json; from: number }
  | { status: 'no-version' }
  | { status: 'too-new'; version: number }
  | { status: 'unsupported'; version: number };

export function migrate(raw: unknown, target: number, migrations: Migrations): MigrationResult {
  if (!isObject(raw)) return { status: 'no-version' };
  const from = raw.schemaVersion;
  if (typeof from !== 'number' || !Number.isInteger(from) || from < 1) {
    return { status: 'no-version' };
  }
  if (from > target) return { status: 'too-new', version: from };

  let document = raw;
  for (let version = from; version < target; version++) {
    const step = migrations[version];
    if (!step) return { status: 'unsupported', version };
    document = { ...step(document), schemaVersion: version + 1 };
  }
  return { status: 'ok', document, from };
}

export function isObject(value: unknown): value is Json {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}
