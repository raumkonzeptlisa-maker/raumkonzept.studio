import 'fake-indexeddb/auto';
import { newId, type Command, type ProjectDocument } from '@interior-studio/core';
import { openDB } from 'idb';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { ConflictError, openProjectStore, ProjectSession } from '../src/index';
import type { IndexedDbProjectStore } from '../src/store/project-store';
import { sample } from './helpers';

let name: string;
let store: IndexedDbProjectStore;

beforeEach(async () => {
  name = newId();
  store = await openProjectStore(name);
});

const title = (text: string): Command => ({ type: 'updateProject', changes: { title: text } });
const addLevel = (id = newId()): Command => ({
  type: 'addLevel',
  id,
  name: 'EG',
  elevation: 0,
  height: 2500,
});

async function open(id: string, from = store): Promise<ProjectSession> {
  const session = await ProjectSession.open(from, id);
  if (!(session instanceof ProjectSession)) throw new Error(JSON.stringify(session));
  return session;
}
const documentOf = (session: ProjectSession) => session.getState().history.document;

/** Wie ein neuer Programmstart: eigene Verbindung, nichts aus dem Arbeitsspeicher. */
const reopen = async (id: string) => documentOf(await open(id, await openProjectStore(name)));

/** Lässt den nächsten Schreibzugriff auf einen Speicherbereich scheitern. */
function failOnce(area: string, method: 'put' | 'add') {
  const original = IDBObjectStore.prototype[method];
  return vi.spyOn(IDBObjectStore.prototype, method).mockImplementation(function (
    this: IDBObjectStore,
    ...args: Parameters<typeof original>
  ) {
    if (this.name !== area) return original.apply(this, args);
    vi.restoreAllMocks();
    throw new DOMException('voll', 'QuotaExceededError');
  });
}

describe('Projektspeicher', () => {
  it('legt an, listet, lädt und löscht', async () => {
    const document = sample('Küche');
    await store.create(document);
    expect(await store.list()).toMatchObject([{ title: 'Küche', number: '2027-001' }]);
    expect(await reopen(document.projectId)).toEqual(document);
    await store.remove(document.projectId);
    expect(await store.list()).toEqual([]);
    expect(await store.load(document.projectId)).toEqual({ status: 'not-found' });
  });

  it('überschreibt beim Anlegen nie ein vorhandenes Projekt', async () => {
    const document = sample('Alt');
    await store.create(document);
    await expect(store.create({ ...document, revision: 9 })).rejects.toThrow(ConflictError);
    expect(await reopen(document.projectId)).toEqual(document);
  });

  it.each([
    ['projects', 'put'],
    ['journal', 'add'],
  ] as const)('ein Fehler in „%s“ hinterlässt den vorherigen Stand', async (area, method) => {
    const document = sample('Vorher');
    await store.create(document);
    const session = await open(document.projectId);
    failOnce(area, method);
    session.execute(title('Nachher'));
    expect(await session.flush()).toBe(false);
    expect(session.getState().save).toBe('error');
    expect(await reopen(document.projectId)).toEqual(document);
    expect(await store.list()).toMatchObject([{ title: 'Vorher' }]);

    // Die Änderung ist nicht verloren: Der nächste Versuch schreibt sie.
    expect(await session.flush()).toBe(true);
    expect(await reopen(document.projectId)).toEqual(documentOf(session));
  });

  it('meldet ein unvollständiges Journal, statt einen falschen Stand zu laden', async () => {
    const document = sample();
    await store.create(document);
    const session = await open(document.projectId);
    for (const text of ['A', 'B', 'C']) {
      session.execute(title(text));
      await session.flush();
    }
    const db = await openDB(name);
    await db.delete('journal', [document.projectId, 2]);
    expect(await store.load(document.projectId)).toMatchObject({
      status: 'invalid',
      problems: [{ path: 'journal' }],
    });
  });
});

describe('Sitzung', () => {
  it('stellt nach jedem Speichern genau den bestätigten Stand wieder her', async () => {
    const document = sample();
    await store.create(document);
    const session = await open(document.projectId);
    // 450 Schritte überschreiten zweimal die Grenze, ab der das Journal zusammengefasst wird.
    for (let i = 1; i <= 450; i++) {
      if (i % 7 === 0) session.undo();
      else if (i % 11 === 0) session.redo();
      else session.execute(i % 3 ? title(`Titel ${i}`) : addLevel());
      await session.flush();
      if (i % 50 === 0 || (i > 195 && i < 205)) {
        expect(await reopen(document.projectId)).toEqual(documentOf(session));
      }
    }
    const db = await openDB(name);
    expect(await db.count('journal')).toBeLessThan(200);
    expect(await db.count('journal')).toBeGreaterThan(0);
  });

  it('speichert schnelle Folgen gesammelt und vollständig', async () => {
    const document = sample();
    await store.create(document);
    const session = await open(document.projectId);
    const append = vi.spyOn(store, 'append');
    for (let i = 0; i < 100; i++) session.execute(title(`T${i}`));
    expect(session.getState().save).toBe('saving');
    expect(await session.flush()).toBe(true);
    expect(append.mock.calls.length).toBeLessThan(5);
    expect(await reopen(document.projectId)).toEqual(documentOf(session));
  });

  it('erkennt Änderungen aus einem zweiten Tab und überschreibt sie nicht', async () => {
    const document = sample();
    await store.create(document);
    const first = await open(document.projectId);
    const second = await open(document.projectId, await openProjectStore(name));
    second.execute(title('aus Tab 2'));
    await second.flush();
    first.execute(title('aus Tab 1'));
    expect(await first.flush()).toBe(false);
    expect(first.getState().save).toBe('conflict');
    expect(first.editable).toBe(false);
    first.execute(title('noch einmal'));
    first.undo();
    await first.flush();
    expect(await store.list()).toMatchObject([{ title: 'aus Tab 2' }]);
  });

  it.each(['replace', 'remove'] as const)('erkennt „%s“ aus einem anderen Tab', async (action) => {
    const document = sample();
    await store.create(document);
    const session = await open(document.projectId);
    if (action === 'replace') await store.replace(document);
    else await store.remove(document.projectId);
    session.execute(title('zu spät'));
    await session.flush();
    expect(session.getState().save).toBe('conflict');
  });

  it('erhöht die Nummer des Speicherstands und arbeitet danach normal weiter', async () => {
    const document = sample();
    await store.create(document);
    const session = await open(document.projectId);
    session.execute(title('A'));
    expect((await session.saveRevision()).revision).toBe(1);
    session.undo();
    await session.flush();
    expect(await reopen(document.projectId)).toEqual({ ...document, revision: 1 });
  });

  it('verträgt Änderungen, während ein Speicherstand geschrieben wird', async () => {
    const document = sample();
    await store.create(document);
    const session = await open(document.projectId);
    const write = store.checkpoint.bind(store);
    vi.spyOn(store, 'checkpoint').mockImplementation((head, saved) => {
      session.execute(title('währenddessen'));
      return write(head, saved);
    });
    const saved = await session.saveRevision();
    expect(saved.entities.projects[document.projectId]?.title).toBe('Test');
    expect(await session.flush()).toBe(true);
    expect(documentOf(session).revision).toBe(1);
    expect(await reopen(document.projectId)).toEqual(documentOf(session));
    expect(await store.list()).toMatchObject([{ title: 'währenddessen' }]);
  });

  it('öffnet Projekte mit unbekannten Pflichtfunktionen nur zum Lesen', async () => {
    const document: ProjectDocument = { ...sample(), requiredFeatures: ['wall-arcs@1'] };
    await store.create(document);
    const session = await open(document.projectId);
    session.execute(title('nein'));
    expect(session.readOnly).toBe(true);
    expect(await session.saveRevision()).toEqual(document);
    expect(await reopen(document.projectId)).toEqual(document);
  });
});
