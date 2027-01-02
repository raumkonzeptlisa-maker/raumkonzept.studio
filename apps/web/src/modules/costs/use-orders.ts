import { RECORD_BATCH } from '@interior-studio/contracts';
import {
  sourcesOf,
  type ProjectDocument,
  type Purchase,
  type StoredRecord,
} from '@interior-studio/core';
import type { RecordRegister } from '@interior-studio/io';
import { useCallback } from 'react';
import { useLoaded } from '@/app/use-loaded';
import type { LibraryPlace } from '@/modules/library/places';
import { findAll } from '@/modules/library/registers';
import { useOpenProject } from '@/modules/projects/project-context';

/** `left`: liegt nur auf diesem Gerät, obwohl das Projekt im Studio ist. */
export type OrderRecord = StoredRecord<'order'> & { left?: boolean };

/** Einkaufspreise aller Artikel eines Projekts. */
async function purchasesOf(register: RecordRegister, sources: readonly string[]) {
  const found = new Map<string, Purchase>();
  for (let at = 0; at < sources.length; at += RECORD_BATCH) {
    const ids = sources.slice(at, at + RECORD_BATCH);
    for (const { id, fields } of await findAll(register, 'purchase', { ids }))
      found.set(id, fields);
  }
  return found;
}

/** Bestellungen und Einkaufspreise eines Projekts. Ohne das Recht darauf wird nichts gelesen. */
export function useOrders(place: LibraryPlace | undefined, document: ProjectDocument) {
  const { store } = useOpenProject();
  const { projectId } = document;
  const readable = place?.can('order', 'read') ?? false;
  const sources = sourcesOf(document).sort().join(' ');
  const load = useCallback(async () => {
    const { register, orgId } = place!;
    const [orders, purchases] = await Promise.all([
      findAll(register, 'order', { project: projectId }),
      purchasesOf(register, sources.split(' ').filter(Boolean)),
    ]);
    const known = new Set(orders.map(({ id }) => id));
    // Was nicht ins Studio konnte, weil dort schon eine andere Bestellung dieselbe Nummer trägt.
    const left = orgId
      ? (await findAll(store.records, 'order', { project: projectId })).filter(
          ({ id }) => !known.has(id),
        )
      : [];
    const all: OrderRecord[] = [...orders, ...left.map((order) => ({ ...order, left: true }))];
    all.sort((a, b) => b.fields.number.localeCompare(a.fields.number, 'de', { numeric: true }));
    return { orders: all, purchases };
  }, [place, projectId, sources, store]);
  const key = readable ? `${place!.id} ${projectId} ${sources}` : undefined;
  return useLoaded(key, readable ? load : undefined);
}
