import 'fake-indexeddb/auto';
import { newId } from '@interior-studio/core';
import { openDB } from 'idb';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  ConflictError,
  FILE_EXTENSIONS,
  FILE_LIMITS,
  FileError,
  mediaTypeOf,
  openProjectStore,
  type ProjectFile,
  type ProjectStore,
} from '../src/index';
import { AT, attach, sample, task } from './helpers';

let name: string;
let store: ProjectStore & { close(): void };
let project: string;
beforeEach(async () => {
  name = newId();
  store = await openProjectStore(name);
  const document = sample();
  project = document.projectId;
  await store.create(document);
});
const text = (content: string) => new Blob([content]);
const textOf = async (file: ProjectFile) => (await store.files.read(file)).text();

/** Liest den Speicher an der App vorbei. */
async function raw(area: string): Promise<unknown[]> {
  const db = await openDB(name);
  const all = await db.getAll(area);
  db.close();
  return all;
}

describe('Aufgaben auf dem Gerät', () => {
  it('legt an, ändert, löscht und behält alles über einen Neustart', async () => {
    const { id, fields } = task(project);
    await store.tasks.create(id, fields);
    await store.tasks.update(id, 1, { ...fields, status: 'done' });
    const again = await openProjectStore(name);
    expect(await again.tasks.list()).toMatchObject([
      { id, version: 2, fields: { ...fields, status: 'done' } },
    ]);
    expect(await again.appointments.list()).toEqual([]);
    await store.tasks.remove(id, 2);
    expect(await store.tasks.list()).toEqual([]);
  });

  it('überschreibt keine Änderung aus einem zweiten Fenster', async () => {
    const { id, fields } = task(project);
    await store.tasks.create(id, fields);
    await (await openProjectStore(name)).tasks.update(id, 1, { ...fields, title: 'Zuerst' });
    await expect(store.tasks.update(id, 1, fields)).rejects.toThrow(ConflictError);
    await expect(store.tasks.remove(id, 1)).rejects.toThrow(ConflictError);
    await expect(store.tasks.create(id, fields)).rejects.toThrow(ConflictError);
    expect(await store.tasks.list()).toMatchObject([{ version: 2, fields: { title: 'Zuerst' } }]);
  });

  it('hängt nichts an ein gelöschtes Projekt, auch keine Datei', async () => {
    await store.remove(project);
    await expect(store.tasks.create(newId(), task(project).fields)).rejects.toThrow(ConflictError);
    await expect(store.files.add(project, 'a.txt', text('a'))).rejects.toThrow(ConflictError);
    expect(await raw('blobs')).toEqual([]);
    const free = task('');
    await store.tasks.create(free.id, free.fields);
    expect(await store.tasks.list()).toHaveLength(1);
  });
});

describe('Dateien auf dem Gerät', () => {
  it('zählt Fassungen und legt gleiche Inhalte nur einmal ab', async () => {
    const first = await store.files.add(project, 'Plan.PDF', text('eins'));
    const second = await store.files.add(project, 'Plan.PDF', text('zwei'));
    expect([first.version, second.version]).toEqual([1, 2]);
    // Noch einmal dieselbe Datei ist keine neue Fassung, die erste wieder zu nehmen schon.
    expect(await store.files.add(project, 'Plan.PDF', text('zwei'))).toEqual(second);
    expect((await store.files.add(project, 'Plan.PDF', text('eins'))).version).toBe(3);
    await store.files.add(project, 'Notiz.txt', text('eins'));
    expect(await raw('blobs')).toHaveLength(2);
    expect(await textOf(first)).toBe('eins');
    expect((await store.files.read(first)).type).toBe('application/pdf');
  });

  it('erkennt denselben Namen auch mit zerlegten Umlauten vom Mac', async () => {
    await store.files.add(project, 'Küche.pdf'.normalize('NFD'), text('a'));
    const file = await store.files.add(project, 'Küche.pdf'.normalize('NFC'), text('b'));
    expect(file).toMatchObject({ name: 'Küche.pdf'.normalize('NFC'), version: 2 });
  });

  it('löscht einen Inhalt erst, wenn ihn kein Projekt mehr nutzt', async () => {
    const other = sample('Zweites');
    await store.create(other);
    const mine = await store.files.add(project, 'a.txt', text('gleich'));
    const theirs = await store.files.add(other.projectId, 'b.txt', text('gleich'));
    await store.files.remove(mine.id);
    expect(await textOf(theirs)).toBe('gleich');
    await store.remove(other.projectId);
    expect(await raw('blobs')).toEqual([]);
    expect(await raw('files')).toEqual([]);
    await expect(store.files.read(theirs)).rejects.toThrow(FileError);
  });

  it('nennt den Grund, wenn eine Datei nicht passt', async () => {
    const refused = (file: string, content: Blob) =>
      store.files.add(project, file, content).then(
        () => undefined,
        (error: FileError) => error.code,
      );
    for (const bad of ['a.exe', 'a.html', 'a.svg', 'a.js', 'a.pdf.command', 'ohne', 'a.toString']) {
      expect(await refused(bad, text('x'))).toBe('type');
    }
    expect(await refused(`${'x'.repeat(200)}.txt`, text('x'))).toBe('name');
    expect(await refused('a.txt', new Blob([new Uint8Array(FILE_LIMITS.file + 1)]))).toBe(
      'file-size',
    );
    expect(await raw('blobs')).toEqual([]);
  });

  it('lässt ein Projekt nie über die Grenze wachsen', async () => {
    const db = await openDB(name);
    const count = FILE_LIMITS.project / FILE_LIMITS.file;
    for (let index = 0; index < count; index++) {
      await db.put('files', {
        id: newId(),
        projectId: project,
        name: `${index}.pdf`,
        version: 1,
        sha256: String(index).padStart(64, '0'),
        size: FILE_LIMITS.file,
        addedAt: AT,
      });
    }
    db.close();
    await expect(store.files.add(project, 'mehr.txt', text('x'))).rejects.toThrow('project-size');
    expect(await store.files.list(project)).toHaveLength(count);
  });

  it('bemerkt einen veränderten Inhalt beim Lesen', async () => {
    const file = await store.files.add(project, 'a.txt', text('echt'));
    const db = await openDB(name);
    await db.put('blobs', { sha256: file.sha256, content: text('falsch') });
    db.close();
    await expect(store.files.read(file)).rejects.toThrow('damaged');
  });

  it('lässt nichts Halbes zurück, wenn das Schreiben scheitert', async () => {
    const add = vi.spyOn(IDBObjectStore.prototype, 'add').mockImplementation(() => {
      throw new DOMException('voll', 'QuotaExceededError');
    });
    await expect(store.files.add(project, 'a.txt', text('a'))).rejects.toThrow('voll');
    add.mockRestore();
    expect(await raw('blobs')).toEqual([]);
    expect(await raw('files')).toEqual([]);
  });

  it('kennt zu jeder erlaubten Endung eine Art', () => {
    expect(FILE_EXTENSIONS).toHaveLength(28);
    for (const extension of FILE_EXTENSIONS) expect(mediaTypeOf(`a.${extension}`)).toContain('/');
  });
});

describe('Projekte mit allem, was dazugehört', () => {
  it('legt an, liefert und löscht alles zusammen', async () => {
    const document = sample('Mit Anhang');
    const attachments = await attach(document.projectId, [['a.txt', new Uint8Array([1, 2])]]);
    await store.create(document, attachments);
    const stored = await store.attachments(document.projectId);
    expect({ ...stored, contents: 0 }).toEqual({ ...attachments, contents: 0 });
    expect(await textOf(stored.files[0]!)).toBe('\u0001\u0002');
    await store.remove(document.projectId);
    for (const area of ['tasks', 'appointments', 'files', 'blobs']) {
      expect(await raw(area)).toEqual([]);
    }
  });

  it('ersetzt beim Import auch Aufgaben, Termine und Dateien', async () => {
    const document = sample();
    const id = document.projectId;
    await store.create(
      document,
      await attach(id, [
        ['alt.txt', new Uint8Array([1])],
        ['bleibt.txt', new Uint8Array([2])],
      ]),
    );
    const next = await attach(id, [['bleibt.txt', new Uint8Array([2])]]);
    await store.replace(document, next);
    const stored = await store.attachments(id);
    expect(stored.files).toEqual(next.files);
    expect(stored.tasks).toEqual(next.tasks);
    expect(await raw('blobs')).toHaveLength(1);
  });

  it('nimmt einem anderen Projekt beim Import keine Aufgabe weg', async () => {
    const document = sample();
    const attachments = await attach(document.projectId, []);
    const moved = attachments.tasks[0]!;
    await store.tasks.create(moved.id, { ...moved.fields, projectId: project });
    await store.create(document, attachments);
    expect((await store.attachments(project)).tasks).toMatchObject([{ id: moved.id }]);
    const [imported] = (await store.attachments(document.projectId)).tasks;
    expect(imported?.fields).toEqual(moved.fields);
    expect(imported?.id).not.toBe(moved.id);
  });

  it('bricht ganz ab, wenn ein Inhalt fehlt', async () => {
    const document = sample();
    const attachments = await attach(document.projectId, [['a.txt', new Uint8Array([1])]]);
    await expect(store.create(document, { ...attachments, contents: new Map() })).rejects.toThrow(
      'fehlt',
    );
    expect(await store.load(document.projectId)).toEqual({ status: 'not-found' });
    expect(await raw('tasks')).toEqual([]);
  });
});

it('erweitert einen Speicher aus 2.2, ohne dass etwas verloren geht', async () => {
  const old = await openDB(newId(), 2, {
    upgrade(database) {
      database.createObjectStore('projects', { keyPath: 'id' });
      database.createObjectStore('documents', { keyPath: 'id' });
      database.createObjectStore('journal', { keyPath: ['project', 'head'] });
      database.createObjectStore('clients', { keyPath: 'id' });
    },
  });
  const document = sample('Aus 2.2');
  const id = document.projectId;
  const summary = { id, number: '1', title: 'Aus 2.2', status: 'draft', updatedAt: AT, head: 0 };
  const client = { id: newId(), version: 4, archived: true, fields: { name: 'Kim' } };
  await old.put('projects', summary);
  await old.put('documents', { id, head: 0, document });
  await old.put('clients', client);
  const { name: oldName } = old;
  old.close();
  const upgraded = await openProjectStore(oldName);
  expect(await upgraded.load(id)).toMatchObject({ status: 'ok', document });
  expect(await upgraded.clients.list()).toEqual([client]);
  const visible: Partial<typeof summary> = { ...summary };
  delete visible.head;
  expect(await upgraded.list()).toEqual([visible]);
  await upgraded.files.add(id, 'neu.txt', text('neu'));
  expect((await upgraded.attachments(id)).files).toHaveLength(1);
});
