import { ROLES, type Role } from '@interior-studio/contracts';
import { newId, type Appointment, type Task } from '@interior-studio/core';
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

const TASK = {
  title: 'Fliesen bestellen',
  status: 'open',
  dueOn: '2027-03-28',
  notes: 'Muster liegen bereit',
  projectId: '',
  clientId: '',
  assigneeId: '',
};
const MEETING = {
  title: 'Aufmaß Küche',
  allDay: false,
  start: '2027-03-28T00:30:00.000Z',
  end: '2027-03-28T02:30:00.000Z',
  location: 'Musterweg 7',
  notes: '',
  projectId: '',
  clientId: '',
};

const register = <T>(area: 'tasks' | 'appointments', defaults: object) => {
  return (person: Pick<Person, 'send'>, orgId: string) => ({
    list: async () =>
      ((await person.send('GET', `orgs/${orgId}/${area}`)).body as Record<string, T[]>)[area] ?? [],
    create: (id: string, fields: object = {}) =>
      person.send('POST', `orgs/${orgId}/${area}`, { id, fields: { ...defaults, ...fields } }),
    change: (id: string, version: number, fields: object = {}) =>
      person.send('PATCH', `orgs/${orgId}/${area}/${id}`, {
        version,
        fields: { ...defaults, ...fields },
      }),
    remove: (id: string, version: number) =>
      person.send('DELETE', `orgs/${orgId}/${area}/${id}`, { version }),
  });
};
const tasksOf = register<Task>('tasks', TASK);
const appointmentsOf = register<Appointment>('appointments', MEETING);

/** Jede Zelle der Rechtetabelle aus Abschnitt 3 des Plans 2.3. */
describe('Rechte an Aufgaben und Terminen', () => {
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
  const foreignTask = async (fields = {}) => {
    const id = newId();
    await tasksOf(studio.owner, studio.orgId).create(id, fields);
    return id;
  };
  const meeting = async () => {
    const id = newId();
    await appointmentsOf(studio.owner, studio.orgId).create(id);
    return id;
  };

  const [yes, no] = [204, 403];
  const cells: [string, (person: Person) => Promise<{ status: number }>, number[]][] = [
    [
      'Aufgabe anlegen',
      (person) => tasksOf(person, studio.orgId).create(newId()),
      [yes, yes, yes, yes],
    ],
    [
      'fremde Aufgabe ändern',
      async (person) =>
        tasksOf(person, studio.orgId).change(await foreignTask(), 1, { status: 'done' }),
      [yes, yes, yes, no],
    ],
    [
      'zugewiesene Aufgabe ändern',
      async (person) =>
        tasksOf(person, studio.orgId).change(await foreignTask({ assigneeId: person.id }), 1, {
          status: 'done',
          assigneeId: person.id,
        }),
      [yes, yes, yes, yes],
    ],
    [
      'selbst angelegte Aufgabe ändern',
      async (person) => {
        const id = newId();
        await tasksOf(person, studio.orgId).create(id);
        return tasksOf(person, studio.orgId).change(id, 1, { status: 'doing' });
      },
      [yes, yes, yes, yes],
    ],
    [
      'zugewiesene Aufgabe löschen',
      async (person) =>
        tasksOf(person, studio.orgId).remove(await foreignTask({ assigneeId: person.id }), 1),
      // Die Aufgabe hat Inhaber angelegt, für Inhaber ist es also die eigene.
      [yes, yes, yes, no],
    ],
    [
      'selbst angelegte Aufgabe löschen',
      async (person) => {
        const id = newId();
        await tasksOf(person, studio.orgId).create(id);
        return tasksOf(person, studio.orgId).remove(id, 1);
      },
      [yes, yes, yes, yes],
    ],
    [
      'Termin anlegen',
      (person) => appointmentsOf(person, studio.orgId).create(newId()),
      [yes, yes, yes, no],
    ],
    [
      'Termin ändern',
      async (person) => appointmentsOf(person, studio.orgId).change(await meeting(), 1),
      [yes, yes, yes, no],
    ],
    [
      'Termin löschen',
      async (person) => appointmentsOf(person, studio.orgId).remove(await meeting(), 1),
      [yes, yes, yes, no],
    ],
  ];
  describe.each(cells)('%s', (_name, action, expected) => {
    it.each(ROLES.map((role, index) => [role, expected[index]] as const))(
      '%s: %i',
      async (role, status) => expect((await action(people[role])).status).toBe(status),
    );
  });

  it.each(ROLES)('Sehen: %s', async (role) => {
    const [taskId, meetingId] = [await foreignTask(), await meeting()];
    const tasks = await tasksOf(people[role], studio.orgId).list();
    expect(tasks.find(({ id }) => id === taskId)).toMatchObject({
      version: 1,
      createdBy: studio.owner.id,
      fields: TASK,
    });
    const meetings = await appointmentsOf(people[role], studio.orgId).list();
    expect(meetings.find(({ id }) => id === meetingId)).toMatchObject({ fields: MEETING });
  });
});

describe.each([
  ['Aufgaben', tasksOf],
  ['Termine', appointmentsOf],
])('%s', (_name, entriesOf) => {
  it('bleiben für ein fremdes Studio unsichtbar und unerreichbar', async () => {
    const [mine, other] = [await server.createStudio('A'), await server.createStudio('B')];
    const id = newId();
    await entriesOf(other.owner, other.orgId).create(id);
    for (const entries of [entriesOf(mine.owner, other.orgId), entriesOf(mine.owner, mine.orgId)]) {
      expect(await entries.list()).toEqual([]);
      expect((await entries.change(id, 1, { title: 'X' })).status).toBe(404);
      expect((await entries.remove(id, 1)).status).toBe(404);
    }
    expect((await entriesOf(mine.owner, other.orgId).create(newId())).status).toBe(404);
    expect((await entriesOf(mine.owner, mine.orgId).create(id)).status).toBe(204);
  });

  it('erkennen gleichzeitiges Ändern, genau eine Fassung gewinnt', async () => {
    const studio = await server.createStudio();
    const people = [studio.owner, await studio.add('designer')];
    const id = newId();
    await entriesOf(studio.owner, studio.orgId).create(id);
    const results = await Promise.all(
      people.map((person, index) =>
        entriesOf(person, studio.orgId).change(id, 1, { title: `Fassung ${index}` }),
      ),
    );
    expect(results.map(({ status }) => status).sort()).toEqual([204, 409]);
    const winner = results.findIndex(({ status }) => status === 204);
    const entries = entriesOf(studio.owner, studio.orgId);
    expect(await entries.list()).toMatchObject([
      { version: 2, fields: { title: `Fassung ${winner}` } },
    ]);
    expect((await entries.remove(id, 1)).status).toBe(409);
    expect((await entries.create(id)).status).toBe(409);
  });

  it('zeigen nur auf Kunden des eigenen Studios und überstehen deren Löschen', async () => {
    const [mine, other] = [await server.createStudio(), await server.createStudio()];
    const addClient = async (studio: Studio) => {
      const id = newId();
      const address = { street: '', zip: '', city: '', country: '' };
      const rest = { kind: 'private', name: 'Kim', company: '', email: '', phone: '', notes: '' };
      const path = `orgs/${studio.orgId}/clients`;
      await studio.owner.send('POST', path, { id, fields: { ...rest, address } });
      return id;
    };
    const [own, foreign] = [await addClient(mine), await addClient(other)];
    const entries = entriesOf(mine.owner, mine.orgId);
    const id = newId();
    expect((await entries.create(id, { clientId: foreign })).status).toBe(404);
    expect((await entries.create(id, { clientId: own })).status).toBe(204);
    expect((await entries.change(id, 1, { clientId: foreign })).status).toBe(404);
    const path = `orgs/${mine.orgId}/clients/${own}`;
    await mine.owner.send('PATCH', path, { version: 1, archived: true });
    expect((await mine.owner.send('DELETE', path, { version: 2 })).status).toBe(204);
    expect(await entries.list()).toMatchObject([{ id, fields: { clientId: '' } }]);
  });

  it('protokollieren, wer welche Felder geändert hat, aber nie deren Inhalt', async () => {
    const studio = await server.createStudio();
    const entries = entriesOf(studio.owner, studio.orgId);
    const id = newId();
    await entries.create(id);
    await entries.change(id, 1, { notes: 'Geheim' });
    await entries.change(id, 2, { notes: 'Geheim' });
    await entries.remove(id, 2);
    await db.query('BEGIN');
    await db.query("SELECT set_config('app.org_id', $1, true)", [studio.orgId]);
    const { rows } = await db.query(
      'SELECT user_id, action, changes FROM audit_log WHERE entity_id = $1 ORDER BY created_at, id',
      [id],
    );
    await db.query('COMMIT');
    expect(rows.map(({ action }) => action)).toEqual(['create', 'update', 'delete']);
    expect(rows[1]).toEqual({
      user_id: studio.owner.id,
      action: 'update',
      changes: { fields: ['notes'] },
    });
    for (const secret of ['Fliesen', 'Aufmaß', 'Musterweg', 'Geheim']) {
      expect(JSON.stringify(rows)).not.toContain(secret);
    }
  });
});

describe('Zuständigkeit', () => {
  it('geht nur an Mitglieder und wird leer, wenn jemand das Studio verlässt', async () => {
    const studio = await server.createStudio();
    const stranger = (await server.createStudio()).owner;
    const person = await studio.add('contributor');
    const tasks = tasksOf(studio.owner, studio.orgId);
    const [assigned, own] = [newId(), newId()];
    expect((await tasks.create(assigned, { assigneeId: stranger.id })).status).toBe(404);
    await tasks.create(assigned, { assigneeId: person.id });
    await tasksOf(person, studio.orgId).create(own);
    await studio.owner.send('DELETE', `orgs/${studio.orgId}/members/${person.id}`);
    const left = await tasks.list();
    expect(left).toHaveLength(2);
    expect(left.find(({ id }) => id === assigned)?.fields.assigneeId).toBe('');
    expect(left.find(({ id }) => id === own)).not.toHaveProperty('createdBy');
    expect((await tasksOf(person, studio.orgId).change(own, 1)).status).toBe(404);
  });
});

describe('Zeiten', () => {
  it('ganztägig bleibt ein Tag, sonst zählt der genaue Zeitpunkt', async () => {
    const studio = await server.createStudio();
    const entries = appointmentsOf(studio.owner, studio.orgId);
    const id = newId();
    await entries.create(id);
    const days = { allDay: true, start: '2027-03-27', end: '2027-03-28' };
    expect((await entries.change(id, 1, days)).status).toBe(204);
    expect(await entries.list()).toMatchObject([{ fields: days }]);
    expect((await entries.change(id, 2)).status).toBe(204);
    expect(await entries.list()).toMatchObject([{ fields: MEETING }]);
  });

  it.each([
    ['Ende vor Beginn', appointmentsOf, { end: '2027-03-27T00:00:00.000Z' }],
    ['ganztägig mit Uhrzeit', appointmentsOf, { allDay: true }],
    ['Zeit ohne Zeitzone', appointmentsOf, { start: '2027-03-28T00:30:00' }],
    ['Termin ohne Titel', appointmentsOf, { title: ' ' }],
    ['unmöglicher Tag', tasksOf, { dueOn: '2027-02-30' }],
    ['unbekannter Status', tasksOf, { status: 'later' }],
    ['unbekanntes Feld', tasksOf, { price: 1 }],
  ])('lehnt ab: %s', async (_name, entriesOf, fields) => {
    const studio = await server.createStudio();
    const response = await entriesOf(studio.owner, studio.orgId).create(newId(), fields);
    expect(response).toMatchObject({ status: 400, body: { error: 'invalid-input' } });
  });
});
