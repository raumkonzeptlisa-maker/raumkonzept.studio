import {
  FILE_LIMITS,
  mediaTypeOf,
  newId,
  totalSize,
  type ProjectFile,
} from '@interior-studio/core';
import type { IDBPTransaction, StoreNames } from 'idb';
import { sha256Hex } from '../hash';
import { ConflictError, DURABLE, settle, type Connection, type Schema } from './database';

/** Warum eine Datei nicht ins Projekt passt. Die Texte dazu stehen in der App. */
export class FileError extends Error {
  override name = 'FileError';
  constructor(readonly code: 'type' | 'name' | 'file-size' | 'project-size' | 'count' | 'damaged') {
    super(code);
  }
}

/** Dateien zu Projekten auf diesem Gerät. */
export interface ProjectFiles {
  list(projectId: string): Promise<ProjectFile[]>;
  /** Fügt eine Datei hinzu. Gibt es den Namen schon, entsteht eine neue Fassung. */
  add(projectId: string, name: string, content: Blob): Promise<ProjectFile>;
  /** Liefert den Inhalt, geprüft gegen seinen Fingerabdruck. */
  read(file: ProjectFile): Promise<Blob>;
  remove(id: string): Promise<void>;
}

export class IndexedDbFileStore implements ProjectFiles {
  constructor(
    private readonly db: Connection,
    private readonly now = () => new Date().toISOString(),
  ) {}

  list(projectId: string): Promise<ProjectFile[]> {
    return this.db.getAllFromIndex('files', 'project', projectId);
  }

  async add(projectId: string, original: string, content: Blob): Promise<ProjectFile> {
    // macOS liefert Umlaute zerlegt. Ohne Angleichen gäbe es „Küche.pdf“ zweimal.
    const name = original.normalize('NFC');
    const type = mediaTypeOf(name);
    if (type === undefined) throw new FileError('type');
    if (name.length > 200) throw new FileError('name');
    if (content.size > FILE_LIMITS.file) throw new FileError('file-size');
    // Eine eigene Kopie: Das Original kann sich auf dem Datenträger ändern oder verschwinden.
    const bytes = await content.arrayBuffer();
    const sha256 = await sha256Hex(new Uint8Array(bytes));
    const blob = new Blob([bytes], { type });

    const tx = this.db.transaction(['projects', 'files', 'blobs'], 'readwrite', DURABLE);
    return settle(tx, async () => {
      if (!(await tx.objectStore('projects').getKey(projectId))) {
        throw new ConflictError('Das Projekt gibt es nicht mehr.');
      }
      const files = await tx.objectStore('files').index('project').getAll(projectId);
      const versions = files
        .filter((file) => file.name === name)
        .sort((a, b) => b.version - a.version);
      // Dieselbe Datei noch einmal: Eine zweite, gleiche Fassung nützt niemandem.
      if (versions[0]?.sha256 === sha256) return versions[0];
      const file: ProjectFile = {
        id: newId(),
        projectId,
        name,
        version: (versions[0]?.version ?? 0) + 1,
        sha256,
        size: blob.size,
        addedAt: this.now(),
      };
      if (files.length >= FILE_LIMITS.count) throw new FileError('count');
      if (totalSize([...files, file]) > FILE_LIMITS.project) throw new FileError('project-size');
      await tx.objectStore('blobs').put({ sha256, content: blob });
      await tx.objectStore('files').add(file);
      return file;
    });
  }

  async read({ name, sha256 }: ProjectFile): Promise<Blob> {
    const content = (await this.db.get('blobs', sha256))?.content;
    const bytes = await content?.arrayBuffer();
    if (!bytes || (await sha256Hex(new Uint8Array(bytes))) !== sha256) {
      throw new FileError('damaged');
    }
    // Gleicher Inhalt kann unter verschiedenen Endungen vorkommen.
    return new Blob([bytes], { type: mediaTypeOf(name) ?? '' });
  }

  async remove(id: string): Promise<void> {
    const tx = this.db.transaction(['files', 'blobs', 'records'], 'readwrite', DURABLE);
    await settle(tx, async () => {
      const file = await tx.objectStore('files').get(id);
      if (!file) return;
      await tx.objectStore('files').delete(id);
      await dropUnusedBlobs(tx, [file.sha256]);
    });
  }
}

/** Entfernt Inhalte, auf die keine Datei und kein Artikel mehr verweist. */
export async function dropUnusedBlobs<Areas extends ArrayLike<StoreNames<Schema>>>(
  transaction: IDBPTransaction<Schema, Areas, 'readwrite'>,
  hashes: readonly string[],
): Promise<void> {
  const tx = transaction as unknown as IDBPTransaction<
    Schema,
    ('files' | 'blobs' | 'records')[],
    'readwrite'
  >;
  for (const sha256 of new Set(hashes)) {
    const used =
      (await tx.objectStore('files').index('sha256').count(sha256)) +
      (await tx.objectStore('records').index('files').count(sha256));
    if (used === 0) await tx.objectStore('blobs').delete(sha256);
  }
}
