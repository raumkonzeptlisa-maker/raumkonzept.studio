import type { ProjectStore } from '@interior-studio/io';
import { useCallback, useState } from 'react';
import { formatDateTime } from '@/app/format';
import { useLoaded } from '@/app/use-loaded';
import { Button } from '@/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/ui/dialog';
import { resolveConflict, syncFailure, type Choice } from './actions';
import { studioRevisions } from './remote';

interface Props {
  store: ProjectStore;
  project: { id: string; updatedAt: string };
  orgId: string;
  canEdit: boolean;
  onClose: (text?: string) => void;
}

export function ConflictDialog({ store, project, orgId, canEdit, onClose }: Props) {
  const { id } = project;
  const [busy, setBusy] = useState(false);
  const [failure, setFailure] = useState<string>();
  const load = useCallback(() => studioRevisions(orgId, id), [orgId, id]);
  const { data: revisions } = useLoaded(id, load);
  const latest = revisions?.[0];

  const choose = async (choice: Choice) => {
    setBusy(true);
    setFailure(undefined);
    try {
      onClose(await resolveConflict(store, id, choice));
    } catch (error) {
      setFailure(syncFailure(error));
      setBusy(false);
    }
  };
  const option = (choice: Choice, label: string, text: string) => (
    <li className="grid justify-items-start gap-1">
      <Button
        variant={choice === 'copy' ? 'default' : 'outline'}
        disabled={busy}
        onClick={() => void choose(choice)}
      >
        {label}
      </Button>
      <p className="text-muted-foreground">{text}</p>
    </li>
  );

  return (
    <Dialog open onOpenChange={(open) => !open && !busy && onClose()}>
      <DialogContent className="max-w-lg">
        <DialogHeader>
          <DialogTitle>Welcher Stand soll gelten?</DialogTitle>
          <DialogDescription>
            {canEdit
              ? 'Das Projekt wurde hier und im Studio geändert. Zwei Zeichnungen kann die App nicht zusammenführen.'
              : 'Das Projekt wurde hier geändert. Im Studio fehlt inzwischen das Recht dazu.'}
          </DialogDescription>
        </DialogHeader>
        <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1">
          <dt className="text-muted-foreground">Auf diesem Gerät</dt>
          <dd>zuletzt geändert {formatDateTime(project.updatedAt)}</dd>
          {latest && (
            <>
              <dt className="text-muted-foreground">Im Studio</dt>
              <dd className="wrap-anywhere">
                gespeichert {formatDateTime(latest.createdAt)}
                {latest.author !== undefined && ` von ${latest.author}`}
              </dd>
            </>
          )}
        </dl>
        <ul className="grid gap-4">
          {option(
            'copy',
            'Beide behalten',
            'Der Stand von diesem Gerät wird ein eigenes Projekt. Hier erscheint der Stand des Studios.',
          )}
          {canEdit &&
            option(
              'mine',
              'Stand von diesem Gerät übernehmen',
              'Er gilt dann für alle. Der bisherige bleibt im Studio unter „Frühere Stände“.',
            )}
          {option(
            'theirs',
            'Stand des Studios übernehmen',
            'Die Änderungen auf diesem Gerät gehen verloren.',
          )}
        </ul>
        {failure !== undefined && (
          <p role="alert" className="text-destructive">
            {failure}
          </p>
        )}
      </DialogContent>
    </Dialog>
  );
}
