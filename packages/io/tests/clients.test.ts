import 'fake-indexeddb/auto';
import { execute, newId, startHistory } from '@interior-studio/core';
import { openDB } from 'idb';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import golden from '../../../tests/fixtures/projekt-v1.json';
import {
  ConflictError,
  openProjectStore,
  ProjectSession,
  type ClientFields,
  type ClientRegister,
} from '../src/index';
import { AT, sample } from './helpers';

const FIELDS: ClientFields = {
  kind: 'private',
  name: 'Kim Beispiel',
  company: '',
  address: { street: 'Musterweg 7', zip: '12345', city: 'Musterstadt', country: 'Deutschland' },
  email: 'kim@test.invalid',
  phone: '',
  notes: '',
};
const ID = newId();

/** Genau so hat Phase 1 den Speicher angelegt. Bewusst abgeschrieben, nicht importiert. */
function openPhase1(name: string) {
  return openDB(name, 1, {
    upgrade(database) {
      database.createObjectStore('projects', { keyPath: 'id' });
      database.createObjectStore('documents', { keyPath: 'id' });
      database.createObjectStore('journal', { keyPath: ['project', 'head'] });
    },
  });
}

describe('Kundenverzeichnis auf dem Gerät', () => {
  let name: string;
  let clients: ClientRegister;
  beforeEach(async () => {
    name = newId();
    clients = (await openProjectStore(name)).clients;
    await clients.create(ID, FIELDS);
  });
  const only = async () => (await clients.list())[0];

  it('legt an, ändert und behält alles über einen Neustart', async () => {
    await clients.update(ID, 1, { ...FIELDS, phone: '0123' });
    const [record] = await (await openProjectStore(name)).clients.list();
    expect(record).toMatchObject({
      id: ID,
      version: 2,
      archived: false,
      fields: { ...FIELDS, phone: '0123' },
    });
  });

  it('überschreibt keine Änderung aus einem zweiten Fenster', async () => {
    const other = (await openProjectStore(name)).clients;
    await other.update(ID, 1, { ...FIELDS, name: 'Zuerst' });
    await expect(clients.update(ID, 1, { ...FIELDS, name: 'Zuletzt' })).rejects.toThrow(
      ConflictError,
    );
    await expect(clients.setArchived(ID, 1, true)).rejects.toThrow(ConflictError);
    expect(await only()).toMatchObject({ version: 2, archived: false, fields: { name: 'Zuerst' } });
  });

  it('löscht erst nach dem Archivieren', async () => {
    await expect(clients.remove(ID, 1)).rejects.toThrow(ConflictError);
    await clients.setArchived(ID, 1, true);
    await expect(clients.remove(ID, 1)).rejects.toThrow(ConflictError);
    await clients.remove(ID, 2);
    expect(await clients.list()).toEqual([]);
    await expect(clients.update(ID, 2, FIELDS)).rejects.toThrow(ConflictError);
  });

  it('legt denselben Kunden nicht zweimal an', async () => {
    await expect(clients.create(ID, { ...FIELDS, name: 'X' })).rejects.toThrow(ConflictError);
    expect((await only())?.fields.name).toBe('Kim Beispiel');
  });
});

describe('Speicher aus Phase 1', () => {
  it('wird erweitert, ohne dass ein Projekt oder eine Änderung verloren geht', async () => {
    const name = newId();
    const old = await openPhase1(name);
    const plain = sample('Aus dem Journal');
    const entities: Partial<typeof plain.entities> = { ...plain.entities };
    delete entities.rooms;
    const history = startHistory({ ...plain, entities } as unknown as typeof plain);
    const level = {
      type: 'addLevel',
      id: newId(),
      name: 'EG',
      elevation: 0,
      height: 2500,
    } as const;
    const after = execute(history, level, AT);
    const summary = { number: '2027-001', title: 'Aus dem Journal', status: 'draft' };
    const id = plain.projectId;
    await old.put('projects', { id, ...summary, updatedAt: AT, head: 1 });
    await old.put('documents', { id, head: 0, document: history.document });
    await old.put('journal', { project: id, head: 1, patches: after.undoable?.step.patches });
    await old.put('projects', { id: golden.projectId, ...summary, updatedAt: AT, head: 0 });
    await old.put('documents', { id: golden.projectId, head: 0, document: golden });
    const before = await Promise.all(
      ['projects', 'documents', 'journal'].map((area) => old.getAll(area)),
    );
    old.close();

    const store = await openProjectStore(name);
    expect(await store.list()).toHaveLength(2);
    expect(await store.clients.list()).toEqual([]);
    expect(await store.load(golden.projectId)).toMatchObject({ status: 'ok', document: golden });

    // Auch die neuen Räume gehen in das alte Projekt und sind nach dem Neustart da.
    const session = await ProjectSession.open(store, id);
    if (!(session instanceof ProjectSession)) throw new Error(session.status);
    session.execute({ type: 'addRoom', id: newId(), levelId: level.id, name: 'Küche' });
    expect(await session.flush()).toBe(true);
    const loaded = await (await openProjectStore(name)).load(id);
    expect(loaded).toMatchObject({ document: session.getState().history.document });
    store.close();

    const raw = await openDB(name);
    const now = await Promise.all(
      ['projects', 'documents', 'journal'].map((area) => raw.getAll(area)),
    );
    expect(now[1]).toEqual(before[1]);
    expect(now[2]?.[0]).toEqual(before[2]?.[0]);
    raw.close();
  });

  it('meldet, wenn ein altes Fenster den Umbau aufhält, und macht danach weiter', async () => {
    const name = newId();
    const old = await openPhase1(name);
    const blocked = vi.fn();
    const opening = openProjectStore(name, blocked);
    await vi.waitFor(() => expect(blocked).toHaveBeenCalledOnce());
    old.close();
    expect(await (await opening).list()).toEqual([]);
  });
});

it('die Übersicht nennt den Kunden und den Status vor dem Archiv', async () => {
  const store = await openProjectStore(newId());
  const document = sample();
  await store.create(document);
  const session = await ProjectSession.open(store, document.projectId);
  if (!(session instanceof ProjectSession)) throw new Error(session.status);
  const { kind, name, address } = FIELDS;
  session.execute({
    type: 'setClient',
    id: newId(),
    client: { kind, name, address, deviceClientId: ID },
  });
  session.execute({ type: 'updateProject', changes: { status: 'archived' } });
  await session.flush();
  expect(await store.list()).toMatchObject([
    { client: { name, deviceClientId: ID }, status: 'archived', statusBeforeArchive: 'draft' },
  ]);
  session.execute({ type: 'removeClient' });
  await session.saveRevision();
  expect((await store.list())[0]).not.toHaveProperty('client');
});
