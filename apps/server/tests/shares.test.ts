import { createHash } from 'node:crypto';
import { sharedSchema, type Shared, type ShareSummary } from '@interior-studio/contracts';
import {
  createDocument,
  exampleCosts,
  newActuals,
  newCalculation,
  newId,
  type Order,
  type Quote,
  type RecordKind,
  type Show,
} from '@interior-studio/core';
import pg from 'pg';
import { afterAll, beforeAll, describe, expect, inject, it } from 'vitest';
import { startServer } from './harness';

let server: Awaited<ReturnType<typeof startServer>>;
let studio: Awaited<ReturnType<typeof server.createStudio>>;
type Person = typeof studio.owner;
let contributor: Person;
let project: string;
const database = new pg.Pool({ connectionString: inject('urls').istudio_app, max: 1 });

beforeAll(async () => {
  server = await startServer();
  studio = await server.createStudio();
  contributor = await studio.add('contributor');
  project = newId();
  const document = createDocument({ id: project, number: '1', title: 'P', at: AT });
  const sha256 = await upload(JSON.stringify(document));
  const commit = { base: 0, document: sha256, files: [] };
  const url = `orgs/${studio.orgId}/projects/${project}/revisions`;
  expect((await studio.owner.send('POST', url, commit)).status).toBe(200);
}, 60_000);
afterAll(async () => {
  await database.end();
  await server.stop();
});

const AT = '2027-01-02T09:00:00.000Z';
const today = new Date().toISOString().slice(0, 10);
async function upload(text: string, person: Person = studio.owner): Promise<string> {
  const content = Buffer.from(text);
  const sha256 = createHash('sha256').update(content).digest('hex');
  const type = { 'content-type': 'application/octet-stream' };
  const done = await person.send('PUT', `orgs/${studio.orgId}/contents/${sha256}`, content, type);
  expect(done.status).toBe(204);
  return sha256;
}
const save = async (kind: RecordKind, id: string, fields: object, version = 0) =>
  expect(
    (
      await studio.owner.send('PUT', `orgs/${studio.orgId}/records/${kind}`, {
        records: [{ id, version, fields }],
      })
    ).status,
  ).toBe(204);
const quote = (changes: Partial<Quote> = {}): Quote => ({
  projectId: project,
  number: `AN-${newId()}`,
  status: 'sent',
  date: today,
  validUntil: today,
  recipient: 'NUR-INTERN-EMPFAENGER',
  sender: null,
  project: 'P',
  intro: 'Guten Tag',
  terms: '',
  lines: [{ text: 'Sofa', detail: '', quantity: 1, unit: 'piece', price: 1900, net: 190_000 }],
  tax: 19,
  net: 190_000,
  taxAmount: 36_100,
  gross: 226_100,
  ...changes,
});
const show = (pages: Show['pages'] = []): Show => ({
  title: 'Entwurf',
  intro: '',
  sender: null,
  pages,
});
const page = (changes: Partial<Show['pages'][number]> = {}): Show['pages'][number] => ({
  id: newId(),
  kind: 'text',
  title: 'Wohnen',
  text: 'Text',
  approval: true,
  ...changes,
});
const create = (body: object, person: Person = studio.owner) =>
  person.send('POST', `orgs/${studio.orgId}/projects/${project}/shares`, { days: 30, ...body });
const tokenOf = ({ body }: { body: never }) => (body as { link: string }).link.split('/').at(-1)!;
const list = async () =>
  (
    (await studio.owner.send('GET', `orgs/${studio.orgId}/projects/${project}/shares`)).body as {
      shares: ShareSummary[];
    }
  ).shares;
const guest = () => server.newClient();
const open = (token: string) => guest().send('POST', 'shared/open', { token });

describe('Link für Auftraggeber', () => {
  it('zeigt nachweislich keine Einkaufspreise, Kosten oder Margen', async () => {
    // Auffällige Zahlen in jedem Eintrag, den nur das Studio sehen darf.
    const [product, secrets] = [newId(), ['7313.37', '731337', '7414.47', '741447', '7515.57']];
    await save('product', product, {
      name: 'Sofa',
      manufacturer: '',
      articleNumber: '',
      category: '',
      description: '',
      link: '',
      unit: 'piece',
      size: null,
      salesPrice: 1900,
      variants: [],
      surface: null,
      image: null,
      model: null,
      license: '',
    });
    await save('purchase', product, { supplier: 'GEHEIM-LIEFERANT', price: 7313.37, variants: {} });
    const costs = exampleCosts(newId);
    await save('costs', newId(), { ...costs, rates: { ...costs.rates, workshop: 7515.57 } });
    await save('calculation', project, {
      ...newCalculation(project),
      lines: { [`product:${product}`]: { price: 7414.47 } },
    });
    await save('actuals', project, { ...newActuals(project), budget: 741_447 });
    const order: Order = {
      projectId: project,
      number: 'BE-2027-001',
      status: 'ordered',
      date: today,
      expectedOn: null,
      supplier: 'GEHEIM-LIEFERANT',
      recipient: '',
      deliverTo: '',
      sender: null,
      project: '',
      terms: '',
      notes: '',
      lines: [
        {
          need: `product:${product}`,
          articleNumber: '',
          text: 'Sofa',
          detail: '',
          quantity: 1,
          unit: 'piece',
          price: 7313.37,
          net: 731_337,
          received: 0,
        },
      ],
      net: 731_337,
    };
    await save('order', newId(), order);
    const quoteId = newId();
    await save('quote', quoteId, quote());

    const created = await create({ show: show([page()]), quoteId });
    expect(created.status).toBe(200);
    const token = tokenOf(created);
    const answer = await open(token);
    expect(answer.status).toBe(200);
    // Die Form lässt kein unbekanntes Feld zu, und keine der Zahlen steht irgendwo in der Antwort.
    expect(sharedSchema.safeParse(answer.body).success).toBe(true);
    for (const secret of [...secrets, 'GEHEIM-LIEFERANT', 'NUR-INTERN'])
      expect(answer.text).not.toContain(secret);
    expect((answer.body as Shared).quote?.gross).toBe(226_100);

    // Auch an der App vorbei: Mit dem Schlüssel allein gibt die Datenbank sonst nichts heraus.
    const hash = createHash('sha256').update(token).digest('hex');
    await database.query('BEGIN');
    await database.query("SELECT set_config('app.share_hash', $1, true)", [hash]);
    const { rows: tables } = await database.query<{ name: string }>(
      `SELECT c.relname AS name FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace
       WHERE n.nspname = 'public' AND c.relkind = 'r'`,
    );
    const counts: Record<string, number> = {};
    for (const { name } of tables)
      counts[name] = (await database.query(`SELECT * FROM "${name}"`)).rowCount ?? 0;
    await database.query('COMMIT');
    expect(Object.entries(counts).filter(([, count]) => count > 0)).toEqual([['client_share', 1]]);
    expect(counts.record).toBe(0);
  });

  it('liefert nur die eigenen Bilder', async () => {
    const [mine, other] = [await upload('bild'), await upload('anderes')];
    const image = { sha256: mine, width: 10, height: 10 };
    const created = await create({ show: show([page({ kind: 'image', image })]) });
    const token = tokenOf(created);
    const file = await guest().send('POST', 'shared/file', { token, sha256: mine });
    expect([file.status, file.text]).toEqual([200, 'bild']);
    expect(file.headers['content-type']).toBe('application/octet-stream');
    expect((await guest().send('POST', 'shared/file', { token, sha256: other })).status).toBe(404);
    const unknown = { ...image, sha256: 'b'.repeat(64) };
    const missing = await create({ show: show([page({ kind: 'image', image: unknown })]) });
    expect(missing.body).toEqual({ error: 'content-missing' });
  });

  it('nimmt Freigaben und Änderungswünsche entgegen und behält sie', async () => {
    const quoteId = newId();
    await save('quote', quoteId, quote());
    const [asked, plain] = [page(), page({ approval: false })];
    const token = tokenOf(await create({ show: show([asked, plain]), quoteId }));
    const answer = (subject: string, changes: object = {}) =>
      guest().send('POST', 'shared/answer', {
        token,
        subject,
        decision: 'approved',
        name: 'Kim Beispiel',
        comment: '',
        ...changes,
      });
    expect((await answer(asked.id)).status).toBe(204);
    expect((await answer(asked.id, { decision: 'changes' })).status).toBe(400);
    expect((await answer(asked.id, { decision: 'changes', comment: 'Heller' })).status).toBe(204);
    expect((await answer('quote')).status).toBe(204);
    expect((await answer(plain.id)).status).toBe(404);
    expect((await answer(newId())).status).toBe(404);
    const seen = (await open(token)).body as Shared;
    expect(seen.answers.map(({ subject, decision }) => [subject, decision])).toEqual([
      [asked.id, 'approved'],
      [asked.id, 'changes'],
      ['quote', 'approved'],
    ]);
    const share = (await list()).find(({ quote: shown }) => shown?.id === quoteId)!;
    expect(share.answers).toHaveLength(3);
    await database.query('BEGIN');
    await database.query("SELECT set_config('app.org_id', $1, true)", [studio.orgId]);
    await expect(database.query('DELETE FROM share_answer')).rejects.toThrow('denied');
    await database.query('ROLLBACK');
    await database.query('BEGIN');
    await database.query("SELECT set_config('app.org_id', $1, true)", [studio.orgId]);
    await expect(
      database.query(`UPDATE client_share SET show = '{}' WHERE id = $1`, [share.id]),
    ).rejects.toThrow('unveränderlich');
    await database.query('ROLLBACK');
  });

  it('gibt ein abgelaufenes Angebot nicht mehr zur Annahme frei und zeigt nie einen Entwurf', async () => {
    const [late, draft] = [newId(), newId()];
    await save('quote', late, quote({ date: '2026-01-01', validUntil: '2026-02-01' }));
    await save('quote', draft, quote({ status: 'draft' }));
    expect((await create({ show: show(), quoteId: draft })).status).toBe(409);
    expect((await create({ show: show(), quoteId: newId() })).status).toBe(404);
    const token = tokenOf(await create({ show: show(), quoteId: late }));
    const body = { token, subject: 'quote', name: 'Kim', comment: 'Verlängern?' };
    const send = (decision: string) => guest().send('POST', 'shared/answer', { ...body, decision });
    expect((await send('approved')).status).toBe(409);
    expect((await send('changes')).status).toBe(204);
  });

  it('endet mit Rückzug, neuem Schlüssel und Ablauf', async () => {
    const token = tokenOf(await create({ show: show([page({ title: 'Ende' })]) }));
    const { id } = (await list()).find(({ pages }) => pages[0]?.title === 'Ende')!;
    const path = `orgs/${studio.orgId}/shares/${id}`;
    const next = tokenOf(await studio.owner.send('POST', `${path}/link`, { days: 10 }));
    expect((await open(token)).body).toEqual({ error: 'share-invalid' });
    expect((await open(next)).status).toBe(200);
    expect((await studio.owner.send('DELETE', path)).status).toBe(204);
    expect((await open(next)).status).toBe(404);
    expect((await list()).find((share) => share.id === id)?.revoked).toBe(true);
    const again = tokenOf(await studio.owner.send('POST', `${path}/link`, { days: 10 }));
    expect((await open(again)).status).toBe(200);
    await database.query('BEGIN');
    await database.query("SELECT set_config('app.org_id', $1, true)", [studio.orgId]);
    await database.query('UPDATE client_share SET expires_at = now() WHERE id = $1', [id]);
    await database.query('COMMIT');
    expect((await open(again)).status).toBe(404);
  });

  it('legt nur an, wer Projekte bearbeiten darf, und nur in der festen Form', async () => {
    expect((await create({ show: show() }, contributor)).status).toBe(403);
    expect((await create({ show: { ...show(), einkauf: 1 } })).status).toBe(400);
    expect((await create({ show: show([{ ...page(), cost: 5 } as never]) })).status).toBe(400);
    expect((await create({ show: show(), days: 366 })).status).toBe(400);
    const strange = await studio.owner.send(
      'POST',
      `orgs/${studio.orgId}/projects/${newId()}/shares`,
      { days: 1, show: show() },
    );
    expect(strange.status).toBe(404);
    const other = await server.createStudio('Anderes');
    const { id } = (await list())[0]!;
    expect((await other.owner.send('DELETE', `orgs/${other.orgId}/shares/${id}`)).status).toBe(404);
  });
});

it('eine Bestellung ist nach dem Bestellen unveränderlich, auch an der App vorbei', async () => {
  const id = newId();
  const line = { need: '', articleNumber: '', detail: '', unit: 'piece' as const, received: 0 };
  const order: Order = {
    projectId: project,
    number: 'BE-2027-009',
    status: 'ordered',
    date: today,
    expectedOn: null,
    supplier: 'L',
    recipient: '',
    deliverTo: '',
    sender: null,
    project: '',
    terms: '',
    notes: '',
    lines: [{ ...line, text: 'A', quantity: 2, price: 1, net: 200 }],
    net: 200,
  };
  await save('order', id, order);
  const arrived = { ...order, notes: 'da', lines: [{ ...order.lines[0]!, received: 2 }] };
  await save('order', id, arrived, 1);
  const send = (fields: object) =>
    studio.owner.send('PUT', `orgs/${studio.orgId}/records/order`, {
      records: [{ id, version: 2, fields }],
    });
  expect((await send({ ...arrived, supplier: 'M' })).status).toBe(409);
  await database.query('BEGIN');
  await database.query("SELECT set_config('app.org_id', $1, true)", [studio.orgId]);
  await expect(
    database.query(`UPDATE record SET fields = jsonb_set(fields, '{net}', '1') WHERE id = $1`, [
      id,
    ]),
  ).rejects.toThrow('unveränderlich');
  await database.query('ROLLBACK');
  // Ohne das Recht auf Einkaufspreise sind Bestellungen nicht zu sehen.
  const find = `orgs/${studio.orgId}/records/order/find`;
  expect((await contributor.send('POST', find, { limit: 5, offset: 0 })).status).toBe(403);
});
