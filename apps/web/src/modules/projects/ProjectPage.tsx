import { ProjectSession, type ProjectStore, type ProjectSummary } from '@interior-studio/io';
import { useCallback, useEffect, useRef, useState } from 'react';
import { useAccount } from '@/app/account';
import { DASHBOARD_HREF } from '@/app/route';
import { useStudios } from '@/app/studios';
import { API_ERRORS, describeFailure } from '@/app/texts';
import { download, syncFailure } from '@/modules/studio/actions';
import { useProjectSync } from '@/modules/studio/use-project-sync';
import { closeWindow, onWindowClose } from '@/platform/desktop';
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '@/ui/alert-dialog';
import { Button } from '@/ui/button';
import { commitDrafts, releaseDrafts } from './drafts';
import type { WorkspaceId } from './layout';
import { ProjectContext } from './project-context';
import { Workspace } from './Workspace';

type Opened =
  | {
      session: ProjectSession;
      otherNumbers: ReadonlySet<string>;
      link: ProjectSummary['studio'];
    }
  | { failure: string; missing?: boolean };

async function open(store: ProjectStore, id: string): Promise<Opened> {
  const projects = await store.list();
  const link = projects.find((project) => project.id === id)?.studio;
  const session = await ProjectSession.open(store, id, undefined, {
    readOnly: link !== undefined && !link.canEdit,
  });
  if (!(session instanceof ProjectSession)) {
    return { failure: describeFailure(session), missing: session.status === 'not-found' };
  }
  const others = projects.filter((project) => project.id !== id);
  const otherNumbers = new Set(others.map((project) => project.number));
  return { session, otherNumbers, link };
}

interface Props {
  store: ProjectStore;
  id: string;
  workspace?: WorkspaceId | undefined;
}

/** Lädt ein Projekt und hält es offen. Ein Wechsel der Kennung braucht eine neue Instanz (`key`). */
export function ProjectPage({ store, id, workspace = 'project' }: Props) {
  const [opened, setOpened] = useState<Opened>();
  const [notice, setNotice] = useState<string>();
  const active = useRef(true);
  const reload = useCallback(
    async (text?: string) => {
      const result = await open(store, id).catch((error: unknown) => ({ failure: String(error) }));
      if (!active.current) return;
      releaseDrafts();
      setOpened(result);
      if (text !== undefined) setNotice(text);
    },
    [store, id],
  );
  useEffect(() => {
    active.current = true;
    void reload();
    return () => {
      active.current = false;
    };
  }, [reload]);

  // Was nicht auf dem Gerät liegt, kann im Studio liegen.
  const account = useAccount();
  const studios = useStudios();
  const missing = opened !== undefined && 'missing' in opened && opened.missing === true;
  const searching = missing && (account.status === 'loading' || studios.length > 0);
  useEffect(() => {
    if (!missing || studios.length === 0) return;
    download(store, id, studios).then(
      (found) =>
        found ? reload() : active.current && setOpened({ failure: API_ERRORS['not-found'] }),
      (error: unknown) => active.current && setOpened({ failure: syncFailure(error) }),
    );
  }, [missing, studios, store, id, reload]);

  const session = opened && 'session' in opened ? opened.session : undefined;
  const link = opened && 'session' in opened ? opened.link : undefined;
  const { connection, changed } = useProjectSync({ store, id, session, link, reload });

  const [closing, setClosing] = useState(false);
  useLeaveGuard(session, setClosing);

  if (!opened || searching) {
    return <p className="p-6 text-muted-foreground">Projekt wird geöffnet …</p>;
  }
  if ('failure' in opened) {
    return (
      <main className="grid max-w-xl justify-items-start gap-4 p-6">
        <h1 className="text-xl font-semibold">Projekt nicht geöffnet</h1>
        <p role="alert">{opened.failure}</p>
        <Button asChild>
          <a href={DASHBOARD_HREF}>Zur Projektübersicht</a>
        </Button>
      </main>
    );
  }
  return (
    <ProjectContext value={{ ...opened, store, studio: connection, changed, reload }}>
      <Workspace workspace={workspace} notice={notice} onNoticeClose={() => setNotice(undefined)} />
      <AlertDialog open={closing} onOpenChange={setClosing}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Ohne Speichern schließen?</AlertDialogTitle>
            <AlertDialogDescription>
              Die letzten Änderungen an diesem Projekt ließen sich nicht speichern. Beim Schließen
              gehen sie verloren.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Zurück zum Projekt</AlertDialogCancel>
            <AlertDialogAction variant="destructive" onClick={closeWindow}>
              Ohne Speichern schließen
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </ProjectContext>
  );
}

/** Übernimmt begonnene Eingaben beim Verlassen und warnt, solange etwas nicht gespeichert ist. */
function useLeaveGuard(
  session: ProjectSession | undefined,
  askBeforeClosing: (ask: boolean) => void,
): void {
  useEffect(() => {
    if (!session) return undefined;
    const beforeUnload = (event: BeforeUnloadEvent) => {
      commitDrafts();
      if (session.getState().save !== 'saved') event.preventDefault();
    };
    const hidden = () => {
      if (document.visibilityState === 'hidden') commitDrafts();
    };
    const removeCloseGuard = onWindowClose(async () => {
      commitDrafts();
      const saved = await session.flush();
      if (!saved) askBeforeClosing(true);
      return saved;
    });
    // Wer das Panel „Dateien“ verfehlt, soll die App nicht gegen die Datei tauschen.
    const refuseDrop = (event: DragEvent) => {
      if (!event.dataTransfer?.types.includes('Files')) return;
      event.preventDefault();
      if (event.type === 'dragover') event.dataTransfer.dropEffect = 'none';
    };
    window.addEventListener('dragover', refuseDrop);
    window.addEventListener('drop', refuseDrop);
    window.addEventListener('beforeunload', beforeUnload);
    document.addEventListener('visibilitychange', hidden);
    return () => {
      removeCloseGuard();
      window.removeEventListener('dragover', refuseDrop);
      window.removeEventListener('drop', refuseDrop);
      window.removeEventListener('beforeunload', beforeUnload);
      document.removeEventListener('visibilitychange', hidden);
    };
  }, [session, askBeforeClosing]);
}
