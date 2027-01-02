import { createHash, randomBytes } from 'node:crypto';
import { readdirSync } from 'node:fs';
import path from 'node:path';
import { CONTENT_LIMIT, ROLES, type ProjectState, type Role } from '@interior-studio/contracts';
import {
  createDocument,
  execute,
  newId,
  startHistory,
  type Command,
  type ProjectDocument,
  type ProjectFile,
} from '@interior-studio/core';
import pg from 'pg';
import { afterAll, beforeAll, describe, expect, inject, it } from 'vitest';
import { startServer } from './harness';

let server: Awaited<ReturnType<typeof startServer>>;
type Studio = Awaited<ReturnType<typeof server.createStudio>>;
type Person = Pick<Awaited<ReturnType<Studio['add']>>, 'send'>;
const db = new pg.Pool({ connectionString: inject('urls').istudio_owner, max: 1 });
beforeAll(async () => {
  server = await startServer();
});
afterAll(async () => {
  await server.stop();
  await db.end();
});

const AT = '2027-01-01T09:00:00.000Z';
const hashOf = (content: string | Buffer) => createHash('sha256').update(content).digest('hex');
const change = (document: ProjectDocument, ...commands: Command[]) =>
  commands.reduce((history, command) => execute(history, command, AT), startHistory(document))
    .document;
const titled = (document: ProjectDocument, title: string) =>
  change(document, { type: 'updateProject', changes: { title } });
const sample = (title = 'Altbau') =>
  createDocument({ id: newId(), number: '2027-001', title, at: AT });

const studioOf = (person: Person, orgId: string) => {
  const put = (content: string | Buffer, sha256 = hashOf(content)) =>
    person.send('PUT', `orgs/${orgId}/contents/${sha256}`, Buffer.from(content), {
      'content-type': 'application/octet-stream',
    });
  const commit = async (base: number, document: ProjectDocument, more: object = {}) => {
    const content = JSON.stringify(document);
    await put(content);
    return person.send('POST', `orgs/${orgId}/projects/${document.projectId}/revisions`, {
      base,
      document: hashOf(content),
      files: [],
      ...more,
    });
  };
  const get = async <T>(url: string) => {
    const response = await person.send('GET', `orgs/${orgId}/${url}`);
    return { status: response.status, bytes: response.bytes, body: response.body as T };
  };
  return {
    put,
    commit,
    list: async () =>
      (await get<{ projects: { id: string; title: string }[] }>('projects')).body.projects,
    state: (id: string) => get<ProjectState>(`projects/${id}`),
    revisions: async (id: string) =>
      (
        await get<{ revisions: { revision: number; author?: string }[] }>(
          `projects/${id}/revisions`,
        )
      ).body.revisions,
    revision: (id: string, number: number) =>
      get<ProjectState>(`projects/${id}/revisions/${number}`),
    content: (sha256: string) => get(`contents/${sha256}`),
    missing: async (hashes: string[]) =>
      (
        (await person.send('POST', `orgs/${orgId}/contents/missing`, { hashes })).body as {
          missing: string[];
        }
      ).missing,
    remove: (id: string, revision: number) =>
      person.send('DELETE', `orgs/${orgId}/projects/${id}`, { revision }),
  };
};
const fileOf = (projectId: string, name: string, content: string): ProjectFile => ({
  id: newId(),
  projectId,
  name,
  version: 1,
  sha256: hashOf(content),
  size: Buffer.byteLength(content),
  addedAt: AT,
});
/** Verschiebt alle Stände und Inhalte eines Studios in die Vergangenheit. */
async function age(orgId: string, minutes: number) {
  await db.query('BEGIN');
  await db.query("SELECT set_config('app.org_id', $1, true)", [orgId]);
  for (const table of ['project_revision', 'blob']) {
    await db.query(`UPDATE ${table} SET created_at = created_at - $1 * interval '1 minute'`, [
      minutes,
    ]);
  }
  await db.query('COMMIT');
}
const storedFiles = (orgId: string) => {
  try {
    return readdirSync(path.join(server.env.FILES_FOLDER, orgId), { recursive: true }).filter(
      (name) => String(name).length > 2,
    );
  } catch {
    return [];
  }
};

/** Jede Zelle der Rechtetabelle aus Abschnitt 3 des Plans 2.4. */
describe('Rechte an Projekten', () => {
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
  const expected: Record<Role, number[]> = {
    owner: [200, 200, 200, 204, 204],
    admin: [200, 200, 200, 204, 204],
    designer: [200, 200, 200, 204, 403],
    contributor: [200, 200, 403, 403, 403],
  };
  it.each(ROLES)('sehen, laden, speichern, hochladen, löschen: %s', async (role) => {
    const owner = studioOf(studio.owner, studio.orgId);
    const mine = studioOf(people[role], studio.orgId);
    const document = change(sample(), { type: 'updateProject', changes: { status: 'archived' } });
    await owner.commit(0, document);
    const state = await mine.state(document.projectId);
    const own = JSON.stringify(titled(document, 'Neu'));
    await owner.put(own);
    const saved = await people[role].send(
      'POST',
      `orgs/${studio.orgId}/projects/${document.projectId}/revisions`,
      { base: 1, document: hashOf(own), files: [] },
    );
    const revision = saved.status === 200 ? 2 : 1;
    expect([
      state.status,
      (await mine.content(state.body.document)).status,
      saved.status,
      (await mine.put(randomBytes(8))).status,
      (await mine.remove(document.projectId, revision)).status,
    ]).toEqual(expected[role]);
  });
});

describe('Stände', () => {
  it('kommen Byte für Byte zurück und füllen die Übersicht aus dem Dokument', async () => {
    const { owner, orgId } = await server.createStudio();
    const studio = studioOf(owner, orgId);
    const document = change(sample('Küche'), {
      type: 'setClient',
      id: newId(),
      client: {
        name: 'Kim',
        address: { street: '', zip: '', city: '', country: '' },
      },
    });
    const files = [fileOf(document.projectId, 'Plan.pdf', 'Inhalt')];
    await studio.put('Inhalt');
    expect((await studio.commit(0, document, { files })).body).toEqual({ revision: 1 });
    const { body } = await studio.state(document.projectId);
    expect(body).toMatchObject({ revision: 1, files });
    expect((await studio.content(body.document)).bytes.toString()).toBe(JSON.stringify(document));
    expect((await studio.content(hashOf('Inhalt'))).bytes.toString()).toBe('Inhalt');
    expect(await studio.list()).toMatchObject([
      { id: document.projectId, revision: 1, title: 'Küche', client: { name: 'Kim' } },
    ]);
  });

  it('nennt jeder seinen Vorgänger: Von zwei gleichzeitigen gewinnt genau einer', async () => {
    const team = await server.createStudio();
    const people = [
      studioOf(team.owner, team.orgId),
      studioOf(await team.add('designer'), team.orgId),
    ];
    const document = sample();
    await people[0]?.commit(0, document);
    const results = await Promise.all(
      people.map((person, index) => person.commit(1, titled(document, `Fassung ${index}`))),
    );
    expect(results.map(({ status }) => status).sort()).toEqual([200, 409]);
    const winner = results.findIndex(({ status }) => status === 200);
    expect(await people[0]?.list()).toMatchObject([{ revision: 2, title: `Fassung ${winner}` }]);
    for (const base of [0, 1, 3]) {
      expect((await people[0]?.commit(base, document))?.body).toEqual({ error: 'conflict' });
    }
    expect((await people[0]?.commit(1, sample()))?.body).toEqual({ error: 'not-found' });
  });

  it('behält je Person und Zeitspanne nur den letzten, Überschriebenes aber immer', async () => {
    const team = await server.createStudio();
    const owner = studioOf(team.owner, team.orgId);
    const other = studioOf(await team.add('designer'), team.orgId);
    const document = sample();
    const numbers = async () =>
      (await owner.revisions(document.projectId)).map(({ revision }) => revision);
    await owner.commit(0, titled(document, 'A'));
    await age(team.orgId, 20);
    await owner.commit(1, titled(document, 'B'));
    await age(team.orgId, 20);
    // Weit weg von einer Grenze der Zeitspannen ist hier nichts nötig: Alles folgt sofort.
    await owner.commit(2, titled(document, 'C'));
    await owner.commit(3, titled(document, 'D'));
    const kept = await numbers();
    expect(kept.filter((number) => number !== 3)).toEqual([4, 2, 1]);
    await owner.commit(4, titled(document, 'E'), { overwrite: true });
    await owner.commit(5, titled(document, 'F'));
    expect(await numbers()).toContain(4);
    await other.commit(6, titled(document, 'G'));
    expect(await numbers()).toContain(6);
    const old = await owner.revision(document.projectId, 1);
    const content = (await owner.content(old.body.document)).bytes.toString();
    expect(content).toBe(JSON.stringify(titled(document, 'A')));
  });

  it('weist ab, was nicht zusammenpasst', async () => {
    const { owner, orgId } = await server.createStudio();
    const studio = studioOf(owner, orgId);
    const document = sample();
    const { projectId } = document;
    const file = fileOf(projectId, 'Plan.pdf', 'Inhalt');
    expect((await studio.commit(0, document, { files: [file] })).body).toEqual({
      error: 'content-missing',
    });
    await studio.put('Inhalt');
    const wrong = [
      { files: [{ ...file, size: 1 }] },
      { files: [{ ...file, projectId: newId() }] },
      { files: [file, { ...file, id: newId() }] },
      { files: [{ ...file, name: 'Programm.exe' }] },
      { files: [{ ...file, extra: 1 }] },
      { base: -1 },
    ];
    for (const more of wrong) {
      expect((await studio.commit(0, document, more)).body).toEqual({ error: 'invalid-input' });
    }
    for (const content of ['kein JSON', '{}', JSON.stringify(sample())]) {
      await studio.put(content);
      const answer = await studio.commit(0, document, { document: hashOf(content) });
      expect(answer.body).toEqual({ error: 'invalid-input' });
    }
    expect((await studio.put('anders', hashOf('Inhalt 2'))).status).toBe(400);
    expect((await studio.put(Buffer.alloc(CONTENT_LIMIT + 1))).status).toBe(400);
    expect(await studio.list()).toEqual([]);
  });
});

it('ein fremdes Studio sieht weder Projekt noch Inhalt, auch nicht über den Fingerabdruck', async () => {
  const [mine, other] = [await server.createStudio(), await server.createStudio()];
  const theirs = studioOf(other.owner, other.orgId);
  const document = sample();
  await theirs.commit(0, document);
  const { body } = await theirs.state(document.projectId);
  const inside = studioOf(mine.owner, mine.orgId);
  const outside = studioOf(mine.owner, other.orgId);
  expect(await inside.missing([body.document])).toEqual([body.document]);
  for (const studio of [inside, outside]) {
    expect((await studio.state(document.projectId)).status).toBe(404);
    expect((await studio.revision(document.projectId, 1)).status).toBe(404);
    expect((await studio.content(body.document)).status).toBe(404);
    expect((await studio.remove(document.projectId, 1)).status).toBe(404);
  }
  expect((await outside.put('x')).status).toBe(404);
  // Dieselbe Kennung im eigenen Studio ist frei und verrät nichts.
  expect((await inside.commit(0, document)).status).toBe(200);
});

describe('Aufräumen', () => {
  it('löscht nur archivierte Projekte, samt Aufgaben, Ständen und Inhalten', async () => {
    const { owner, orgId } = await server.createStudio();
    const studio = studioOf(owner, orgId);
    const [document, neighbour] = [sample(), sample('Nachbar')];
    await studio.put('Gemeinsam');
    await studio.put('Allein');
    const shared = (id: string) => fileOf(id, 'Plan.pdf', 'Gemeinsam');
    const files = [shared(document.projectId), fileOf(document.projectId, 'B.pdf', 'Allein')];
    await studio.commit(0, document, { files });
    await studio.commit(0, neighbour, { files: [shared(neighbour.projectId)] });
    const task = { title: 'X', status: 'open', dueOn: '', notes: '', clientId: '', assigneeId: '' };
    const addTask = (projectId: string) =>
      owner.send('POST', `orgs/${orgId}/tasks`, { id: newId(), fields: { ...task, projectId } });
    expect((await addTask(document.projectId)).status).toBe(204);
    expect((await addTask(newId())).status).toBe(404);
    expect((await studio.remove(document.projectId, 1)).status).toBe(409);
    const archived = change(document, { type: 'updateProject', changes: { status: 'archived' } });
    await studio.commit(1, archived, { files });
    expect((await studio.remove(document.projectId, 1)).status).toBe(409);
    expect((await studio.remove(document.projectId, 2)).status).toBe(204);
    expect((await studio.list()).map(({ id }) => id)).toEqual([neighbour.projectId]);
    expect((await owner.send('GET', `orgs/${orgId}/tasks`)).body).toEqual({ tasks: [] });
    expect((await studio.content(hashOf('Allein'))).status).toBe(404);
    expect((await studio.content(hashOf('Gemeinsam'))).status).toBe(200);
    expect(storedFiles(orgId)).toHaveLength(2);
    // Ein später Stand legt das gelöschte Projekt nicht wieder an.
    expect((await studio.commit(2, archived)).body).toEqual({ error: 'not-found' });
  });

  it('lässt ungenutzte Inhalte einen Tag lang liegen', async () => {
    const { owner, orgId } = await server.createStudio();
    const studio = studioOf(owner, orgId);
    await studio.put('Abgebrochen');
    await studio.commit(0, sample());
    expect(await studio.missing([hashOf('Abgebrochen')])).toEqual([]);
    await age(orgId, 25 * 60);
    await studio.commit(0, sample());
    expect(await studio.missing([hashOf('Abgebrochen')])).toEqual([hashOf('Abgebrochen')]);
    expect(storedFiles(orgId)).toHaveLength(2);
  });

  it('entfernt mit dem Studio auch dessen Inhalte', async () => {
    const { owner, orgId } = await server.createStudio('Ende');
    await studioOf(owner, orgId).commit(0, sample());
    expect(storedFiles(orgId)).toHaveLength(1);
    await owner.send('DELETE', `orgs/${orgId}`, { confirmName: 'Ende' });
    expect(storedFiles(orgId)).toEqual([]);
  });

  it('vergisst frühere Stände mit der Kopie eines gelöschten Kunden', async () => {
    const { owner, orgId } = await server.createStudio();
    const studio = studioOf(owner, orgId);
    const clientId = newId();
    const address = { street: '', zip: '', city: '', country: '' };
    const rest = { kind: 'private', name: 'Kim', company: '', email: '', phone: '', notes: '' };
    const url = `orgs/${orgId}/clients`;
    await owner.send('POST', url, { id: clientId, fields: { ...rest, address } });
    const empty = sample();
    const withClient = change(empty, {
      type: 'setClient',
      id: newId(),
      client: { name: 'Kim', address, orgId, orgClientId: clientId },
    });
    const numbers = async () =>
      (await studio.revisions(empty.projectId)).map(({ revision }) => revision);
    await studio.commit(0, withClient);
    await age(orgId, 20);
    await studio.commit(1, titled(withClient, 'Neu'));
    await owner.send('PATCH', `${url}/${clientId}`, { version: 1, archived: true });
    expect((await owner.send('DELETE', `${url}/${clientId}`, { version: 2 })).status).toBe(204);
    expect(await numbers()).toEqual([2]);
    await age(orgId, 20);
    await studio.commit(2, empty);
    expect(await numbers()).toEqual([3]);
  });
});

it('nennt zu jedem Stand, wer ihn gespeichert hat, auch nach dem Austritt ohne Namen', async () => {
  const team = await server.createStudio();
  const person = await team.add('designer');
  const document = sample();
  await studioOf(person, team.orgId).commit(0, document);
  const owner = studioOf(team.owner, team.orgId);
  expect((await owner.revisions(document.projectId))[0]?.author).toMatch(/^Name /);
  await team.owner.send('DELETE', `orgs/${team.orgId}/members/${person.id}`);
  expect(await owner.revisions(document.projectId)).toMatchObject([{ revision: 1 }]);
  expect((await owner.revisions(document.projectId))[0]).not.toHaveProperty('author');
  expect((await studioOf(person, team.orgId).state(document.projectId)).status).toBe(404);
});
