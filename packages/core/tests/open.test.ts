import { describe, expect, it } from 'vitest';
import { execute, openDocument, startHistory, undo } from '../src/index';
import { migrate, type Migrations } from '../src/document/migrate';
import golden from '../../../tests/fixtures/projekt-v1.json';
import { LATER, LEVEL, PROJECT, SOFA, uid } from './helpers';

/** Die Datei aus Phase 1 kennt noch keine Räume. Ergänzt wird nur die leere Liste. */
const opened = {
  ...golden,
  entities: {
    ...golden.entities,
    rooms: {},
    walls: {},
    openings: {},
    dimensions: {},
    definitions: {},
    views: {},
    materials: {},
    lights: {},
    products: {},
    boards: {},
    presentations: {},
    underlays: {},
  },
};

const copy = () => structuredClone(golden) as any; // eslint-disable-line @typescript-eslint/no-explicit-any

function open(raw: unknown) {
  const result = openDocument(raw);
  if (result.status !== 'ok') throw new Error(JSON.stringify(result));
  return result;
}

describe('Öffnen', () => {
  it('lädt das Golden File v1 und gibt es unverändert zurück', () => {
    const first = open(copy());
    expect(golden.entities).not.toHaveProperty('rooms');
    expect(first.document).toEqual(opened);
    expect(first).toMatchObject({ unknownFeatures: [] });
    expect(first).not.toHaveProperty('migratedFrom');
    expect(open(JSON.parse(JSON.stringify(first.document))).document).toEqual(opened);
  });

  it('erhält unbekannte Felder und Tabellen auch über Änderungen und Rückgängig hinweg', () => {
    const before = startHistory(open(copy()).document);
    const after = execute(
      before,
      { type: 'updatePlacement', id: SOFA, changes: { rotation: 10 } },
      LATER,
    );
    expect(after.document).toMatchObject({
      futureField: golden.futureField,
      entities: {
        futureTable: golden.entities.futureTable,
        placements: { [SOFA]: { materialOverrides: { front: { rev: 2 } } } },
      },
    });
    expect(undo(after).document).toEqual(opened);
  });

  it('ergänzt Tabellen, die eine ältere Datei noch nicht kennt', () => {
    const raw = copy();
    delete raw.entities.placements;
    expect(open(raw).document.entities.placements).toEqual({});
    expect(raw.entities).not.toHaveProperty('placements');
  });

  it('meldet unbekannte Pflichtfunktionen zum schreibgeschützten Öffnen', () => {
    expect(open({ ...copy(), requiredFeatures: ['wall-arcs@1'] }).unknownFeatures).toEqual([
      'wall-arcs@1',
    ]);
  });

  it('lehnt eine neuere Schemaversion ab, ohne sie zu verändern', () => {
    const raw = { ...copy(), schemaVersion: 999 };
    expect(openDocument(raw)).toEqual({ status: 'too-new', version: 999 });
    expect(raw).toEqual({ ...golden, schemaVersion: 999 });
  });

  it.each([null, undefined, 7, 'text', [], {}, { schemaVersion: '1' }, { schemaVersion: 1.5 }])(
    'weist Fremdes ohne Absturz ab: %j',
    (raw) => expect(openDocument(raw)).toEqual({ status: 'no-version' }),
  );
});

describe('Reparaturbericht', () => {
  /* eslint-disable @typescript-eslint/no-explicit-any */
  it.each<[string, (raw: any) => void, string, string]>([
    [
      'fehlendes Feld',
      (d) => delete d.entities.levels[LEVEL].height,
      'schema',
      `entities.levels.${LEVEL}.height`,
    ],
    [
      'falscher Typ',
      (d) => (d.entities.levels[LEVEL].height = '2500'),
      'schema',
      `entities.levels.${LEVEL}.height`,
    ],
    [
      'Objektart fehlt',
      (d) => delete d.entities.levels[LEVEL].type,
      'schema',
      `entities.levels.${LEVEL}.type`,
    ],
    ['entities fehlt', (d) => delete d.entities, 'schema', 'entities'],
    ['Tabelle ist null', (d) => (d.entities.levels = null), 'schema', 'entities.levels'],
    [
      'Kennung passt nicht zum Schlüssel',
      (d) => (d.entities.clients[uid(10)].id = uid(11)),
      'id-mismatch',
      `entities.clients.${uid(10)}`,
    ],
    ['Projekt fehlt', (d) => (d.projectId = uid(77)), 'missing-reference', 'projectId'],
    [
      'Kunde fehlt',
      (d) => (d.entities.clients = {}),
      'missing-reference',
      `entities.projects.${PROJECT}.clientId`,
    ],
    [
      'Geschoss fehlt',
      (d) => (d.entities.levels = {}),
      'missing-reference',
      `entities.placements.${SOFA}.levelId`,
    ],
    [
      'Träger fehlt',
      (d) => (d.entities.placements[SOFA].hostId = uid(78)),
      'missing-reference',
      `entities.placements.${SOFA}.hostId`,
    ],
    [
      'Konstruktion fehlt',
      (d) => (d.entities.placements[SOFA].ref = { definitionId: uid(79) }),
      'missing-reference',
      `entities.placements.${SOFA}.ref.definitionId`,
    ],
    [
      'Produkt nicht festgehalten',
      (d) => d.catalogPins.shift(),
      'missing-pin',
      `entities.placements.${SOFA}.ref`,
    ],
    [
      'Revision doppelt',
      (d) => d.catalogPins.push(d.catalogPins[0]),
      'duplicate-pin',
      'catalogPins.2',
    ],
  ])('%s', (_name, damage, code, path) => {
    const raw = copy();
    damage(raw);
    const result = openDocument(raw);
    expect(result).toMatchObject({ status: 'invalid', problems: [{ code, path }] });
    expect(result.status === 'invalid' && result.problems).toHaveLength(1);
  });
  /* eslint-enable @typescript-eslint/no-explicit-any */

  it('nennt alle Befunde auf einmal', () => {
    const raw = copy();
    raw.entities.levels = {};
    raw.entities.clients = {};
    const result = openDocument(raw);
    expect(result.status === 'invalid' && result.problems).toHaveLength(2);
  });
});

/** Künstliche Versionen nur für diesen Test. Sie haben mit dem Projektschema nichts zu tun. */
describe('Migrationsrahmen mit Testschema', () => {
  const migrations: Migrations = {
    1: ({ name, ...rest }) => ({ ...rest, title: name }),
    2: (document) => ({ ...document, pages: [document.title] }),
  };

  it('durchläuft die Kette und lässt das Original unverändert', () => {
    const raw = Object.freeze({ schemaVersion: 1, name: 'A', fremd: 1 });
    expect(migrate(raw, 3, migrations)).toEqual({
      status: 'ok',
      from: 1,
      document: { schemaVersion: 3, title: 'A', pages: ['A'], fremd: 1 },
    });
  });

  it('beginnt bei der Version der Datei', () => {
    const result = migrate({ schemaVersion: 2, title: 'B' }, 3, migrations);
    expect(result).toMatchObject({ status: 'ok', from: 2, document: { pages: ['B'] } });
  });

  it('meldet eine Lücke in der Kette', () => {
    expect(migrate({ schemaVersion: 1 }, 3, { 2: migrations[2]! })).toEqual({
      status: 'unsupported',
      version: 1,
    });
  });
});
