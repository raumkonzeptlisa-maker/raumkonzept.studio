import { ROLES, type ClientFields, type Clients, type Role } from '@interior-studio/contracts';
import { newId } from '@interior-studio/core';
import pg from 'pg';
import { afterAll, beforeAll, describe, expect, inject, it } from 'vitest';
import { startServer } from './harness';

let server: Awaited<ReturnType<typeof startServer>>;
type Studio = Awaited<ReturnType<typeof server.createStudio>>;
type Person = Awaited<ReturnType<Studio['add']>>;
const db = new pg.Pool({ connectionString: inject('urls').istudio_app, max: 1 });
beforeAll(async () => {
  server = await startServer();
});
afterAll(async () => {
  await server.stop();
  await db.end();
});

const FIELDS: ClientFields = {
  kind: 'business',
  name: 'Kim Beispiel',
  company: 'Beispiel GmbH',
  address: { street: 'Musterweg 7', zip: '12345', city: 'Musterstadt', country: 'Deutschland' },
  email: 'kim@test.invalid',
  phone: '0123 456',
  notes: 'Klingel links',
};

/** Arbeitet im Kundenverzeichnis eines Studios. */
const register = (person: Pick<Person, 'send'>, orgId: string) => ({
  list: async () =>
    ((await person.send('GET', `orgs/${orgId}/clients`)).body as Clients).clients ?? [],
  create: (id: string, fields: object = FIELDS) =>
    person.send('POST', `orgs/${orgId}/clients`, { id, fields }),
  change: (id: string, body: object) => person.send('PATCH', `orgs/${orgId}/clients/${id}`, body),
  remove: (id: string, version: number) =>
    person.send('DELETE', `orgs/${orgId}/clients/${id}`, { version }),
});

/** Jede Zelle der Rechtetabelle aus Abschnitt 3 des Plans 2.2. */
describe('Rechte an Kunden', () => {
  let studio: Studio;
  let people: Record<Role, Person>;
  beforeAll(async () => {
    studio = await server.createStudio();
    people = {
      owner: studio.owner,
      admin: await studio.add('admin'),
      designer: await studio.add('designer'),
      contributor: await studio.add('contributor'),
    };
  });
  const own = () => register(studio.owner, studio.orgId);
  const created = async () => {
    const id = newId();
    await own().create(id);
    return id;
  };

  const [yes, no] = [204, 403];
  const cells: [string, (clients: ReturnType<typeof register>) => Promise<number>, number[]][] = [
    ['Anlegen', async (clients) => (await clients.create(newId())).status, [yes, yes, yes, no]],
    [
      'Ändern',
      async (clients) =>
        (await clients.change(await created(), { version: 1, fields: FIELDS })).status,
      [yes, yes, yes, no],
    ],
    [
      'Archivieren',
      async (clients) =>
        (await clients.change(await created(), { version: 1, archived: true })).status,
      [yes, yes, yes, no],
    ],
    [
      'Endgültig löschen',
      async (clients) => {
        const id = await created();
        await own().change(id, { version: 1, archived: true });
        return (await clients.remove(id, 2)).status;
      },
      [yes, yes, no, no],
    ],
  ];
  describe.each(cells)('%s', (_name, action, expected) => {
    it.each(ROLES.map((role, index) => [role, expected[index]] as const))(
      '%s: %i',
      async (role, status) => {
        expect(await action(register(people[role], studio.orgId))).toBe(status);
      },
    );
  });

  it.each(ROLES)('Sehen: %s', async (role) => {
    const id = await created();
    const list = await register(people[role], studio.orgId).list();
    expect(list.find((client) => client.id === id)).toMatchObject({
      version: 1,
      archived: false,
      fields: FIELDS,
    });
  });
});

describe('Kundenverzeichnis', () => {
  it('bleibt für ein fremdes Studio unsichtbar und unerreichbar', async () => {
    const [mine, other] = [await server.createStudio('A'), await server.createStudio('B')];
    const id = newId();
    await register(other.owner, other.orgId).create(id);

    const foreign = register(mine.owner, other.orgId);
    const inOwn = register(mine.owner, mine.orgId);
    for (const clients of [foreign, inOwn]) {
      expect(await clients.list()).toEqual([]);
      expect((await clients.change(id, { version: 1, archived: true })).status).toBe(404);
      expect((await clients.remove(id, 1)).status).toBe(404);
    }
    expect((await foreign.create(newId())).status).toBe(404);
    // Dieselbe Kennung ist im eigenen Studio frei und verrät nichts über das andere.
    expect((await inOwn.create(id, { ...FIELDS, name: 'Meiner' })).status).toBe(204);
    expect(await register(other.owner, other.orgId).list()).toMatchObject([
      { id, version: 1, fields: { name: 'Kim Beispiel' } },
    ]);
  });

  it('erkennt gleichzeitiges Ändern, genau eine Fassung gewinnt', async () => {
    const studio = await server.createStudio();
    const second = register(await studio.add('designer'), studio.orgId);
    const first = register(studio.owner, studio.orgId);
    const id = newId();
    await first.create(id);
    const results = await Promise.all(
      [first, second].map((clients, index) =>
        clients.change(id, { version: 1, fields: { ...FIELDS, name: `Fassung ${index}` } }),
      ),
    );
    const winner = results.findIndex(({ status }) => status === 204);
    expect(results[1 - winner]).toMatchObject({ status: 409, body: { error: 'conflict' } });
    expect(await first.list()).toMatchObject([
      { version: 2, fields: { name: `Fassung ${winner}` } },
    ]);
    expect((await second.change(id, { version: 1, archived: true })).status).toBe(409);
    expect((await first.remove(id, 1)).status).toBe(409);
  });

  it('löscht erst nach dem Archivieren und legt nichts doppelt an', async () => {
    const studio = await server.createStudio();
    const clients = register(studio.owner, studio.orgId);
    const id = newId();
    await clients.create(id);
    expect((await clients.create(id)).body).toEqual({ error: 'conflict' });
    expect((await clients.remove(id, 1)).status).toBe(409);
    await clients.change(id, { version: 1, archived: true });
    expect(await clients.list()).toMatchObject([{ archived: true, version: 2 }]);
    expect((await clients.remove(id, 2)).status).toBe(204);
    expect(await clients.list()).toEqual([]);
    expect((await clients.change(id, { version: 2, archived: false })).status).toBe(404);
  });

  it.each([
    ['ohne Namen', { ...FIELDS, name: ' ' }],
    ['mit falscher E-Mail-Adresse', { ...FIELDS, email: 'kim' }],
    ['mit unbekanntem Feld', { ...FIELDS, iban: 'x' }],
    ['mit zu langer Notiz', { ...FIELDS, notes: 'x'.repeat(5001) }],
  ])('lehnt Angaben %s ab', async (_name, fields) => {
    const studio = await server.createStudio();
    const response = await register(studio.owner, studio.orgId).create(newId(), fields);
    expect(response).toMatchObject({ status: 400, body: { error: 'invalid-input' } });
  });

  it('protokolliert, wer welche Felder geändert hat, aber nie deren Inhalt', async () => {
    const studio = await server.createStudio();
    const person = await studio.add('designer');
    const id = newId();
    const clients = register(person, studio.orgId);
    await clients.create(id);
    await clients.change(id, {
      version: 1,
      fields: { ...FIELDS, phone: '999', address: { ...FIELDS.address, city: 'Neustadt' } },
    });
    await clients.change(id, { version: 2, archived: true });
    await clients.change(id, { version: 3, archived: false });
    await clients.change(id, { version: 4, archived: true });
    await register(studio.owner, studio.orgId).remove(id, 5);

    await db.query('BEGIN');
    await db.query("SELECT set_config('app.org_id', $1, true)", [studio.orgId]);
    const { rows } = await db.query(
      "SELECT user_id, action, changes FROM audit_log WHERE entity_type = 'client' ORDER BY created_at, id",
    );
    await db.query('COMMIT');
    expect(rows.map(({ action }) => action)).toEqual([
      'create',
      'update',
      'archive',
      'restore',
      'archive',
      'delete',
    ]);
    expect(rows[1]).toMatchObject({ user_id: person.id });
    expect([...rows[1].changes.fields].sort()).toEqual(['city', 'phone']);
    expect(rows[5]).toMatchObject({ user_id: studio.owner.id, changes: {} });
    const text = JSON.stringify(rows);
    for (const secret of ['Kim', 'Musterweg', 'Neustadt', '999', 'kim@', 'Klingel']) {
      expect(text).not.toContain(secret);
    }
  });
});
