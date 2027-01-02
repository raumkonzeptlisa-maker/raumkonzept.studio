import type { Entry } from '@interior-studio/core';
import { ConflictError, DURABLE, settle, type Connection } from './database';

/**
 * Aufgaben oder Termine, auf diesem Gerät oder in einem Studio. Passt `version` nicht mehr, wird
 * nichts geschrieben.
 */
export interface EntryRegister<F> {
  list(): Promise<Entry<F>[]>;
  create(id: string, fields: F): Promise<void>;
  update(id: string, version: number, fields: F): Promise<void>;
  remove(id: string, version: number): Promise<void>;
}

/** Beide Bereiche sind gleich aufgebaut. Hier zählt nur, zu welchem Projekt etwas gehört. */
type Area = 'tasks' | 'appointments';
type AnyEntry = Entry<never>;

export class IndexedDbEntryStore<F extends { projectId: string }> implements EntryRegister<F> {
  constructor(
    private readonly db: Connection,
    private readonly area: Area,
    private readonly now = () => new Date().toISOString(),
  ) {}

  async list(): Promise<Entry<F>[]> {
    return (await this.db.getAll(this.area)) as unknown as Entry<F>[];
  }

  async create(id: string, fields: F): Promise<void> {
    const at = this.now();
    await this.change(id, fields.projectId, (existing) => {
      if (existing) throw new ConflictError('Den Eintrag gibt es schon.');
      return { id, version: 1, createdAt: at, updatedAt: at, fields };
    });
  }

  async update(id: string, version: number, fields: F): Promise<void> {
    await this.change(id, fields.projectId, (existing) => ({
      ...expectVersion(existing, version),
      version: version + 1,
      updatedAt: this.now(),
      fields,
    }));
  }

  async remove(id: string, version: number): Promise<void> {
    await this.change(id, '', (existing) => {
      expectVersion(existing, version);
      return undefined;
    });
  }

  private async change(
    id: string,
    projectId: string,
    next: (existing: Entry<F> | undefined) => Entry<F> | undefined,
  ): Promise<void> {
    const tx = this.db.transaction([this.area, 'projects'], 'readwrite', DURABLE);
    await settle(tx, async () => {
      // Ein anderes Fenster kann das Projekt gelöscht haben. Der Eintrag hinge sonst in der Luft.
      if (projectId && !(await tx.objectStore('projects').getKey(projectId))) {
        throw new ConflictError('Das Projekt gibt es nicht mehr.');
      }
      const store = tx.objectStore(this.area);
      const entry = next((await store.get(id)) as unknown as Entry<F> | undefined);
      if (entry) await store.put(entry as AnyEntry);
      else await store.delete(id);
    });
  }
}

function expectVersion<F>(entry: Entry<F> | undefined, version: number): Entry<F> {
  if (entry?.version !== version) {
    throw new ConflictError(`Fassung ${entry?.version} statt ${version}`);
  }
  return entry;
}
