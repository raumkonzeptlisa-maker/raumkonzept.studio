import {
  amountOf,
  formatMoney,
  recordSchemas,
  UNITS,
  type Order,
  type Unit,
} from '@interior-studio/core';
import { orderSheets, safeFileName, writePdf } from '@interior-studio/io';
import { ChevronLeftIcon, FileDownIcon, PlusIcon, Trash2Icon } from 'lucide-react';
import { useRef, useState, type FormEvent } from 'react';
import { messageOf } from '@/app/texts';
import { UNIT_LABELS } from '@/modules/library/labels';
import type { LibraryPlace } from '@/modules/library/places';
import { commitDrafts } from '@/modules/projects/drafts';
import { saveFile } from '@/platform/files';
import { Button } from '@/ui/button';
import { Field } from '@/ui/field';
import { Input } from '@/ui/input';
import { NativeSelect, NativeSelectOption } from '@/ui/native-select';
import { Textarea } from '@/ui/textarea';
import { CellInput } from './CellInput';
import { orderStatus } from './cost-labels';
import type { OrderRecord } from './use-orders';

type Line = Order['lines'][number];
interface Props {
  record: OrderRecord;
  place: LibraryPlace;
  canEdit: boolean;
  busy: boolean;
  run: (action: () => Promise<void | string>) => Promise<void>;
  onClose: () => void;
}
const number = new Intl.NumberFormat('de-DE', { maximumFractionDigits: 4 });
const price = new Intl.NumberFormat('de-DE', {
  minimumFractionDigits: 2,
  maximumFractionDigits: 4,
});
const QUESTIONS = {
  order:
    'Danach ändert sich diese Bestellung nicht mehr, nur Lieferung, Termin und Notiz. Die App verschickt nichts selbst: Das PDF geht auf dem gewohnten Weg hinaus.',
  cancel:
    'Die Bestellung zählt danach nicht mehr, und der Bedarf ist wieder offen. Beim Lieferanten storniert die App nichts.',
  delete: 'Der Entwurf verschwindet endgültig. Seine Nummer wird wieder frei.',
} as const;
const ANSWERS = { order: 'Festhalten', cancel: 'Stornieren', delete: 'Löschen' } as const;

export function OrderDetail({ record, place, canEdit, busy, run, onClose }: Props) {
  const { fields, id, version } = record;
  const [draft, setDraft] = useState(fields);
  const latest = useRef(fields);
  const apply = (update: (before: Order) => Order) => {
    latest.current = update(latest.current);
    setDraft(latest.current);
  };
  const [error, setError] = useState<string>();
  const [asking, setAsking] = useState<keyof typeof QUESTIONS>();
  const isDraft = fields.status === 'draft';
  const editable = isDraft && canEdit;
  const tracking = canEdit && fields.status === 'ordered';
  const { register } = place;

  /** Liest den Entwurf erst, wenn angefangene Zahlen übernommen sind. */
  const withDraft = (work: (order: Order) => void) => {
    commitDrafts();
    const problem = problemOf(latest.current);
    setError(problem);
    if (problem === undefined) work(latest.current);
  };
  const store = (next: Order, text?: string) =>
    run(async () => {
      await register.save('order', [{ id, version, fields: recordSchemas.order.parse(next) }]);
      return text;
    });
  const save = (event: FormEvent) => {
    event.preventDefault();
    withDraft((order) => void store(order, 'Gespeichert.'));
  };
  const change = (changes: Partial<Order>) => apply((before) => ({ ...before, ...changes }));
  const changeLines = (update: (lines: Line[]) => Line[]) =>
    apply((before) => {
      const lines = update(before.lines).map((line) => ({
        ...line,
        net: amountOf(line.quantity, line.price),
      }));
      return { ...before, lines, net: lines.reduce((sum, { net }) => sum + net, 0) };
    });
  const changeLine = (at: number, changes: Partial<Line>) =>
    changeLines((lines) =>
      lines.map((line, index) => (index === at ? { ...line, ...changes } : line)),
    );
  const answer = (question: keyof typeof QUESTIONS) => {
    setAsking(undefined);
    if (question === 'delete')
      return void run(async () => {
        await register.remove('order', id, version);
        onClose();
      });
    if (question === 'cancel') return void store({ ...fields, status: 'cancelled' });
    withDraft((order) => void store({ ...order, status: 'ordered' }));
  };
  const savePdf = () =>
    withDraft((order) => {
      const title = `Bestellung ${order.number}${isDraft ? ' Entwurf' : ''}`;
      const { bytes, replaced } = writePdf(orderSheets(order), { title, at: new Date() });
      const file = new Blob([bytes], { type: 'application/pdf' });
      saveFile(safeFileName(title, '.pdf'), file).then(
        () =>
          replaced.length > 0 &&
          setError(
            `Diese Zeichen kennt das PDF nicht und zeigt sie vereinfacht: ${replaced.join(' ')}`,
          ),
        (reason: unknown) => setError(messageOf(reason)),
      );
    });
  const line = (key: 'supplier' | 'project', label: string, maxLength: number) => (
    <Field label={label}>
      {(control) => (
        <Input
          value={draft[key]}
          maxLength={maxLength}
          disabled={!editable}
          onChange={(event) => change({ [key]: event.target.value })}
          {...control}
        />
      )}
    </Field>
  );
  const long = (
    key: 'recipient' | 'deliverTo' | 'terms' | 'notes',
    label: string,
    maxLength: number,
    open = editable,
  ) => (
    <Field label={label}>
      {(control) => (
        <Textarea
          value={draft[key]}
          maxLength={maxLength}
          readOnly={!open}
          onChange={(event) => change({ [key]: event.target.value })}
          {...control}
        />
      )}
    </Field>
  );

  return (
    <form noValidate className="grid gap-3" onSubmit={save} data-testid="order">
      <Button
        type="button"
        variant="ghost"
        size="sm"
        className="justify-self-start"
        onClick={onClose}
      >
        <ChevronLeftIcon /> Bedarf und Bestellungen
      </Button>
      <h2 className="text-base font-semibold">
        {fields.number}{' '}
        <span className="font-normal text-muted-foreground">{orderStatus(fields)}</span>
      </h2>
      {record.left && (
        <p className="text-warning">
          Diese Bestellung liegt nur auf diesem Gerät: Im Studio trägt schon eine andere die Nummer{' '}
          {fields.number}.
        </p>
      )}
      {line('supplier', 'Lieferant', 200)}
      <div className="grid grid-cols-2 gap-3">
        <Field label="Datum">
          {(control) => (
            <Input
              type="date"
              value={draft.date}
              disabled={!editable}
              onChange={(event) => change({ date: event.target.value })}
              {...control}
            />
          )}
        </Field>
        <Field label="Zugesagter Liefertermin">
          {(control) => (
            <Input
              type="date"
              value={draft.expectedOn ?? ''}
              disabled={!editable && !tracking}
              onChange={(event) => change({ expectedOn: event.target.value || null })}
              {...control}
            />
          )}
        </Field>
      </div>
      {long('recipient', 'Anschrift des Lieferanten', 1000)}
      {long('deliverTo', 'Lieferanschrift', 1000)}
      {line('project', 'Kommission', 300)}
      <ul className="grid gap-2" aria-label="Positionen">
        {draft.lines.map((row, index) => (
          <li key={index} className="grid gap-1.5 rounded-md border p-2">
            <div className="flex items-start gap-2">
              {editable && row.need === '' ? (
                <Input
                  aria-label={`Text der Position ${index + 1}`}
                  value={row.text}
                  maxLength={500}
                  className="h-7"
                  onChange={(event) => changeLine(index, { text: event.target.value })}
                />
              ) : (
                <p className="flex-1 wrap-anywhere">
                  {row.text}
                  <span className="block text-muted-foreground">
                    {[row.detail, row.articleNumber && `Art.-Nr. ${row.articleNumber}`]
                      .filter(Boolean)
                      .join(', ')}
                  </span>
                </p>
              )}
              {editable && (
                <Button
                  type="button"
                  size="icon-xs"
                  variant="ghost"
                  disabled={draft.lines.length === 1}
                  title={draft.lines.length === 1 ? 'Eine Position ist nötig' : undefined}
                  aria-label={`Position ${index + 1} entfernen`}
                  onClick={() => changeLines((lines) => lines.filter((_, at) => at !== index))}
                >
                  <Trash2Icon />
                </Button>
              )}
            </div>
            <div className="flex flex-wrap items-center gap-2">
              {editable ? (
                <>
                  <CellInput
                    label={`Menge der Position ${index + 1}`}
                    value={row.quantity}
                    min={0.0001}
                    max={1_000_000}
                    disabled={false}
                    onChange={(quantity) => changeLine(index, { quantity: quantity ?? 1 })}
                  />
                  {row.need === '' ? (
                    <NativeSelect
                      size="sm"
                      aria-label={`Einheit der Position ${index + 1}`}
                      value={row.unit}
                      onChange={(event) => changeLine(index, { unit: event.target.value as Unit })}
                    >
                      {UNITS.map((unit) => (
                        <NativeSelectOption key={unit} value={unit}>
                          {UNIT_LABELS[unit]}
                        </NativeSelectOption>
                      ))}
                    </NativeSelect>
                  ) : (
                    UNIT_LABELS[row.unit]
                  )}
                  <span>zu</span>
                  <CellInput
                    label={`Einkaufspreis der Position ${index + 1}`}
                    value={row.price}
                    money
                    disabled={false}
                    onChange={(price) => changeLine(index, { price: price ?? 0 })}
                  />
                </>
              ) : (
                <span className="tabular-nums">
                  {number.format(row.quantity)} {UNIT_LABELS[row.unit]} zu {price.format(row.price)}{' '}
                  €
                </span>
              )}
              <span className="ml-auto tabular-nums">{formatMoney(row.net)}</span>
            </div>
            {!isDraft && (
              <label className="flex items-center gap-2">
                Geliefert
                <CellInput
                  label={`Geliefert von Position ${index + 1}`}
                  value={row.received}
                  max={1_000_000}
                  disabled={!tracking}
                  onChange={(received) => changeLine(index, { received: received ?? 0 })}
                />
              </label>
            )}
          </li>
        ))}
      </ul>
      {editable && (
        <Button
          type="button"
          size="sm"
          variant="outline"
          className="justify-self-start"
          onClick={() =>
            changeLines((lines) => [
              ...lines,
              {
                need: '',
                articleNumber: '',
                text: 'Lieferkosten',
                detail: '',
                quantity: 1,
                unit: 'flat',
                price: 0,
                net: 0,
                received: 0,
              },
            ])
          }
        >
          <PlusIcon /> Position hinzufügen
        </Button>
      )}
      <p className="text-right font-semibold tabular-nums">Summe netto {formatMoney(draft.net)}</p>
      {isDraft && draft.lines.some(({ price }) => price === 0) && (
        <p className="text-warning">Mindestens eine Position hat noch keinen Preis.</p>
      )}
      {long('terms', 'Text auf der Bestellung', 5000)}
      {long('notes', 'Notiz, nur intern', 5000, editable || tracking)}
      {error !== undefined && (
        <p role="alert" className="text-destructive">
          {error}
        </p>
      )}
      <div className="flex flex-wrap gap-2">
        {(editable || tracking) && (
          <Button type="submit" size="sm" disabled={busy}>
            Speichern
          </Button>
        )}
        <Button type="button" size="sm" variant="outline" onClick={savePdf}>
          <FileDownIcon /> PDF speichern
        </Button>
        {tracking && (
          <Button
            type="button"
            size="sm"
            variant="outline"
            disabled={busy || draft.lines.every((row) => row.received >= row.quantity)}
            onClick={() =>
              withDraft(
                (order) =>
                  void store({
                    ...order,
                    lines: order.lines.map((row) => ({
                      ...row,
                      received: Math.max(row.received, row.quantity),
                    })),
                  }),
              )
            }
          >
            Alles geliefert
          </Button>
        )}
        {asking === undefined && (
          <>
            {editable && (
              <>
                <Ask onClick={() => setAsking('order')}>Als bestellt festhalten</Ask>
                <Ask onClick={() => setAsking('delete')}>Entwurf löschen</Ask>
              </>
            )}
            {tracking && <Ask onClick={() => setAsking('cancel')}>Storniert</Ask>}
          </>
        )}
      </div>
      {asking && (
        <div role="group" aria-label="Rückfrage" className="grid gap-2 rounded-md border p-3">
          <p>{QUESTIONS[asking]}</p>
          <div className="flex gap-2">
            <Button type="button" size="sm" disabled={busy} onClick={() => answer(asking)}>
              {ANSWERS[asking]}
            </Button>
            <Button type="button" size="sm" variant="outline" onClick={() => setAsking(undefined)}>
              Abbrechen
            </Button>
          </div>
        </div>
      )}
    </form>
  );
}

const Ask = ({ onClick, children }: { onClick: () => void; children: string }) => (
  <Button type="button" size="sm" variant="outline" onClick={onClick}>
    {children}
  </Button>
);

function problemOf(order: Order): string | undefined {
  const result = recordSchemas.order.safeParse(order);
  if (result.success) return undefined;
  const [field] = result.error.issues[0]!.path;
  if (field === 'supplier') return 'Ein Lieferant ist nötig.';
  return field === 'lines' ? 'Bitte die Positionen prüfen.' : 'Bitte Datum und Texte prüfen.';
}
