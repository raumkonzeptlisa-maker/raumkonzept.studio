import type { Client } from '@interior-studio/core';
import { ConflictError, DURABLE, settle, type Connection } from './database';

/** Angaben zu einem Kunden. Was fehlt, ist leer, damit sich zwei Fassungen leicht vergleichen. */
export interface ClientFields {
  kind: 'private' | 'business';
  name: string;
  company: string;
  address: Client['address'];
  email: string;
  phone: string;
  notes: string;
}

export interface ClientRecord {
  id: string;
  /** Zählt mit jeder Änderung. So fällt auf, wenn inzwischen jemand anderes geändert hat. */
  version: number;
  archived: boolean;
  createdAt: string;
  updatedAt: string;
  fields: ClientFields;
}

/**
 * Ein Kundenverzeichnis, auf diesem Gerät oder in einem Studio. Passt `version` nicht mehr, wird
 * nichts geschrieben.
 */
export interface ClientRegister {
  list(): Promise<ClientRecord[]>;
  create(id: string, fields: ClientFields): Promise<void>;
  update(id: string, version: number, fields: ClientFields): Promise<void>;
  setArchived(id: string, version: number, archived: boolean): Promise<void>;
  /** Löscht endgültig. Möglich nur bei archivierten Kunden. */
  remove(id: string, version: number): Promise<void>;
}

export class IndexedDbClientStore implements ClientRegister {
  constructor(
    private readonly db: Connection,
    private readonly now = () => new Date().toISOString(),
  ) {}

  list(): Promise<ClientRecord[]> {
    return this.db.getAll('clients');
  }

  async create(id: string, fields: ClientFields): Promise<void> {
    const at = this.now();
    const tx = this.db.transaction('clients', 'readwrite', DURABLE);
    await settle(tx, async () => {
      if (await tx.store.get(id)) throw new ConflictError('Den Kunden gibt es schon.');
      await tx.store.add({
        id,
        version: 1,
        archived: false,
        createdAt: at,
        updatedAt: at,
        fields,
      });
    });
  }

  update(id: string, version: number, fields: ClientFields): Promise<void> {
    return this.change(id, version, { fields });
  }

  setArchived(id: string, version: number, archived: boolean): Promise<void> {
    return this.change(id, version, { archived });
  }

  async remove(id: string, version: number): Promise<void> {
    const tx = this.db.transaction('clients', 'readwrite', DURABLE);
    await settle(tx, async () => {
      const record = expectVersion(await tx.store.get(id), version);
      if (!record.archived) throw new ConflictError('Der Kunde ist nicht archiviert.');
      await tx.store.delete(id);
    });
  }

  private async change(
    id: string,
    version: number,
    changes: Partial<Pick<ClientRecord, 'fields' | 'archived'>>,
  ): Promise<void> {
    const tx = this.db.transaction('clients', 'readwrite', DURABLE);
    await settle(tx, async () => {
      const record = expectVersion(await tx.store.get(id), version);
      await tx.store.put({
        ...record,
        ...changes,
        version: version + 1,
        updatedAt: this.now(),
      });
    });
  }
}

function expectVersion(record: ClientRecord | undefined, version: number): ClientRecord {
  if (record?.version !== version) {
    throw new ConflictError(`Fassung ${record?.version} statt ${version}`);
  }
  return record;
}
