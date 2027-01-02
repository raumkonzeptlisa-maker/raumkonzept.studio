import 'fake-indexeddb/auto';
import {
  newCalculation,
  newId,
  type Appointment,
  type ProjectDocument,
  type StoredRecord,
  type Task,
} from '@interior-studio/core';
import { beforeEach, describe, expect, it } from 'vitest';
import {
  downloadProject,
  loadRevision,
  openProjectStore,
  ProjectSession,
  sha256Hex,
  shareProject,
  SyncError,
  syncProject,
  takeLocal,
  takeRemote,
  type RemoteCommit,
  type RemoteState,
  type StudioRemote,
} from '../src/index';
import type { IndexedDbProjectStore } from '../src/store/project-store';
import { attach, quote, sample } from './helpers';

const ORG = newId();

/** Ein Studio im Arbeitsspeicher mit denselben Regeln wie der Server. */
class FakeStudio implements StudioRemote {
  readonly blobs = new Map<string, Blob>();
  readonly revisions = new Map<string, RemoteState[]>();
  readonly tasks = new Map<string, Task>();
  readonly appointments = new Map<string, Appointment>();
  readonly records: StoredRecord[] = [];
  /** Ohne das Recht auf Einkaufspreise nimmt das Studio keine Kalkulation an. */
  purchasing = true;
  /** Zählt Aufrufe und lässt einen bestimmten scheitern, vor oder nach seiner Wirkung. */
  calls = 0;
  failAt: { call: number; after: boolean } | undefined;
  onDownload: (() => Promise<void>) | undefined;

  private async call<T>(work: () => T | Promise<T>): Promise<T> {
    this.calls += 1;
    const fails = this.failAt?.call === this.calls;
    if (fails && !this.failAt?.after) throw new Error('offline');
    const result = await work();
    if (fails) throw new Error('offline');
    return result;
  }
  state(_: string, id: string) {
    return this.call(() => this.revisions.get(id)?.at(-1));
  }
  missing(_: string, hashes: string[]) {
    return this.call(() => hashes.filter((hash) => !this.blobs.has(hash)));
  }
  upload(_: string, sha256: string, content: Blob) {
    return this.call(() => void this.blobs.set(sha256, content));
  }
  async download(_: string, sha256: string) {
    await this.onDownload?.();
    return this.call(() => this.blobs.get(sha256) ?? new Blob());
  }
  commit(_: string, id: string, commit: RemoteCommit) {
    return this.call(() => {
      const list = this.revisions.get(id) ?? [];
      const current = list.at(-1)?.revision ?? 0;
      if (!list.length && commit.base > 0) return 'gone' as const;
      if (current !== commit.base) return 'conflict' as const;
      const hashes = [commit.document, ...commit.files.map(({ sha256 }) => sha256)];
      if (hashes.some((hash) => !this.blobs.has(hash))) return 'content-missing' as const;
      const { document, files } = commit;
      this.revisions.set(id, [...list, { revision: current + 1, document, files }]);
      return current + 1;
    });
  }
  addTask(_: string, task: Task) {
    return this.call(() => void this.tasks.set(task.id, task));
  }
  addAppointment(_: string, appointment: Appointment) {
    return this.call(() => void this.appointments.set(appointment.id, appointment));
  }
  addRecords(_: string, records: StoredRecord[]) {
    return this.call(() => {
      const taken = records.filter(({ kind }) => this.purchasing || kind !== 'calculation');
      this.records.push(...taken);
      return taken;
    });
  }
}

let studio: FakeStudio;
let mine: IndexedDbProjectStore;
let theirs: IndexedDbProjectStore;
beforeEach(async () => {
  studio = new FakeStudio();
  mine = await openProjectStore(newId());
  theirs = await openProjectStore(newId());
});

const sync = (store: IndexedDbProjectStore, id: string, canEdit = true) =>
  syncProject(store, studio, id, canEdit);
async function rename(store: IndexedDbProjectStore, id: string, title: string) {
  const session = await ProjectSession.open(store, id);
  if (!(session instanceof ProjectSession)) throw new Error('nicht geöffnet');
  session.execute({ type: 'updateProject', changes: { title } });
  await session.flush();
}
const titleOf = (document: ProjectDocument) =>
  document.entities.projects[document.projectId]?.title;
const snapshot = async (store: IndexedDbProjectStore, id: string) => {
  const found = await store.snapshot(id);
  if (!found) throw new Error('fehlt');
  return found;
};
const seen = async (store: IndexedDbProjectStore, id: string) => {
  const { document, files } = await snapshot(store, id);
  return { title: titleOf(document), files: files.map(({ name }) => name).sort() };
};
const add = (store: IndexedDbProjectStore, id: string, name: string, content = name) =>
  store.files.add(id, name, new Blob([content]));

/** Ein Projekt, das auf beiden Geräten und im Studio gleich liegt. */
async function shared(title = 'Anfang'): Promise<string> {
  const document = sample(title);
  const id = document.projectId;
  await mine.create(document);
  await add(mine, id, 'Plan.pdf');
  expect(await shareProject(mine, studio, id, ORG)).toBe('pushed');
  expect(await downloadProject(theirs, studio, id, ORG, true)).toBe('pulled');
  return id;
}

describe('Abgleich', () => {
  it('bringt Zeichnung und Dateien vollständig auf das andere Gerät', async () => {
    const id = await shared();
    expect((await snapshot(theirs, id)).document).toEqual((await snapshot(mine, id)).document);
    const [file] = await theirs.files.list(id);
    if (!file) throw new Error('fehlt');
    expect(await (await theirs.files.read(file)).text()).toBe('Plan.pdf');
    expect([await sync(mine, id), await sync(theirs, id)]).toEqual(['synced', 'synced']);
    expect(await theirs.list()).toMatchObject([
      { id, studio: { orgId: ORG, revision: 1, changed: false } },
    ]);
  });

  it('überträgt Änderungen an Zeichnung und Dateien in beide Richtungen', async () => {
    const id = await shared();
    await rename(mine, id, 'Neu');
    expect(await mine.list()).toMatchObject([{ studio: { changed: true } }]);
    expect([await sync(mine, id), await sync(theirs, id)]).toEqual(['pushed', 'pulled']);
    await add(theirs, id, 'Foto.jpg');
    await theirs.files.remove((await theirs.files.list(id))[0]?.id ?? '');
    expect([await sync(theirs, id), await sync(mine, id)]).toEqual(['pushed', 'pulled']);
    expect(await seen(mine, id)).toEqual(await seen(theirs, id));
    expect((await seen(mine, id)).title).toBe('Neu');
  });

  it('lädt nur hoch und herunter, was fehlt', async () => {
    const id = await shared();
    await rename(mine, id, 'Neu');
    const before = studio.blobs.size;
    await sync(mine, id);
    expect(studio.blobs.size).toBe(before + 1);
    let downloads = 0;
    studio.onDownload = async () => void (downloads += 1);
    await sync(theirs, id);
    expect(downloads).toBe(1);
  });

  it('verschiebt Aufgaben und Termine ins Studio, auch nach einem Abbruch', async () => {
    const document = sample();
    const id = document.projectId;
    await mine.create(document, await attach(id, [['Plan.pdf', new Uint8Array([1])]]));
    // state, missing, zweimal upload, commit, addTask – die Antwort darauf geht verloren.
    studio.failAt = { call: 6, after: true };
    await expect(shareProject(mine, studio, id, ORG)).rejects.toThrow('offline');
    expect(await mine.tasks.list()).toHaveLength(1);
    studio.failAt = undefined;
    expect(await sync(mine, id)).toBe('synced');
    expect([await mine.tasks.list(), await mine.appointments.list()]).toEqual([[], []]);
    expect([studio.tasks.size, studio.appointments.size]).toEqual([1, 1]);
  });

  it('meldet, wenn es das Projekt im Studio nicht mehr gibt, und behält es hier', async () => {
    const id = await shared();
    studio.revisions.clear();
    await rename(mine, id, 'Neu');
    expect(await sync(mine, id)).toBe('gone');
    expect((await seen(mine, id)).title).toBe('Neu');
    await mine.unlink(id);
    expect(await sync(mine, id)).toBe('unlinked');
    expect((await mine.list())[0]).not.toHaveProperty('studio');
  });

  it('entfernt mit dem Projekt auch die Verbindung', async () => {
    const id = await shared();
    await mine.remove(id);
    expect(await sync(mine, id)).toBe('unlinked');
    expect(await downloadProject(mine, studio, id, ORG, true)).toBe('pulled');
    expect(await sync(mine, id)).toBe('synced');
  });
});

describe('Konflikte', () => {
  async function conflict() {
    const id = await shared();
    await rename(mine, id, 'Meins');
    await rename(theirs, id, 'Anderes');
    await sync(theirs, id);
    expect(await sync(mine, id)).toBe('conflict');
    expect((await seen(mine, id)).title).toBe('Meins');
    return id;
  }

  it('eigener Stand: gilt auf beiden Geräten, der überschriebene bleibt im Studio', async () => {
    const id = await conflict();
    expect(await takeLocal(mine, studio, id)).toBe('pushed');
    expect(await sync(theirs, id)).toBe('pulled');
    expect((await seen(theirs, id)).title).toBe('Meins');
    const [, old] = studio.revisions.get(id) ?? [];
    if (!old) throw new Error('fehlt');
    const loaded = await loadRevision(studio, ORG, id, old);
    expect(titleOf(loaded.document)).toBe('Anderes');
    expect(loaded.contents.size).toBe(1);
  });

  it('Stand des Studios: ersetzt nur, was vorher gesehen wurde', async () => {
    const id = await conflict();
    const before = await snapshot(mine, id);
    await rename(mine, id, 'Noch später');
    expect(await takeRemote(mine, studio, before)).toBe('conflict');
    expect((await seen(mine, id)).title).toBe('Noch später');
    expect(await takeRemote(mine, studio, await snapshot(mine, id))).toBe('pulled');
    expect((await seen(mine, id)).title).toBe('Anderes');
    expect(await sync(mine, id)).toBe('synced');
  });

  it('auch eine nur hier hinzugefügte Datei geht nicht still verloren', async () => {
    const id = await shared();
    await add(mine, id, 'Foto.jpg');
    await rename(theirs, id, 'Anderes');
    await sync(theirs, id);
    expect(await sync(mine, id)).toBe('conflict');
    expect((await seen(mine, id)).files).toEqual(['Foto.jpg', 'Plan.pdf']);
  });

  it('Änderungen während des Ladens bleiben und werden zum Konflikt', async () => {
    const id = await shared();
    await rename(mine, id, 'Neu');
    await sync(mine, id);
    studio.onDownload = async () => {
      studio.onDownload = undefined;
      await rename(theirs, id, 'Nebenbei');
    };
    expect(await sync(theirs, id)).toBe('conflict');
    expect((await seen(theirs, id)).title).toBe('Nebenbei');
  });

  it('ohne Recht zum Ändern wird nichts hochgeladen', async () => {
    const id = await shared();
    await rename(mine, id, 'Neu');
    expect(await sync(mine, id, false)).toBe('conflict');
    expect(studio.revisions.get(id)).toHaveLength(1);
    // Das Recht ist auch ohne Verbindung bekannt.
    expect(await mine.list()).toMatchObject([{ studio: { canEdit: false } }]);
  });

  it('ein zurückgespieltes Backup gilt als Konflikt, auch mit gleicher Nummer', async () => {
    const id = await shared();
    await rename(mine, id, 'Zwei');
    await sync(mine, id);
    studio.revisions.get(id)?.pop();
    expect(await sync(mine, id)).toBe('conflict');
    await rename(theirs, id, 'Anderes Zwei');
    await sync(theirs, id);
    expect(await sync(mine, id)).toBe('conflict');
  });
});

describe('Störungen', () => {
  it('ein Abbruch an jeder Stelle verliert nichts und heilt beim nächsten Mal', async () => {
    for (const after of [false, true]) {
      for (let call = 1; call <= 5; call += 1) {
        const id = await shared();
        await rename(mine, id, 'Neu');
        await add(mine, id, 'Foto.jpg', `${after}${call}`);
        studio.calls = 0;
        studio.failAt = { call, after };
        await expect(sync(mine, id)).rejects.toThrow('offline');
        studio.failAt = undefined;
        expect(['pushed', 'synced']).toContain(await sync(mine, id));

        studio.calls = 0;
        studio.failAt = { call: (call % 3) + 1, after };
        await expect(sync(theirs, id)).rejects.toThrow('offline');
        expect((await seen(theirs, id)).title).toBe('Anfang');
        studio.failAt = undefined;
        expect(await sync(theirs, id)).toBe('pulled');
        expect(await seen(theirs, id)).toEqual(await seen(mine, id));
      }
    }
  });

  it('lädt nach, was der Server inzwischen aufgeräumt hat', async () => {
    const id = await shared();
    await rename(mine, id, 'Neu');
    const upload = studio.upload.bind(studio);
    let first = true;
    studio.upload = async (org, sha256, content) => {
      if (!first) await upload(org, sha256, content);
      first = false;
    };
    expect(await sync(mine, id)).toBe('pushed');
  });

  it('weist beschädigte und zu neue Stände ab, ohne den eigenen anzufassen', async () => {
    const id = await shared();
    const good = studio.revisions.get(id)?.[0];
    if (!good) throw new Error('fehlt');
    const document = { ...(await snapshot(mine, id)).document, schemaVersion: 99 };
    const cases: [string, string][] = [
      ['damaged', 'kein JSON'],
      ['damaged', JSON.stringify(sample())],
      ['newer', JSON.stringify(document)],
    ];
    for (const [code, content] of cases) {
      const bytes = new TextEncoder().encode(content);
      const sha256 = await sha256Hex(bytes);
      studio.blobs.set(sha256, new Blob([bytes]));
      studio.revisions.set(id, [good, { ...good, revision: 2, document: sha256 }]);
      await expect(sync(mine, id)).rejects.toEqual(new SyncError(code as 'newer'));
    }
    studio.blobs.set(good.document, new Blob(['vertauscht']));
    studio.revisions.set(id, [good, { ...good, revision: 2 }]);
    await expect(sync(mine, id)).rejects.toMatchObject({ code: 'damaged' });
    expect((await seen(mine, id)).title).toBe('Anfang');
  });
});

it('zufällige Abläufe zweier Geräte enden gleich, und kein Stand verschwindet', async () => {
  let seed = 7;
  const random = (below: number) => {
    seed = (seed * 48271) % 2147483647;
    return seed % below;
  };
  const id = await shared();
  const stores = [mine, theirs] as const;
  const written = new Set<string>();
  const secured = new Set<string>();
  const replaced = new Set<string>();
  for (let step = 0; step < 500; step += 1) {
    const store = stores[random(2) as 0 | 1];
    const action = random(6);
    if (action < 2) {
      await rename(store, id, `T${step}`);
      written.add(`T${step}`);
    } else if (action === 2) {
      await add(store, id, `D${random(5)}.pdf`, `${step}`);
    } else {
      studio.calls = 0;
      studio.failAt = random(3) === 0 ? { call: 1 + random(5), after: random(2) === 0 } : undefined;
      const local = titleOf((await snapshot(store, id)).document) ?? '';
      const outcome = await sync(store, id).catch(() => 'offline');
      // Ersetzt werden darf ohne Rückfrage nur, was das Studio schon kennt.
      if (outcome === 'pulled') replaced.add(local);
      if (outcome === 'conflict') {
        const before = await snapshot(store, id);
        if (random(2) === 0) await takeLocal(store, studio, id).catch(() => undefined);
        else if ((await takeRemote(store, studio, before).catch(() => '')) === 'pulled') {
          secured.add(titleOf(before.document) ?? '');
        }
      }
      studio.failAt = undefined;
    }
  }
  for (let round = 0; round < 3; round += 1) {
    for (const store of stores) {
      if ((await sync(store, id)) === 'conflict') await takeLocal(store, studio, id);
    }
  }
  expect(await seen(mine, id)).toEqual(await seen(theirs, id));
  for (const state of studio.revisions.get(id) ?? []) {
    secured.add(titleOf((await loadRevision(studio, ORG, id, state)).document) ?? '');
  }
  const lost = [...replaced].filter((title) => !secured.has(title));
  expect(written.size).toBeGreaterThan(50);
  expect(secured.size).toBeGreaterThan(20);
  expect(replaced.size).toBeGreaterThan(10);
  expect(lost).toEqual([]);
}, 30_000);

describe('Kalkulation und Angebote', () => {
  it('ziehen mit ins Studio, ohne Recht bleibt die Kalkulation auf dem Gerät', async () => {
    const document = sample();
    const id = document.projectId;
    await mine.create(document);
    await mine.records.save('quote', [{ id: newId(), version: 0, fields: quote(id) }]);
    await mine.records.save('calculation', [{ id, version: 0, fields: newCalculation(id) }]);
    studio.purchasing = false;
    await shareProject(mine, studio, id, ORG);
    expect(studio.records.map(({ kind }) => kind)).toEqual(['quote']);
    expect((await mine.attachments(id)).records.map(({ kind }) => kind)).toEqual(['calculation']);
    studio.purchasing = true;
    await sync(mine, id);
    expect(studio.records).toHaveLength(2);
    expect((await mine.attachments(id)).records).toEqual([]);
  });
});
