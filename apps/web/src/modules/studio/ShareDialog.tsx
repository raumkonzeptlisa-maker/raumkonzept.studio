import { can } from '@interior-studio/contracts';
import type { ProjectStore } from '@interior-studio/io';
import { useCallback, useMemo, useState } from 'react';
import { useStudios } from '@/app/studios';
import { describeAttachments, messageOf } from '@/app/texts';
import { useLoaded } from '@/app/use-loaded';
import { setNumber } from '@/modules/projects/project-actions';
import { Button } from '@/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/ui/dialog';
import { Field } from '@/ui/field';
import { NativeSelect, NativeSelectOption } from '@/ui/native-select';
import { numberForStudio, share, syncFailure } from './actions';

interface Props {
  store: ProjectStore;
  project: { id: string; number: string; title: string };
  /** `text` beschreibt das Ergebnis. Ohne Text wurde abgebrochen. */
  onClose: (text?: string) => void;
}

export function useShareTargets() {
  return useStudios().filter(({ role }) => can(role, 'project.edit'));
}

export function ShareDialog({ store, project, onClose }: Props) {
  const targets = useShareTargets();
  const [chosen, setChosen] = useState<string>();
  const [busy, setBusy] = useState(false);
  const [failure, setFailure] = useState<string>();
  const target = targets.find(({ orgId }) => orgId === chosen) ?? targets[0];
  const { id, number: ownNumber } = project;
  const orgId = target?.orgId;
  const { data: number, failure: unreachable } = useLoaded(
    orgId,
    useMemo(
      () =>
        orgId === undefined
          ? undefined
          : () => numberForStudio(store, orgId, { id, number: ownNumber }),
      [store, orgId, id, ownNumber],
    ),
  );
  const { data: attached } = useLoaded(
    id,
    useCallback(() => attachedTo(store, id), [store, id]),
  );

  const submit = async () => {
    if (!target || number === undefined) return;
    setBusy(true);
    setFailure(undefined);
    try {
      if (number !== project.number) await setNumber(store, project.id, number);
      const outcome = await share(store, project.id, target.orgId);
      onClose(
        outcome === 'conflict'
          ? `„${project.title}“ gibt es in ${target.label} schon mit einem anderen Stand.`
          : `„${project.title}“ liegt jetzt in ${target.label}.`,
      );
    } catch (error) {
      // Die Verbindung steht schon fest. Der nächste Abgleich macht dort weiter.
      setFailure(`${syncFailure(error)} Die App versucht es beim nächsten Abgleich weiter.`);
      setBusy(false);
    }
  };

  return (
    <Dialog open onOpenChange={(open) => !open && !busy && onClose()}>
      <DialogContent className="max-w-lg">
        <DialogHeader>
          <DialogTitle>„{project.title}“ ins Studio legen</DialogTitle>
          <DialogDescription>
            Danach sehen alle Mitglieder das Projekt mit Kundendaten, Dateien, Aufgaben, Terminen
            und Angeboten. Die Kalkulation sehen nur Mitglieder mit dem Recht auf Einkaufspreise.
            Auf diesem Gerät bleibt es auch ohne Verbindung nutzbar.
          </DialogDescription>
        </DialogHeader>
        {targets.length > 1 && (
          <Field label="Studio">
            {(control) => (
              <NativeSelect
                {...control}
                value={target?.orgId}
                disabled={busy}
                onChange={(event) => setChosen(event.target.value)}
              >
                {targets.map(({ orgId, label }) => (
                  <NativeSelectOption key={orgId} value={orgId}>
                    {label}
                  </NativeSelectOption>
                ))}
              </NativeSelect>
            )}
          </Field>
        )}
        {attached && <p>Mit ins Studio kommen: {attached}.</p>}
        {number !== undefined && number !== project.number && (
          <p>
            Die Nummer {project.number} ist dort schon vergeben. Das Projekt bekommt die Nummer{' '}
            {number}.
          </p>
        )}
        {(failure ?? unreachable) !== undefined && (
          <p role="alert" className="text-destructive">
            {failure ?? unreachable}
          </p>
        )}
        <DialogFooter>
          <Button variant="outline" disabled={busy} onClick={() => onClose()}>
            Abbrechen
          </Button>
          <Button disabled={busy || number === undefined} onClick={() => void submit()}>
            {busy ? 'Wird übertragen …' : 'Ins Studio legen'}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

const attachedTo = (store: ProjectStore, id: string): Promise<string> =>
  store.attachments(id).then(describeAttachments, messageOf);
