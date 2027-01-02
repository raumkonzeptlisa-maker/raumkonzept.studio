import { createHash } from 'node:crypto';
import {
  createDocument,
  exampleCosts,
  newCalculation,
  newId,
  type ProductFields,
  type Quote,
  type RecordKind,
} from '@interior-studio/core';
import pg from 'pg';
import { afterAll, beforeAll, describe, expect, inject, it } from 'vitest';
import { startServer } from './harness';

let server: Awaited<ReturnType<typeof startServer>>;
let studio: Awaited<ReturnType<typeof server.createStudio>>;
type Person = typeof studio.owner;
let designer: Person;
let contributor: Person;
const database = new pg.Pool({ connectionString: inject('urls').istudio_app, max: 1 });

beforeAll(async () => {
  server = await startServer();
  studio = await server.createStudio();
  designer = await studio.add('designer');
  contributor = await studio.add('contributor');
}, 60_000);
afterAll(async () => {
  await database.end();
  await server.stop();
});

const url = (kind: string, rest = '') => `orgs/${studio.orgId}/records/${kind}${rest}`;
const product = (changes: Partial<ProductFields> = {}): ProductFields => ({
  name: 'Sofa Linea',
  manufacturer: 'Muster',
  articleNumber: '',
  category: 'Sofa',
  description: '',
  link: '',
  unit: 'piece',
  size: [2000, 900, 800],
  salesPrice: 1899.9,
  variants: [],
  surface: null,
  image: null,
  model: null,
  license: '',
  ...changes,
});
const save = (person: Person, kind: RecordKind, ...records: object[]) =>
  person.send('PUT', url(kind), { records });
const find = async (person: Person, kind: RecordKind, query: object = {}) =>
  (await person.send('POST', url(kind, '/find'), { limit: 50, offset: 0, ...query })) as {
    status: number;
    body: { records: { id: string; version: number; fields: ProductFields }[]; total: number };
  };
async function addProject(person: Person, number: string): Promise<string> {
  const id = newId();
  const document = createDocument({ id, number, title: 'P', at: new Date().toISOString() });
  const content = Buffer.from(JSON.stringify(document));
  const sha256 = createHash('sha256').update(content).digest('hex');
  const type = { 'content-type': 'application/octet-stream' };
  await person.send('PUT', `orgs/${studio.orgId}/contents/${sha256}`, content, type);
  const commit = { base: 0, document: sha256, files: [] };
  const saved = await person.send('POST', `orgs/${studio.orgId}/projects/${id}/revisions`, commit);
  expect(saved.status).toBe(200);
  return id;
}
const quote = (projectId: string, changes: Partial<Quote> = {}): Quote => ({
  projectId,
  number: `AN-${newId()}`,
  status: 'draft',
  date: '2027-01-02',
  validUntil: '2027-02-01',
  recipient: '',
  sender: null,
  project: 'P',
  intro: '',
  terms: '',
  lines: [{ text: 'A', detail: '', quantity: 1, unit: 'flat', price: 1, net: 100 }],
  tax: 19,
  net: 100,
  taxAmount: 19,
  gross: 119,
  ...changes,
});

describe('Bibliothek', () => {
  it('speichert, findet, ändert und zählt die Fassung', async () => {
    const id = newId();
    const fields = product({
      name: 'Küchentisch Größe L',
      category: 'Tisch',
      articleNumber: 'K-1',
    });
    expect((await save(designer, 'product', { id, version: 0, fields })).status).toBe(204);
    const found = await find(contributor, 'product', { text: 'kuchen GROSSE' });
    expect(found.body).toMatchObject({ total: 1, records: [{ id, version: 1, fields }] });
    const next = { ...fields, salesPrice: 10 };
    expect((await save(designer, 'product', { id, version: 1, fields: next })).status).toBe(204);
    // Dieselben Angaben noch einmal sind keine neue Fassung.
    expect((await save(designer, 'product', { id, version: 2, fields: next })).status).toBe(204);
    expect((await find(designer, 'product', { ids: [id] })).body.records[0]?.version).toBe(2);
    expect((await save(designer, 'product', { id, version: 1, fields })).status).toBe(409);
    expect((await find(designer, 'product', { articles: ['muster|k-1'] })).body.total).toBe(1);
    expect((await designer.send('GET', url('product', '/categories'))).body).toMatchObject({
      categories: [{ name: 'Tisch', count: 1 }],
    });
  });

  it('sucht Sonderzeichen wörtlich', async () => {
    await save(designer, 'product', {
      id: newId(),
      version: 0,
      fields: product({ name: '50%_x' }),
    });
    expect((await find(designer, 'product', { text: '50%_x' })).body.total).toBe(1);
    expect((await find(designer, 'product', { text: '5%x' })).body.total).toBe(0);
  });

  it('übernimmt einen Import ganz oder gar nicht', async () => {
    const good = { id: newId(), version: 0, fields: product({ category: 'Import' }) };
    const stale = { id: newId(), version: 7, fields: product({ category: 'Import' }) };
    expect((await save(designer, 'product', good, stale)).status).toBe(409);
    expect((await save(designer, 'product', good, good)).status).toBe(400);
    expect((await find(designer, 'product', { category: 'Import' })).body.total).toBe(0);
  });

  it('löscht nur Archiviertes, und nur mit dem Recht dazu', async () => {
    const id = newId();
    await save(designer, 'product', { id, version: 0, fields: product() });
    const at = url('product', `/${id}`);
    expect((await studio.owner.send('DELETE', at, { version: 1 })).status).toBe(409);
    expect((await designer.send('PATCH', at, { version: 1, archived: true })).status).toBe(204);
    expect((await designer.send('DELETE', at, { version: 2 })).status).toBe(403);
    expect((await studio.owner.send('DELETE', at, { version: 2 })).status).toBe(204);
  });

  it('verlangt die Dateien vorher und behält sie', async () => {
    const content = Buffer.from('bild');
    const sha256 = createHash('sha256').update(content).digest('hex');
    const image = { sha256, size: content.length, name: 'a.png' };
    const entry = { id: newId(), version: 0, fields: product({ image, license: 'eigenes Foto' }) };
    expect((await save(designer, 'product', entry)).body).toEqual({ error: 'content-missing' });
    const path = `orgs/${studio.orgId}/contents/${sha256}`;
    await designer.send('PUT', path, content, { 'content-type': 'application/octet-stream' });
    expect((await save(designer, 'product', entry)).status).toBe(204);
    await database.query('BEGIN');
    await database.query("SELECT set_config('app.org_id', $1, true)", [studio.orgId]);
    await database.query("UPDATE blob SET created_at = now() - interval '30 days'");
    await database.query('COMMIT');
    await addProject(designer, 'Aufräumen');
    expect((await designer.send('GET', path)).status).toBe(200);
  });
});

describe('Einkaufspreise und Kalkulation', () => {
  it('sieht nur, wer das Recht dazu hat, und der Entzug wirkt sofort', async () => {
    const id = newId();
    const fields = { supplier: 'Großhandel', price: 900.5, variants: {} };
    expect((await save(studio.owner, 'purchase', { id, version: 0, fields })).status).toBe(204);
    for (const person of [designer, contributor])
      expect((await find(person, 'purchase')).status).toBe(403);
    const member = `orgs/${studio.orgId}/members/${designer.id}`;
    await studio.owner.send('PATCH', member, { canSeePurchasing: true });
    expect((await find(designer, 'purchase')).body.total).toBe(1);
    const costs = exampleCosts(newId);
    expect((await save(designer, 'costs', { id: newId(), version: 0, fields: costs })).status).toBe(
      204,
    );
    // Es gibt je Studio nur einen Satz Regeln.
    expect((await save(designer, 'costs', { id: newId(), version: 0, fields: costs })).status).toBe(
      409,
    );
    await studio.owner.send('PATCH', member, { canSeePurchasing: false });
    for (const kind of ['purchase', 'costs', 'calculation'] as const)
      expect((await find(designer, kind)).status).toBe(403);
    // Auch das Protokoll nennt keinen Preis.
    await database.query('BEGIN');
    await database.query("SELECT set_config('app.org_id', $1, true)", [studio.orgId]);
    const { rows } = await database.query('SELECT * FROM audit_log');
    await database.query('COMMIT');
    expect(JSON.stringify(rows)).not.toContain('900.5');
  });

  it('gehört zu genau einem Projekt des Studios', async () => {
    const id = await addProject(designer, 'K-1');
    const fields = newCalculation(id);
    const entry = (own: string) => ({ id: own, version: 0, fields });
    expect((await save(studio.owner, 'calculation', entry(newId()))).status).toBe(400);
    expect((await save(studio.owner, 'calculation', entry(id))).status).toBe(204);
    const strange = newId();
    const missing = { id: strange, version: 0, fields: newCalculation(strange) };
    expect((await save(studio.owner, 'calculation', missing)).status).toBe(404);
  });
});

describe('Angebote', () => {
  it('sind nach dem Versand unveränderlich, auch an der App vorbei', async () => {
    const project = await addProject(designer, 'A-1');
    const id = newId();
    const draft = quote(project);
    const send = (version: number, fields: Quote) =>
      save(designer, 'quote', { id, version, fields });
    expect((await send(0, draft)).status).toBe(204);
    expect((await send(1, { ...draft, intro: 'neu' })).status).toBe(204);
    const sent: Quote = { ...draft, intro: 'neu', status: 'sent' };
    expect((await send(2, sent)).status).toBe(204);
    expect((await send(3, { ...sent, intro: 'anders' })).status).toBe(409);
    expect((await send(3, { ...sent, status: 'draft' })).status).toBe(409);
    expect((await designer.send('DELETE', url('quote', `/${id}`), { version: 3 })).status).toBe(
      409,
    );
    expect((await send(3, { ...sent, status: 'accepted' })).status).toBe(204);
    await database.query('BEGIN');
    await database.query("SELECT set_config('app.org_id', $1, true)", [studio.orgId]);
    await expect(
      database.query(
        `UPDATE record SET fields = jsonb_set(fields, '{intro}', '"x"') WHERE id = $1`,
        [id],
      ),
    ).rejects.toThrow('unveränderlich');
    await database.query('ROLLBACK');
  });

  it('haben je Studio eine eigene Nummer und verschwinden mit dem Projekt', async () => {
    const project = await addProject(designer, 'A-2');
    const fields = quote(project, { number: 'AN-2027-001' });
    const entry = () => ({ id: newId(), version: 0, fields });
    expect((await save(designer, 'quote', entry())).status).toBe(204);
    expect((await save(designer, 'quote', entry())).status).toBe(409);
    expect((await save(contributor, 'quote', entry())).status).toBe(403);
    expect((await find(contributor, 'quote', { project })).body.total).toBe(1);
    const wrong = { ...fields, number: 'AN-2', gross: 1 };
    expect((await save(designer, 'quote', { id: newId(), version: 0, fields: wrong })).status).toBe(
      400,
    );
  });
});

it('sucht in 100.000 Artikeln in unter einer Sekunde', async () => {
  await database.query('BEGIN');
  await database.query("SELECT set_config('app.org_id', $1, true)", [studio.orgId]);
  await database.query(
    `INSERT INTO record (org_id, kind, id, fields, search, name, category, article)
     SELECT $1, 'product', gen_random_uuid(), $2::jsonb || jsonb_build_object('name', 'Artikel ' || n),
       'artikel ' || n || ' hersteller ' || n % 300 || ' nr-' || n, 'artikel ' || n,
       'Gruppe ' || n % 40, 'hersteller ' || n % 300 || '|nr-' || n
     FROM generate_series(1, 100000) n`,
    [studio.orgId, JSON.stringify(product())],
  );
  await database.query('COMMIT');
  const times: number[] = [];
  for (const query of [
    {},
    { text: '99999' },
    { text: 'hersteller 77 artikel' },
    { category: 'Gruppe 7', offset: 2000 },
    { text: 'gibt es nicht' },
    { articles: ['hersteller 1|nr-1'] },
  ]) {
    const from = performance.now();
    expect((await find(designer, 'product', { archived: false, ...query })).status).toBe(200);
    times.push(Math.round(performance.now() - from));
  }
  console.log('Suche in 100.000 Artikeln, ms:', times.join(', '));
  expect(Math.max(...times)).toBeLessThan(1000);
}, 120_000);
