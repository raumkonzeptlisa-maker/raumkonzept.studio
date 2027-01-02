import 'fake-indexeddb/auto';
import type { Role } from '@interior-studio/contracts';
import { createDocument, newId, type Task } from '@interior-studio/core';
import {
  downloadProject,
  openProjectStore,
  ProjectSession,
  shareProject,
  syncProject,
  takeLocal,
  type ProjectStore,
  type RemoteState,
  type StudioRemote,
} from '@interior-studio/io';
import { afterAll, beforeAll, expect, it } from 'vitest';
import { startServer } from './harness';

/** Der Abgleich der App gegen den echten Server. Die Regeln im Einzelnen prüft `packages/io`. */
let server: Awaited<ReturnType<typeof startServer>>;
type Studio = Awaited<ReturnType<typeof server.createStudio>>;
beforeAll(async () => {
  server = await startServer();
});
afterAll(() => server.stop());

function remoteFor(person: Pick<Studio['owner'], 'send'>): StudioRemote {
  const ask = async (method: 'GET' | 'POST' | 'PUT', url: string, body?: unknown) => {
    const binary = body instanceof Buffer;
    const response = await person.send(
      method,
      url,
      body as object,
      binary ? { 'content-type': 'application/octet-stream' } : {},
    );
    if (response.status >= 400 && ![404, 409].includes(response.status)) {
      throw new Error(response.text);
    }
    return response;
  };
  const answer = (body: unknown) => body as Record<string, never>;
  return {
    state: async (orgId, id) => {
      const { status, body } = await ask('GET', `orgs/${orgId}/projects/${id}`);
      return status === 404 ? undefined : (body as RemoteState);
    },
    missing: async (orgId, hashes) =>
      answer((await ask('POST', `orgs/${orgId}/contents/missing`, { hashes })).body).missing ?? [],
    upload: async (orgId, sha256, content) =>
      void (await ask(
        'PUT',
        `orgs/${orgId}/contents/${sha256}`,
        Buffer.from(await content.arrayBuffer()),
      )),
    download: async (orgId, sha256) => {
      const { bytes } = await ask('GET', `orgs/${orgId}/contents/${sha256}`);
      return new Blob([new Uint8Array(bytes)]);
    },
    commit: async (orgId, id, commit) => {
      const { status, body } = await ask('POST', `orgs/${orgId}/projects/${id}/revisions`, commit);
      if (status === 404) return 'gone';
      return answer(body).error ?? answer(body).revision ?? 'conflict';
    },
    addTask: async (orgId, { id, fields }) =>
      void (await ask('POST', `orgs/${orgId}/tasks`, { id, fields })),
    addAppointment: async (orgId, { id, fields }) =>
      void (await ask('POST', `orgs/${orgId}/appointments`, { id, fields })),
    addRecords: async (orgId, records) => {
      for (const { kind, id, fields } of records)
        await ask('PUT', `orgs/${orgId}/records/${kind}`, {
          records: [{ id, version: 0, fields }],
        });
      return [...records];
    },
  };
}

async function rename(store: ProjectStore, id: string, title: string) {
  const session = await ProjectSession.open(store, id);
  if (!(session instanceof ProjectSession)) throw new Error('nicht geöffnet');
  session.execute({ type: 'updateProject', changes: { title } });
  await session.flush();
}
const titleOf = async (store: ProjectStore) => (await store.list())[0]?.title;

it('zwei Geräte und ein Studio: teilen, abgleichen, streiten, entscheiden', async () => {
  const team = await server.createStudio();
  const device = async (role?: Role) => ({
    store: await openProjectStore(newId()),
    remote: remoteFor(role ? await team.add(role) : team.owner),
  });
  const [mine, theirs, reader] = [
    await device(),
    await device('designer'),
    await device('contributor'),
  ];
  const at = '2027-01-01T09:00:00.000Z';
  const document = createDocument({ id: newId(), number: '2027-001', title: 'Anfang', at });
  const id = document.projectId;
  await mine.store.create(document);
  const file = await mine.store.files.add(id, 'Plan.pdf', new Blob(['Inhalt']));
  const fields: Task['fields'] = {
    title: 'Aufmaß',
    status: 'open',
    dueOn: '',
    notes: '',
    projectId: id,
    clientId: '',
    assigneeId: '',
  };
  await mine.store.tasks.create(newId(), fields);

  expect(await shareProject(mine.store, mine.remote, id, team.orgId)).toBe('pushed');
  expect(await mine.store.tasks.list()).toEqual([]);
  expect((await team.owner.send('GET', `orgs/${team.orgId}/tasks`)).body).toMatchObject({
    tasks: [{ fields }],
  });
  for (const [{ store, remote }, canEdit] of [
    [theirs, true],
    [reader, false],
  ] as const) {
    expect(await downloadProject(store, remote, id, team.orgId, canEdit)).toBe('pulled');
    expect(await (await store.files.read(file)).text()).toBe('Inhalt');
  }

  await rename(theirs.store, id, 'Anderes');
  expect(await syncProject(theirs.store, theirs.remote, id, true)).toBe('pushed');
  await rename(mine.store, id, 'Meins');
  expect(await syncProject(mine.store, mine.remote, id, true)).toBe('conflict');
  expect(await takeLocal(mine.store, mine.remote, id)).toBe('pushed');
  expect(await syncProject(theirs.store, theirs.remote, id, true)).toBe('pulled');
  expect(await syncProject(reader.store, reader.remote, id, false)).toBe('pulled');
  expect([await titleOf(theirs.store), await titleOf(reader.store)]).toEqual(['Meins', 'Meins']);
});
