import {
  adjustUnderlay,
  newId,
  placeUnderlay,
  SCALES,
  type Command,
  type UnderlayAdjustment,
  type UnderlayData,
} from '@interior-studio/core';
import { ExchangeError } from '@interior-studio/io';
import type { PDFDocumentProxy } from 'pdfjs-dist';
import { EyeIcon, EyeOffIcon, PlusIcon, Trash2Icon } from 'lucide-react';
import { useRef, useState } from 'react';
import { attempt, EXCHANGE_ERRORS } from '@/app/texts';
import { useDraft } from '@/modules/projects/drafts';
import { fileFailure } from '@/modules/projects/files';
import { readDrawing } from '@/platform/exchange';
import { Button } from '@/ui/button';
import { Field } from '@/ui/field';
import { Input } from '@/ui/input';
import { NativeSelect, NativeSelectOption } from '@/ui/native-select';
import { PercentSlider } from '@/ui/percent-slider';
import { LengthInput } from './LengthInput';
import { setPlan, usePlan } from './plan-state';
import {
  DRAWING_UNITS,
  unitOf,
  useUnderlays,
  visibleBounds,
  type LoadedUnderlay,
} from './underlays';

const ACCEPTED = '.dxf,.pdf,.png,.jpg,.jpeg,.webp';
const PDF_ERRORS: Record<string, string> = {
  password: 'Das PDF ist mit einem Passwort geschützt.',
  damaged: 'Das PDF ist beschädigt oder lässt sich nicht darstellen.',
};
/** Ein Bild ohne Maßstab beginnt zehn Meter breit. Danach richtet es sich nach einer Strecke. */
const FIRST_WIDTH = 10_000;

interface OpenedPdf {
  name: string;
  pdf: PDFDocumentProxy;
}

export function UnderlaysPanel() {
  const { session, document, plan, store, changed } = usePlan();
  const loaded = useUnderlays(plan);
  const input = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string>();
  const [note, setNote] = useState<string>();
  const [opened, setOpened] = useState<OpenedPdf>();
  if (!plan)
    return <p className="p-4 text-muted-foreground">Eine Vorlage liegt auf einem Geschoss.</p>;

  const run = (command: Command) => {
    const problem = attempt(() => session.execute(command));
    setError(problem);
    return problem;
  };
  const perform = async (action: () => Promise<void>) => {
    setBusy(true);
    setError(undefined);
    setNote(undefined);
    try {
      await action();
    } catch (reason) {
      if (reason instanceof ExchangeError) setError(EXCHANGE_ERRORS[reason.code]);
      else if (reason instanceof Error && reason.name === 'PdfError')
        setError(PDF_ERRORS[reason.message]);
      else setError(fileFailure(reason));
    } finally {
      setBusy(false);
    }
  };
  /** Nimmt die geprüfte Datei ins Projekt auf und legt sie unter den Plan. */
  const place = async (
    file: File,
    data: Pick<UnderlayData, 'kind' | 'position' | 'rotation' | 'scale'> & Partial<UnderlayData>,
  ) => {
    const { sha256, name } = await store.files.add(document.projectId, file.name, file);
    changed();
    const id = newId();
    const problem = run({
      type: 'addUnderlay',
      id,
      underlay: {
        levelId: plan.level.id,
        name: name.replace(/\.[^.]+$/, ''),
        sha256,
        opacity: 0.5,
        hidden: false,
        hiddenLayers: [],
        ...data,
      },
    });
    return problem === undefined ? id : undefined;
  };
  const addImage = async (file: File, mm?: number) => {
    let bitmap: ImageBitmap;
    try {
      bitmap = await createImageBitmap(file);
    } catch {
      throw new ExchangeError('wrong-format');
    }
    const { width, height } = bitmap;
    bitmap.close();
    const id = await place(file, {
      kind: 'image',
      position: [0, 0],
      rotation: 0,
      scale: mm ?? FIRST_WIDTH / width,
      pixels: [width, height],
    });
    if (id === undefined) return;
    if (mm !== undefined) {
      setNote('Der Maßstab folgt aus dem Blatt. Bitte an einem bekannten Maß prüfen.');
      return;
    }
    setNote(
      'Bitte eine bekannte Strecke im Plan anklicken und ihre Länge eintragen, dann stimmt der Maßstab.',
    );
    setPlan({ tool: 'select', adjusting: { id, kind: 'scale', points: [] } });
  };
  const add = (file: File) =>
    void perform(async () => {
      if (/\.pdf$/i.test(file.name)) {
        const { openPdf } = await import('./pdf-page');
        setOpened({ name: file.name.replace(/\.pdf$/i, ''), pdf: await openPdf(file) });
        return;
      }
      if (!/\.dxf$/i.test(file.name)) return addImage(file);
      const drawing = await readDrawing(file);
      const hiddenLayers = drawing.layers.flatMap(({ name, hidden }) => (hidden ? [name] : []));
      const bounds = visibleBounds(drawing, hiddenLayers);
      const { scale, known } = unitOf(drawing, bounds);
      const id = await place(file, {
        kind: 'dxf',
        ...placeUnderlay(bounds, scale),
        hiddenLayers,
      });
      if (id !== undefined && !known)
        setNote(
          `Die Datei nennt keine Einheit. Angenommen sind ${DRAWING_UNITS.find(([value]) => value === scale)![1]}. Bitte an einem bekannten Maß prüfen.`,
        );
    });

  return (
    <div className="grid content-start gap-3 p-4">
      <p className="text-muted-foreground">
        Eine Zeichnung, ein PDF oder ein Foto liegt unter dem Plan und lässt sich nachzeichnen.
        Linien einer DXF-Datei fangen den Zeiger.
      </p>
      {loaded.length > 0 && (
        <ul className="grid gap-4">
          {loaded.map((item) => (
            <UnderlayRow key={item.underlay.id} item={item} run={run} />
          ))}
        </ul>
      )}
      {opened && (
        <PdfPage
          key={opened.name}
          opened={opened}
          busy={busy}
          onCancel={() => {
            void opened.pdf.loadingTask.destroy();
            setOpened(undefined);
          }}
          onChoose={(number, scale) =>
            void perform(async () => {
              const { renderPage } = await import('./pdf-page');
              const { content, mm } = await renderPage(opened.pdf, number);
              const name = `${opened.name} Seite ${number}.png`;
              await addImage(new File([content], name, { type: 'image/png' }), mm * scale);
              void opened.pdf.loadingTask.destroy();
              setOpened(undefined);
            })
          }
        />
      )}
      {note !== undefined && <p role="status">{note}</p>}
      {error !== undefined && (
        <p role="alert" className="text-destructive">
          {error}
        </p>
      )}
      <Button
        variant="outline"
        size="sm"
        className="justify-self-start"
        disabled={!session.editable || busy}
        onClick={() => input.current?.click()}
      >
        <PlusIcon /> Vorlage aus Datei
      </Button>
      <input
        ref={input}
        type="file"
        accept={ACCEPTED}
        hidden
        data-testid="underlay-file"
        onChange={(event) => {
          const file = event.target.files?.[0];
          event.target.value = '';
          if (file) add(file);
        }}
      />
    </div>
  );
}

function PdfPage({
  opened,
  busy,
  onChoose,
  onCancel,
}: {
  opened: OpenedPdf;
  busy: boolean;
  onChoose: (page: number, scale: number) => void;
  onCancel: () => void;
}) {
  const [page, setPage] = useState(1);
  const [scale, setScale] = useState<number>(100);
  const count = opened.pdf.numPages;
  return (
    <form
      className="grid gap-3 rounded-md border p-3"
      onSubmit={(event) => {
        event.preventDefault();
        onChoose(page, scale);
      }}
    >
      <p className="font-medium">{opened.name}</p>
      <div className="grid grid-cols-2 gap-3">
        <Field label={`Seite (von ${count})`}>
          {(control) => (
            <Input
              {...control}
              type="number"
              min={1}
              max={count}
              required
              value={page || ''}
              onChange={(event) => setPage(Number(event.target.value))}
            />
          )}
        </Field>
        <Field label="Maßstab auf dem Blatt">
          {(control) => (
            <NativeSelect
              {...control}
              value={scale}
              onChange={(event) => setScale(Number(event.target.value))}
            >
              {[...new Set([...SCALES, 200, 250, 500])]
                .sort((a, b) => a - b)
                .map((value) => (
                  <NativeSelectOption key={value} value={value}>
                    1:{value}
                  </NativeSelectOption>
                ))}
            </NativeSelect>
          )}
        </Field>
      </div>
      <div className="flex gap-2">
        <Button type="submit" size="sm" disabled={busy}>
          Seite übernehmen
        </Button>
        <Button type="button" size="sm" variant="outline" onClick={onCancel}>
          Abbrechen
        </Button>
      </div>
    </form>
  );
}

const ADJUSTMENTS: Record<UnderlayAdjustment['kind'], [label: string, steps: [string, string]]> = {
  scale: [
    'Maßstab nach Strecke',
    ['Im Plan den Anfang einer bekannten Strecke anklicken.', 'Ihr Ende anklicken.'],
  ],
  straighten: [
    'Gerade richten',
    [
      'Zwei Punkte auf einer Linie anklicken, die waagerecht oder senkrecht sein soll.',
      'Den zweiten Punkt anklicken.',
    ],
  ],
  move: [
    'Verschieben',
    ['Einen Punkt der Vorlage anklicken.', 'Die Stelle im Plan anklicken, auf die er gehört.'],
  ],
};

function UnderlayRow({
  item: { underlay, content },
  run,
}: {
  item: LoadedUnderlay;
  run: (command: Command) => string | undefined;
}) {
  const { session, adjusting } = usePlan();
  const { id } = underlay;
  const update = (changes: Partial<UnderlayData>) => run({ type: 'updateUnderlay', id, changes });
  const name = useDraft(underlay.name, (text) =>
    text.trim() ? update({ name: text.trim() }) : 'Ein Name ist nötig.',
  );
  const active = adjusting?.id === id ? adjusting : undefined;
  const [from, to] = active?.points ?? [];
  const drawing = content && 'drawing' in content ? content.drawing : undefined;
  const skipped = Object.entries(drawing?.skipped ?? {});
  const hidden = new Set(underlay.hiddenLayers);
  const unit = DRAWING_UNITS.find(([value]) => value === underlay.scale);
  return (
    <li className="grid gap-2 border-b pb-4 last:border-0">
      <div className="flex items-center gap-1">
        <Input
          {...name.input}
          aria-label="Name der Vorlage"
          aria-invalid={name.error !== undefined}
          disabled={!session.editable}
          className="min-w-0 flex-1"
        />
        <Button
          variant="ghost"
          size="icon-sm"
          aria-pressed={underlay.hidden}
          aria-label={`${underlay.name} ausblenden`}
          title={underlay.hidden ? 'Einblenden' : 'Ausblenden'}
          disabled={!session.editable}
          onClick={() => update({ hidden: !underlay.hidden })}
        >
          {underlay.hidden ? <EyeOffIcon /> : <EyeIcon />}
        </Button>
        <Button
          variant="ghost"
          size="icon-sm"
          aria-label={`${underlay.name} entfernen`}
          title="Entfernen. Die Datei bleibt bei den Projektdateien."
          disabled={!session.editable}
          onClick={() => run({ type: 'removeUnderlay', id })}
        >
          <Trash2Icon />
        </Button>
      </div>
      {name.error !== undefined && <p className="text-xs text-destructive">{name.error}</p>}
      {content === null && (
        <p role="alert" className="text-warning">
          Die Datei fehlt im Projekt oder ist beschädigt.
        </p>
      )}
      <PercentSlider
        label="Deckkraft"
        min={10}
        value={underlay.opacity}
        disabled={!session.editable}
        onChange={(opacity) => void update({ opacity: Math.round(opacity * 100) / 100 })}
      />
      {underlay.kind === 'dxf' && (
        <label className="flex items-center gap-2">
          Einheit der Zeichnung
          <NativeSelect
            size="sm"
            value={unit?.[0] ?? ''}
            disabled={!session.editable}
            onChange={(event) => update({ scale: Number(event.target.value) })}
          >
            {!unit && (
              <NativeSelectOption value="" disabled>
                nach Strecke
              </NativeSelectOption>
            )}
            {DRAWING_UNITS.map(([value, label]) => (
              <NativeSelectOption key={value} value={value}>
                {label}
              </NativeSelectOption>
            ))}
          </NativeSelect>
        </label>
      )}
      <div className="flex flex-wrap gap-1">
        {(Object.keys(ADJUSTMENTS) as UnderlayAdjustment['kind'][]).map((kind) => (
          <Button
            key={kind}
            size="sm"
            variant={active?.kind === kind ? 'secondary' : 'outline'}
            aria-pressed={active?.kind === kind}
            disabled={!session.editable || !content || underlay.hidden}
            onClick={() =>
              setPlan({
                tool: 'select',
                adjusting: active?.kind === kind ? undefined : { id, kind, points: [] },
              })
            }
          >
            {ADJUSTMENTS[kind][0]}
          </Button>
        ))}
      </div>
      {active && !to && <p role="status">{ADJUSTMENTS[active.kind][1][from ? 1 : 0]}</p>}
      {active?.kind === 'scale' && from && to && (
        <LengthInput
          key={to.join()}
          label="Wirkliche Länge"
          value={Math.hypot(to[0] - from[0], to[1] - from[1])}
          min={1}
          max={10_000_000}
          onChange={(length) => {
            const changes = adjustUnderlay(underlay, { kind: 'scale', length }, from, to);
            const problem = changes && update(changes);
            if (problem === undefined) setPlan({ adjusting: undefined });
            return problem;
          }}
        />
      )}
      {drawing && drawing.layers.length > 1 && (
        <details>
          <summary className="cursor-pointer">
            Ebenen der Zeichnung ({drawing.layers.length - hidden.size} von {drawing.layers.length}{' '}
            sichtbar)
          </summary>
          <ul className="mt-2 grid max-h-60 gap-1 overflow-auto">
            {drawing.layers.map(({ name: layer }) => (
              <li key={layer}>
                <label className="flex items-center gap-2">
                  <input
                    type="checkbox"
                    checked={!hidden.has(layer)}
                    disabled={!session.editable}
                    onChange={(event) =>
                      update({
                        hiddenLayers: event.target.checked
                          ? underlay.hiddenLayers.filter((other) => other !== layer)
                          : [...underlay.hiddenLayers, layer],
                      })
                    }
                  />
                  {layer}
                </label>
              </li>
            ))}
          </ul>
        </details>
      )}
      {skipped.length > 0 && (
        <p className="text-xs text-muted-foreground">
          Nicht dargestellt: {skipped.map(([type, count]) => `${count} x ${type}`).join(', ')}
        </p>
      )}
    </li>
  );
}
