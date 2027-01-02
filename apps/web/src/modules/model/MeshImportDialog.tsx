import {
  guessSetup,
  meshFormatOf,
  sizeOf,
  type MeshFile,
  type MeshSetup,
  type UpAxis,
} from '@interior-studio/render/mesh-file';
import { useState } from 'react';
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

const UNITS: readonly [millimetres: number, label: string][] = [
  [1, 'Millimeter'],
  [10, 'Zentimeter'],
  [1000, 'Meter'],
  [25.4, 'Zoll'],
  [304.8, 'Fuß'],
];
const length = new Intl.NumberFormat('de-DE', { maximumFractionDigits: 1 });

export interface OpenedMesh {
  /** Name der Modelldatei mit Endung. */
  name: string;
  file: MeshFile;
}

interface Props {
  opened: OpenedMesh | undefined;
  busy: boolean;
  error: string | undefined;
  submitLabel: string;
  onClose: () => void;
  onAccept: (opened: OpenedMesh, setup: MeshSetup) => void;
}

export function MeshImportDialog({ opened, onClose, ...rest }: Props) {
  return (
    <Dialog open={opened !== undefined} onOpenChange={(open) => !open && onClose()}>
      <DialogContent>{opened && <Content opened={opened} {...rest} />}</DialogContent>
    </Dialog>
  );
}

function Content({
  opened,
  busy,
  error,
  submitLabel,
  onAccept,
}: Omit<Props, 'opened' | 'onClose'> & { opened: OpenedMesh }) {
  const { file, name } = opened;
  const [setup, setSetup] = useState(() => guessSetup(file, meshFormatOf(name)!));
  const size = sizeOf(file, setup);
  const units = UNITS.some(([value]) => value === setup.unit)
    ? UNITS
    : [...UNITS, [setup.unit, 'wie in der Datei angegeben'] as const];
  return (
    <form
      className="grid gap-4"
      onSubmit={(event) => {
        event.preventDefault();
        onAccept(opened, setup);
      }}
    >
      <DialogHeader>
        <DialogTitle>Modell übernehmen</DialogTitle>
        <DialogDescription>
          {file.unit === undefined
            ? `„${name}“ nennt keine Einheit. Bitte an den Maßen unten prüfen.`
            : `Einheit und Lage aus „${name}“ sind übernommen. Nur ändern, wenn die Maße nicht stimmen.`}
        </DialogDescription>
      </DialogHeader>
      <div className="grid grid-cols-2 gap-3">
        <Field label="Eine Einheit ist ein">
          {(control) => (
            <NativeSelect
              {...control}
              value={setup.unit}
              onChange={(event) => setSetup({ ...setup, unit: Number(event.target.value) })}
            >
              {units.map(([value, label]) => (
                <NativeSelectOption key={value} value={value}>
                  {label}
                </NativeSelectOption>
              ))}
            </NativeSelect>
          )}
        </Field>
        <Field label="Oben ist">
          {(control) => (
            <NativeSelect
              {...control}
              value={setup.up}
              onChange={(event) => setSetup({ ...setup, up: event.target.value as UpAxis })}
            >
              <NativeSelectOption value="y">die Y-Achse</NativeSelectOption>
              <NativeSelectOption value="z">die Z-Achse</NativeSelectOption>
            </NativeSelect>
          )}
        </Field>
      </div>
      <p data-testid="mesh-size" aria-live="polite">
        Breite {length.format(size[0])} mm · Tiefe {length.format(size[1])} mm · Höhe{' '}
        {length.format(size[2])} mm
      </p>
      {file.missing.length > 0 && (
        <p className="text-warning">
          Diese Dateien gehören zum Modell und fehlen: {file.missing.join(', ')}. Sie lassen sich
          zusammen mit der Modelldatei auswählen.
        </p>
      )}
      {error !== undefined && (
        <p role="alert" className="text-destructive">
          {error}
        </p>
      )}
      <DialogFooter>
        <Button type="submit" disabled={busy}>
          {submitLabel}
        </Button>
      </DialogFooter>
    </form>
  );
}
