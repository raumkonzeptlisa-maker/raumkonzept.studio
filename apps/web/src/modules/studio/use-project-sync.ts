import type { ProjectSession, ProjectStore, SyncOutcome } from '@interior-studio/io';
import { useCallback, useEffect, useRef, useState } from 'react';
import { useAccount } from '@/app/account';
import { useStudios, type Studio } from '@/app/studios';
import { hasDrafts } from '@/modules/projects/drafts';
import { isOffline, sync, syncFailure } from './actions';

/** Nach dem Speichern sammelt der Abgleich so lange weitere Änderungen. */
const PAUSE = 5000;

export type SyncState =
  | { status: 'syncing' | 'synced' | 'offline' | 'conflict' | 'gone' }
  | { status: 'failed'; text: string };

/** Die Verbindung eines offenen Projekts zum Studio. Fehlt, wenn es nur auf dem Gerät liegt. */
export interface ProjectStudio {
  orgId: string;
  label: string;
  /** Die Mitgliedschaft, solange jemand angemeldet ist. */
  studio: Studio | undefined;
  canEdit: boolean;
  state: SyncState;
  syncNow: () => Promise<void>;
}

const STATE: Record<Exclude<SyncOutcome, 'unlinked'>, SyncState> = {
  synced: { status: 'synced' },
  pushed: { status: 'synced' },
  pulled: { status: 'synced' },
  conflict: { status: 'conflict' },
  gone: { status: 'gone' },
};

interface Options {
  store: ProjectStore;
  id: string;
  session: ProjectSession | undefined;
  link: { orgId: string; canEdit: boolean; revision: number } | undefined;
  /** Öffnet das Projekt neu, weil auf dem Gerät jetzt ein anderer Stand liegt. */
  reload: (text?: string) => Promise<void>;
}

/** Gleicht ab: beim Öffnen, nach dem Speichern, bei Rückkehr ins Fenster und zur Verbindung. */
export function useProjectSync({ store, id, session, link, reload }: Options) {
  const account = useAccount();
  const studios = useStudios();
  const [state, setState] = useState<SyncState>({ status: 'syncing' });
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  const running = useRef(false);
  const again = useRef(false);

  const { orgId, canEdit, revision } = link ?? {};
  const studio = studios.find((candidate) => candidate.orgId === orgId);
  const member = account.status === 'signed-in';

  const run = useCallback(async () => {
    if (!session || orgId === undefined || account.status === 'loading') return;
    // Ein Lauf zur Zeit. Was währenddessen dazukommt, folgt danach.
    if (running.current) {
      again.current = true;
      return;
    }
    running.current = true;
    clearTimeout(timer.current);
    try {
      if (!studio) return setState({ status: member ? 'gone' : 'offline' });
      // Ein neuer Stand würde eine begonnene Eingabe verdrängen. Sie ist gleich gespeichert.
      if (hasDrafts() || !(await session.flush())) {
        timer.current = setTimeout(() => void run(), PAUSE);
        return;
      }
      setState((before) => (before.status === 'conflict' ? before : { status: 'syncing' }));
      const outcome = await sync(store, id, studio);
      if (outcome !== 'unlinked') setState(STATE[outcome]);
      const now = await store.snapshot(id);
      // Auch ein anderes Fenster kann einen neuen Stand geholt haben.
      const stale = now?.head !== session.savedHead && session.getState().save === 'saved';
      const arrived = revision === 0 && now?.link?.revision !== 0;
      if (stale || outcome === 'pulled') {
        await reload('Das Projekt wurde geändert. Hier steht jetzt der neue Stand.');
      } else if (arrived || now?.link?.canEdit !== canEdit) await reload();
    } catch (error) {
      setState(
        isOffline(error) ? { status: 'offline' } : { status: 'failed', text: syncFailure(error) },
      );
    } finally {
      running.current = false;
      if (again.current) {
        again.current = false;
        timer.current = setTimeout(() => void run(), 0);
      }
    }
  }, [account.status, canEdit, id, member, orgId, reload, revision, session, store, studio]);

  const later = useCallback(() => {
    clearTimeout(timer.current);
    timer.current = setTimeout(() => void run(), PAUSE);
  }, [run]);

  useEffect(() => {
    if (!session || orgId === undefined) return undefined;
    // Außerhalb des Effekts, denn der Lauf meldet seinen Zustand sofort.
    const start = setTimeout(() => void run(), 0);
    let head = session.savedHead;
    const unsubscribe = session.subscribe(() => {
      if (session.getState().save !== 'saved' || session.savedHead === head) return;
      head = session.savedHead;
      later();
    });
    const update = () => void run();
    window.addEventListener('focus', update);
    window.addEventListener('online', update);
    return () => {
      clearTimeout(start);
      clearTimeout(timer.current);
      unsubscribe();
      window.removeEventListener('focus', update);
      window.removeEventListener('online', update);
    };
  }, [session, orgId, run, later]);

  const connection: ProjectStudio | undefined = link && {
    orgId: link.orgId,
    label: studio?.label ?? 'Studio',
    studio,
    canEdit: link.canEdit,
    state,
    syncNow: run,
  };
  /** Für Änderungen außerhalb der Zeichnung, etwa an Dateien. */
  return { connection, changed: later };
}
