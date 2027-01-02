import { categoriesSchema, foundRecordsSchema, RECORD_BATCH } from '@interior-studio/contracts';
import { PROJECT_RECORDS, type RecordKind, type StoredRecord } from '@interior-studio/core';
import type { RecordRegister } from '@interior-studio/io';
import { api, ApiError } from '@/app/api';

export function studioRecords(orgId: string): RecordRegister {
  const path = `orgs/${orgId}/records`;
  return {
    find: (kind, query) => api.ask(`${path}/${kind}/find`, query, foundRecordsSchema(kind)),
    categories: async (kind) =>
      (await api.get(`${path}/${kind}/categories`, categoriesSchema)).categories,
    save: (kind, records) => api.put(`${path}/${kind}`, { records }),
    archive: (kind, id, version, archived) =>
      api.patch(`${path}/${kind}/${id}`, { version, archived }),
    remove: (kind, id, version) => api.remove(`${path}/${kind}/${id}`, { version }),
    upload: async (content) => {
      const digest = await crypto.subtle.digest('SHA-256', await content.arrayBuffer());
      const sha256 = Array.from(new Uint8Array(digest), (byte) =>
        byte.toString(16).padStart(2, '0'),
      ).join('');
      await api.upload(`orgs/${orgId}/contents/${sha256}`, content);
      return sha256;
    },
    download: (sha256) => api.download(`orgs/${orgId}/contents/${sha256}`),
  };
}

/** Liest auch lange Listen vollständig. */
export async function findAll<K extends RecordKind>(
  register: RecordRegister,
  kind: K,
  query: { project?: string; ids?: string[]; archived?: boolean } = {},
): Promise<StoredRecord<K>[]> {
  const all: StoredRecord<K>[] = [];
  for (;;) {
    const page = { ...query, limit: RECORD_BATCH, offset: all.length };
    const { records, total } = await register.find(kind, page);
    all.push(...records);
    if (records.length === 0 || all.length >= total) return all;
  }
}

/** Kalkulation, Angebote, Bestellungen und Kosten eines Projekts. Was die Person nicht sehen darf, fehlt. */
export async function projectRecords(
  register: RecordRegister,
  project: string,
): Promise<StoredRecord[]> {
  const all: StoredRecord[] = [];
  for (const kind of PROJECT_RECORDS) {
    try {
      all.push(...(await findAll(register, kind, { project })));
    } catch (error) {
      if (!(error instanceof ApiError && error.code === 'forbidden')) throw error;
    }
  }
  return all;
}
