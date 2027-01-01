import { ProjectSession, type ClientRegister, type ProjectStore } from '@interior-studio/io';
import { useEffect, useState } from 'react';
import { DASHBOARD_HREF } from '@/app/route';
import { describeFailure } from '@/app/texts';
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
import { commitDrafts } from './drafts';
import { ProjectContext } from './project-context';
import { Workspace } from './Workspace';

type Opened =
  | { session: ProjectSession; otherNumbers: ReadonlySet<string>; clients: ClientRegister }
  | { failure: string };

async function open(store: ProjectStore, id: string): Promise<Opened> {
  const [session, projects] = await Promise.all([ProjectSession.open(store, id), store.list()]);
  if (!(session instanceof ProjectSession)) return { failure: describeFailure(session) };
  const others = projects.filter((project) => project.id !== id);
  const otherNumbers = new Set(others.map((project) => project.number));
  return { session, otherNumbers, clients: store.clients };
}

/** Lädt ein Projekt und hält es offen. Ein Wechsel der Kennung braucht eine neue Instanz (`key`). */
export function ProjectPage({ store, id }: { store: ProjectStore; id: string }) {
  const [opened, setOpened] = useState<Opened>();

  useEffect(() => {
    let active = true;
    open(store, id).then(
      (result) => active && setOpened(result),
      (error: unknown) => active && setOpened({ failure: String(error) }),
    );
    return () => {
      active = false;
    };
  }, [store, id]);

  const [closing, setClosing] = useState(false);
  useLeaveGuard(opened && 'session' in opened ? opened.session : undefined, setClosing);

  if (!opened) return <p className="p-6 text-muted-foreground">Projekt wird geöffnet …</p>;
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
    <ProjectContext value={opened}>
      <Workspace />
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
    window.addEventListener('beforeunload', beforeUnload);
    document.addEventListener('visibilitychange', hidden);
    return () => {
      removeCloseGuard();
      window.removeEventListener('beforeunload', beforeUnload);
      document.removeEventListener('visibilitychange', hidden);
    };
  }, [session, askBeforeClosing]);
}
