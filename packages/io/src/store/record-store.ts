import {
  keysOf,
  mayRemove,
  mayReplace,
  sameFields,
  searchWords,
  type RecordFields,
  type RecordKind,
  type StoredRecord,
} from '@interior-studio/core';
import { sha256Hex } from '../hash';
import { ConflictError, DURABLE, settle, type Connection, type Schema } from './database';
import { dropUnusedBlobs, FileError } from './file-store';

export interface RecordQuery {
  /** Alle Wörter müssen vorkommen. */
  text?: string;
  category?: string;
  project?: string;
  ids?: string[];
  articles?: string[];
  archived?: boolean;
  limit: number;
  offset: number;
}
export interface RecordDraft<K extends RecordKind> {
  id: string;
  /** 0 bei neuen Einträgen, sonst die Fassung, auf der die Änderung beruht. */
  version: number;
  fields: RecordFields[K];
}

/**
 * Artikel, Preise, Kalkulationen und Angebote, auf diesem Gerät oder in einem Studio. Passt eine
 * Fassung nicht mehr, wird nichts geschrieben.
 */
export interface RecordRegister {
  find<K extends RecordKind>(
    kind: K,
    query: RecordQuery,
  ): Promise<{ records: StoredRecord<K>[]; total: number }>;
  categories(kind: RecordKind): Promise<{ name: string; count: number }[]>;
  save<K extends RecordKind>(kind: K, drafts: RecordDraft<K>[]): Promise<void>;
  archive(kind: RecordKind, id: string, version: number, archived: boolean): Promise<void>;
  remove(kind: RecordKind, id: string, version: number): Promise<void>;
  /** Legt einen Inhalt ab und liefert seinen Fingerabdruck. */
  upload(content: Blob): Promise<string>;
  download(sha256: string): Promise<Blob>;
}

type Value = Schema['records']['value'];

export class IndexedDbRecordStore implements RecordRegister {
  /** Alle Einträge einer Art, solange sich nichts geändert hat. So sucht es sich sofort. */
  private readonly cache = new Map<RecordKind, { stamp: string; values: Value[] }>();

  constructor(
    private readonly db: Connection,
    private readonly now = () => new Date().toISOString(),
  ) {}

  async find<K extends RecordKind>(
    kind: K,
    query: RecordQuery,
  ): Promise<{ records: StoredRecord<K>[]; total: number }> {
    const { category, project, archived, limit, offset } = query;
    const words = searchWords(query.text ?? '');
    const ids = query.ids && new Set(query.ids);
    const articles = query.articles && new Set(query.articles);
    const found = (await this.all(kind)).filter(
      ({ id, keys, ...record }) =>
        (archived === undefined || record.archived === archived) &&
        (category === undefined || keys.category === category) &&
        (project === undefined || keys.project === project) &&
        (!ids || ids.has(id)) &&
        (!articles || (keys.article !== undefined && articles.has(keys.article))) &&
        words.every((word) => keys.search.includes(word)),
    );
    const records = found.slice(offset, offset + limit).map(({ keys: _, ...record }) => record);
    return { records: records as unknown as StoredRecord<K>[], total: found.length };
  }

  async categories(kind: RecordKind): Promise<{ name: string; count: number }[]> {
    const counts = new Map<string, number>();
    for (const { keys, archived } of await this.all(kind))
      if (!archived) counts.set(keys.category, (counts.get(keys.category) ?? 0) + 1);
    return [...counts]
      .map(([name, count]) => ({ name, count }))
      .sort((a, b) => a.name.localeCompare(b.name, 'de'));
  }

  async save<K extends RecordKind>(kind: K, drafts: RecordDraft<K>[]): Promise<void> {
    const at = this.now();
    const tx = this.db.transaction(['records', 'projects', 'blobs', 'files'], 'readwrite', DURABLE);
    const dropped: string[] = [];
    await settle(tx, async () => {
      const store = tx.objectStore('records');
      for (const { id, version, fields } of drafts) {
        const before = await store.get([kind, id]);
        if ((before?.version ?? 0) !== version)
          throw new ConflictError(`Fassung ${before?.version ?? 0} statt ${version}`);
        if (before && sameFields(before.fields, fields)) continue;
        if (before && !mayReplace(kind, before.fields as RecordFields[K], fields))
          throw new ConflictError('Ein verschicktes Angebot ist unveränderlich.');
        const keys = keysOf(kind, fields);
        if (keys.project && !(await tx.objectStore('projects').getKey(keys.project)))
          throw new ConflictError('Das Projekt gibt es nicht mehr.');
        if (keys.unique !== undefined) {
          const taken = await store.index('unique').getKey([kind, keys.unique]);
          if (taken && taken[1] !== id) throw new ConflictError('Die Nummer ist schon vergeben.');
        }
        for (const sha256 of keys.files)
          if (!(await tx.objectStore('blobs').getKey(sha256))) throw new FileError('damaged');
        dropped.push(...(before?.keys.files ?? []));
        await store.put({
          kind,
          id,
          version: version + 1,
          archived: before?.archived ?? false,
          createdAt: before?.createdAt ?? at,
          updatedAt: at,
          fields,
          keys,
        } as Value);
      }
      await dropUnusedBlobs(tx, dropped);
    });
  }

  async archive(kind: RecordKind, id: string, version: number, archived: boolean): Promise<void> {
    const tx = this.db.transaction('records', 'readwrite', DURABLE);
    await settle(tx, async () => {
      const before = expectVersion(await tx.store.get([kind, id]), version);
      await tx.store.put({ ...before, archived, version: version + 1, updatedAt: this.now() });
    });
  }

  async remove(kind: RecordKind, id: string, version: number): Promise<void> {
    const tx = this.db.transaction(['records', 'blobs', 'files'], 'readwrite', DURABLE);
    await settle(tx, async () => {
      const store = tx.objectStore('records');
      const before = expectVersion(await store.get([kind, id]), version);
      if (kind === 'product' && !before.archived)
        throw new ConflictError('Der Artikel ist nicht archiviert.');
      if (!mayRemove(kind, before.fields))
        throw new ConflictError('Ein verschicktes Angebot bleibt erhalten.');
      await store.delete([kind, id]);
      if (kind === 'product') await store.delete(['purchase', id]);
      await dropUnusedBlobs(tx, before.keys.files);
    });
  }

  async upload(content: Blob): Promise<string> {
    const bytes = await content.arrayBuffer();
    const sha256 = await sha256Hex(new Uint8Array(bytes));
    await this.db.put('blobs', { sha256, content: new Blob([bytes], { type: content.type }) });
    return sha256;
  }

  async download(sha256: string): Promise<Blob> {
    const content = (await this.db.get('blobs', sha256))?.content;
    const bytes = await content?.arrayBuffer();
    if (!bytes || (await sha256Hex(new Uint8Array(bytes))) !== sha256)
      throw new FileError('damaged');
    return content!;
  }

  /** Nach Namen sortiert. Ob ein anderes Fenster etwas geändert hat, zeigt der letzte Zeitpunkt. */
  private async all(kind: RecordKind): Promise<Value[]> {
    const range = IDBKeyRange.bound([kind, ''], [kind, '\uffff']);
    const index = this.db.transaction('records').store.index('kind');
    const [count, last] = await Promise.all([
      index.count(range),
      index.openKeyCursor(range, 'prev'),
    ]);
    const stamp = `${count} ${last?.key[1] ?? ''}`;
    const known = this.cache.get(kind);
    if (known?.stamp === stamp && !this.recent(last?.key[1])) return known.values;
    const values = await this.db.getAllFromIndex('records', 'kind', range);
    const compare = new Intl.Collator('de', { numeric: true }).compare;
    values.sort((a, b) => compare(a.keys.name, b.keys.name) || (a.id < b.id ? -1 : 1));
    this.cache.set(kind, { stamp, values });
    return values;
  }

  /** In derselben Zehntelsekunde kann noch etwas folgen, das denselben Zeitpunkt trägt. */
  private recent(at: string | undefined): boolean {
    return at !== undefined && Math.abs(Date.parse(this.now()) - Date.parse(at)) < 100;
  }
}

function expectVersion(record: Value | undefined, version: number): Value {
  if (record?.version !== version)
    throw new ConflictError(`Fassung ${record?.version} statt ${version}`);
  return record;
}
