import type { StudioProject } from '@interior-studio/contracts';
import type { ProjectStore, ProjectSummary } from '@interior-studio/io';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useStudios } from '@/app/studios';
import { messageOf } from '@/app/texts';
import { sync } from '@/modules/studio/actions';
import { studioProjects } from '@/modules/studio/remote';
import { projectRows } from './rows';

const NOTHING: ReadonlyMap<string, StudioProject[]> = new Map();

/**
 * Alle Projekte von diesem Gerät und aus den Studios. Was sich ohne Rückfrage abgleichen lässt,
 * wird dabei abgeglichen. Alles andere entscheidet, wer das Projekt öffnet.
 */
export function useProjects(store: ProjectStore) {
  const studios = useStudios();
  const [local, setLocal] = useState<ProjectSummary[]>();
  const [loaded, setLoaded] = useState<ReadonlyMap<string, StudioProject[]>>(NOTHING);
  const [failure, setFailure] = useState<string>();
  /** Studios, deren Projekte gerade nicht zu lesen sind. */
  const [unreachable, setUnreachable] = useState<string[]>([]);
  const requests = useRef(0);

  const refresh = useCallback(async () => {
    const request = ++requests.current;
    const current = () => request === requests.current;
    const projects = await store.list();
    if (current()) setLocal(projects);

    const load = async () => {
      const lists = new Map<string, StudioProject[]>();
      const failed: string[] = [];
      for (const { orgId, label } of studios) {
        try {
          lists.set(orgId, await studioProjects(orgId));
        } catch {
          failed.push(label);
        }
      }
      if (current()) {
        setLoaded(lists);
        setUnreachable(failed);
      }
      return lists;
    };
    const waiting = projectRows(projects, studios, await load()).filter(
      ({ state, studio }) => state === 'newer' || (state === 'changed' && studio?.canEdit),
    );
    for (const { id, home } of waiting) {
      if (!current()) return;
      // Was hier scheitert, bleibt mit seinem Zustand in der Liste stehen.
      if (home) await sync(store, id, home).catch(() => undefined);
    }
    if (waiting.length === 0 || !current()) return;
    const after = await store.list();
    if (current()) setLocal(after);
    if (current()) await load();
  }, [store, studios]);

  useEffect(() => {
    const update = () => {
      refresh().catch((error: unknown) => setFailure(messageOf(error)));
    };
    update();
    // Ein anderes Fenster kann Projekte geändert haben.
    window.addEventListener('focus', update);
    window.addEventListener('online', update);
    const counter = requests;
    return () => {
      // Eine Antwort nach dem Verlassen der Seite zählt nicht mehr.
      counter.current += 1;
      window.removeEventListener('focus', update);
      window.removeEventListener('online', update);
    };
  }, [refresh]);

  const projects = useMemo(
    () => local && projectRows(local, studios, loaded),
    [local, studios, loaded],
  );
  return { projects, studios, unreachable, failure, refresh };
}
