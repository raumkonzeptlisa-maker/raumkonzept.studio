import type { ProjectStore } from '@interior-studio/io';
import { useCallback, useState } from 'react';
import { formatDateTime } from '@/app/format';
import { useLoaded } from '@/app/use-loaded';
import { Button } from '@/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/ui/dialog';
import { copyRevision, syncFailure } from './actions';
import { studioRevisions } from './remote';

interface Props {
  store: ProjectStore;
  projectId: string;
  orgId: string;
  onClose: () => void;
}

export function RevisionsDialog({ store, projectId, orgId, onClose }: Props) {
  const load = useCallback(() => studioRevisions(orgId, projectId), [orgId, projectId]);
  const { data: revisions, failure } = useLoaded(projectId, load);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<{ error: boolean; text: string }>();

  const copy = async (revision: number) => {
    setBusy(true);
    setNotice(undefined);
    try {
      const number = await copyRevision(store, orgId, projectId, revision);
      setNotice({
        error: false,
        text: `Stand ${revision} liegt jetzt als Projekt ${number} auf diesem Gerät.`,
      });
    } catch (error) {
      setNotice({ error: true, text: syncFailure(error) });
    }
    setBusy(false);
  };

  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="max-h-[90vh] max-w-lg overflow-auto">
        <DialogHeader>
          <DialogTitle>Frühere Stände</DialogTitle>
          <DialogDescription>
            Ein früherer Stand öffnet sich als eigenes Projekt auf diesem Gerät. Das aktuelle bleibt
            unverändert. Wird in kurzer Folge gespeichert, bleibt nur der letzte Stand.
          </DialogDescription>
        </DialogHeader>
        {failure !== undefined && <p role="alert">{failure}</p>}
        {revisions && (
          <ul aria-label="Stände" className="grid divide-y rounded-md border">
            {revisions.map(({ revision, createdAt, author }, index) => (
              <li key={revision} className="flex items-center gap-3 px-3 py-2">
                <div className="min-w-0 flex-1">
                  <p className="font-medium">
                    Stand {revision}
                    {index === 0 && ' (aktuell)'}
                  </p>
                  <p className="text-xs wrap-anywhere text-muted-foreground">
                    {formatDateTime(createdAt)}
                    {author !== undefined && ` · ${author}`}
                  </p>
                </div>
                <Button
                  variant="outline"
                  size="sm"
                  disabled={busy}
                  aria-label={`Stand ${revision} als Kopie anlegen`}
                  onClick={() => void copy(revision)}
                >
                  Als Kopie anlegen
                </Button>
              </li>
            ))}
          </ul>
        )}
        {notice && (
          <p
            role={notice.error ? 'alert' : 'status'}
            className={notice.error ? 'text-destructive' : undefined}
          >
            {notice.text}
          </p>
        )}
      </DialogContent>
    </Dialog>
  );
}
