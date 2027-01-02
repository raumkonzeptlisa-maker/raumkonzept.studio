import {
  newId,
  type RecordFields,
  type RecordKind,
  type StoredRecord,
} from '@interior-studio/core';
import { useCallback } from 'react';
import { useLoaded } from '@/app/use-loaded';
import type { LibraryPlace } from './places';

/** Ein Eintrag, den es je Ort oder je Projekt nur einmal gibt. */
export function useSingle<K extends RecordKind>(
  place: LibraryPlace | undefined,
  kind: K,
  project?: string,
) {
  const readable = place?.can(kind, 'read') ?? false;
  const load = useCallback(async () => {
    const query = { ...(project && { project }), limit: 1, offset: 0 };
    const { records } = await place!.register.find(kind, query);
    return { record: records[0] as StoredRecord<K> | undefined };
  }, [place, kind, project]);
  const key = readable ? `${place!.id} ${kind} ${project ?? ''}` : undefined;
  const { data, failure, refresh } = useLoaded(key, readable ? load : undefined);
  const save = async (fields: RecordFields[K], base: StoredRecord<K> | undefined) => {
    await place!.register.save(kind, [
      { id: base?.id ?? project ?? newId(), version: base?.version ?? 0, fields },
    ]);
    return refresh();
  };
  return { record: data?.record, loaded: data !== undefined, failure, refresh, save };
}
