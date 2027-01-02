import { CloudIcon, CloudOffIcon, CloudUploadIcon } from 'lucide-react';
import { useState } from 'react';
import { projectOf, useOpenProject } from '@/modules/projects/project-context';
import { Button } from '@/ui/button';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuTrigger,
} from '@/ui/dropdown-menu';
import { Notice } from '@/ui/notice';
import { ConflictDialog } from './ConflictDialog';
import { RevisionsDialog } from './RevisionsDialog';
import { ShareDialog, useShareTargets } from './ShareDialog';
import type { SyncState } from './use-project-sync';

const LABELS: Record<SyncState['status'], string> = {
  syncing: 'Wird abgeglichen …',
  synced: 'Im Studio',
  offline: 'Ohne Verbindung',
  conflict: 'Entscheidung nötig',
  gone: 'Nicht im Studio',
  failed: 'Nicht abgeglichen',
};

/** Steht neben dem Speicherstand in der Kopfleiste: wo das Projekt liegt und ob es dort aktuell ist. */
export function StudioButton() {
  const { session, store, document, studio, reload } = useOpenProject();
  const targets = useShareTargets();
  const [open, setOpen] = useState<'share' | 'revisions'>();
  const { id, number, title } = projectOf(document);

  if (!studio) {
    if (targets.length === 0 || !session.editable) return null;
    return (
      <>
        <Button
          variant="ghost"
          size="sm"
          onClick={() => void session.flush().then((saved) => saved && setOpen('share'))}
        >
          <CloudUploadIcon /> Ins Studio legen …
        </Button>
        {open === 'share' && (
          <ShareDialog
            store={store}
            project={{ id, number, title }}
            onClose={(text) => {
              setOpen(undefined);
              // Auch ein abgebrochener Versuch kann schon eine Verbindung angelegt haben.
              void reload(text);
            }}
          />
        )}
      </>
    );
  }
  const { state, label, orgId } = studio;
  const Icon = state.status === 'synced' || state.status === 'syncing' ? CloudIcon : CloudOffIcon;
  return (
    <>
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <Button variant="ghost" size="sm" data-testid="studio-state">
            <Icon /> {LABELS[state.status]}
          </Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end">
          <DropdownMenuLabel>{label}</DropdownMenuLabel>
          <DropdownMenuItem onSelect={() => void studio.syncNow()}>
            Jetzt abgleichen
          </DropdownMenuItem>
          {studio.studio && state.status !== 'gone' && (
            <DropdownMenuItem onSelect={() => setOpen('revisions')}>
              Frühere Stände …
            </DropdownMenuItem>
          )}
        </DropdownMenuContent>
      </DropdownMenu>
      {open === 'revisions' && (
        <RevisionsDialog {...{ store, orgId }} projectId={id} onClose={() => setOpen(undefined)} />
      )}
    </>
  );
}

/** Was eine Entscheidung braucht oder nicht ankommt. Ohne Verbindung genügt die Kopfleiste. */
export function StudioNotices() {
  const { store, document, studio, reload } = useOpenProject();
  const [deciding, setDeciding] = useState(false);
  if (!studio) return null;
  const { id, updatedAt } = projectOf(document);
  const { state, label, orgId, canEdit } = studio;

  const unlink = async () => {
    await store.unlink(id);
    await reload('Das Projekt liegt jetzt nur noch auf diesem Gerät.');
  };

  return (
    <>
      {state.status === 'conflict' && (
        <Notice
          kind="error"
          actions={
            <Button size="sm" onClick={() => setDeciding(true)}>
              Entscheiden …
            </Button>
          }
        >
          Hier und in {label} liegen verschiedene Stände. Bis zur Entscheidung bleibt beides
          unverändert.
        </Notice>
      )}
      {state.status === 'gone' && (
        <Notice
          kind="error"
          actions={
            <Button size="sm" variant="outline" onClick={() => void unlink()}>
              Nur auf diesem Gerät behalten
            </Button>
          }
        >
          Im Studio gibt es dieses Projekt nicht mehr, oder der Zugang wurde entfernt. Hier liegt es
          weiterhin.
        </Notice>
      )}
      {state.status === 'failed' && <Notice kind="error">{state.text}</Notice>}
      {deciding && (
        <ConflictDialog
          {...{ store, orgId, canEdit }}
          project={{ id, updatedAt }}
          onClose={(text) => {
            setDeciding(false);
            if (text !== undefined) void reload(text);
          }}
        />
      )}
    </>
  );
}
