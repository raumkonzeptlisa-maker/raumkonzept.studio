import {
  planSheet,
  SCALES,
  type LevelPlan,
  type Paper,
  type Scale,
  type SheetOptions,
} from '@interior-studio/core';
import { safeFileName, writePdf } from '@interior-studio/io';
import { useState } from 'react';
import { commitDrafts } from '@/modules/projects/drafts';
import { projectOf } from '@/modules/projects/project-context';
import { messageOf } from '@/app/texts';
import { saveFile } from '@/platform/files';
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
import { usePlan } from './plan-state';

const date = new Intl.DateTimeFormat('de-DE', { dateStyle: 'long' });

interface Props {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  plan: LevelPlan;
}

export function PdfDialog({ open, onOpenChange, plan }: Props) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        {open && <Content plan={plan} close={() => onOpenChange(false)} />}
      </DialogContent>
    </Dialog>
  );
}

function Content({ plan, close }: { plan: LevelPlan; close: () => void }) {
  const { session, document, scale: preferred } = usePlan();
  const [scale, setScale] = useState<Scale>(preferred);
  const [paper, setPaper] = useState<Paper>('A4');
  const [landscape, setLandscape] = useState(true);
  const [withClient, setWithClient] = useState(false);
  const [error, setError] = useState<string>();
  const project = projectOf(document);
  const client =
    project.clientId === undefined ? undefined : document.entities.clients[project.clientId];
  const options: SheetOptions = {
    levelId: plan.level.id,
    scale,
    paper,
    landscape,
    date: date.format(new Date()),
    client: withClient ? client?.name : undefined,
  };
  const { fits } = planSheet(document, options);

  const save = async () => {
    commitDrafts();
    setError(undefined);
    const sheet = planSheet(session.getState().history.document, options);
    const title = `${project.number} ${project.title} Grundriss ${plan.level.name}`;
    const { bytes, replaced } = writePdf([sheet], { title, at: new Date() });
    const file = new Blob([bytes], { type: 'application/pdf' });
    try {
      const written = await saveFile(safeFileName(`${title} 1-${scale}`, '.pdf'), file);
      if (!written) return;
      if (replaced.length === 0) return close();
      setError(
        `Gespeichert. Diese Zeichen kennt das PDF nicht und zeigt sie vereinfacht: ${replaced.join(' ')}`,
      );
    } catch (failure) {
      setError(messageOf(failure));
    }
  };

  return (
    <form
      className="grid gap-4"
      onSubmit={(event) => {
        event.preventDefault();
        void save();
      }}
    >
      <DialogHeader>
        <DialogTitle>Plan als PDF</DialogTitle>
        <DialogDescription>
          {plan.level.name}, mit allen sichtbaren Ebenen. Beim Drucken „Originalgröße“ oder 100 %
          wählen, dann stimmt der Maßstab.
        </DialogDescription>
      </DialogHeader>
      <div className="grid grid-cols-3 gap-3">
        <Field label="Maßstab">
          {(control) => (
            <NativeSelect
              {...control}
              value={scale}
              onChange={(event) => setScale(Number(event.target.value) as Scale)}
            >
              {SCALES.map((value) => (
                <NativeSelectOption key={value} value={value}>
                  1:{value}
                </NativeSelectOption>
              ))}
            </NativeSelect>
          )}
        </Field>
        <Field label="Papier">
          {(control) => (
            <NativeSelect
              {...control}
              value={paper}
              onChange={(event) => setPaper(event.target.value as Paper)}
            >
              <NativeSelectOption value="A4">A4</NativeSelectOption>
              <NativeSelectOption value="A3">A3</NativeSelectOption>
            </NativeSelect>
          )}
        </Field>
        <Field label="Ausrichtung">
          {(control) => (
            <NativeSelect
              {...control}
              value={landscape ? 'quer' : 'hoch'}
              onChange={(event) => setLandscape(event.target.value === 'quer')}
            >
              <NativeSelectOption value="quer">Querformat</NativeSelectOption>
              <NativeSelectOption value="hoch">Hochformat</NativeSelectOption>
            </NativeSelect>
          )}
        </Field>
      </div>
      {client && (
        <label className="flex items-center gap-2">
          <input
            type="checkbox"
            checked={withClient}
            onChange={(event) => setWithClient(event.target.checked)}
          />
          Name des Kunden in den Plankopf schreiben
        </label>
      )}
      {!fits && (
        <p role="status" className="text-warning">
          Der Plan ragt in diesem Maßstab über den Rand des Blatts. Größeres Papier, eine andere
          Ausrichtung oder einen kleineren Maßstab wählen.
        </p>
      )}
      {error !== undefined && <p role="alert">{error}</p>}
      <DialogFooter>
        <Button type="button" variant="outline" onClick={close}>
          Schließen
        </Button>
        <Button type="submit">PDF speichern</Button>
      </DialogFooter>
    </form>
  );
}
