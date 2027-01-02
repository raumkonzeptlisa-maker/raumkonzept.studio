import {
  amountOf,
  formatMoney,
  lineCost,
  marginOf,
  needsOf,
  newActuals,
  newId,
  ordersOf,
  parseDecimal,
  reviewOf,
  wageOf,
  WORK_GROUPS,
  COST_KINDS,
  type ActualEntry,
  type Actuals,
  type CostKind,
  type CostRules,
  type Quote,
  type ReviewRow,
  type WorkGroup,
} from '@interior-studio/core';
import { Trash2Icon } from 'lucide-react';
import { useCallback, useState, type FormEvent } from 'react';
import { useLoaded } from '@/app/use-loaded';
import { useProjectPlace } from '@/modules/library/project-library';
import { findAll } from '@/modules/library/registers';
import { useSingle } from '@/modules/library/use-single';
import { localDay } from '@/modules/planning/agenda';
import { useOpenProject } from '@/modules/projects/project-context';
import { Button } from '@/ui/button';
import { Field } from '@/ui/field';
import { Input } from '@/ui/input';
import { NativeSelect, NativeSelectOption } from '@/ui/native-select';
import { CellInput } from './CellInput';
import { COST_KIND_LABELS, day } from './cost-labels';
import { PurchasingHidden } from './PurchasingHidden';
import { RunNotice } from './RunNotice';
import { useCalculation } from './use-calculation';
import { useOrders } from './use-orders';
import { useRun } from './use-run';

const hours = new Intl.NumberFormat('de-DE', { maximumFractionDigits: 2 });
const percent = (value: number | undefined) =>
  value === undefined ? '–' : `${value.toLocaleString('de-DE')} %`;
const isWork = (kind: CostKind): kind is WorkGroup =>
  (WORK_GROUPS as readonly string[]).includes(kind);

/** Budget, Margen und die Kosten, die wirklich entstanden sind. */
export function ReviewPanel() {
  const { document, session, studio } = useOpenProject();
  const place = useProjectPlace();
  const { projectId } = document;
  const { offer, rules, loaded, failure: calculationFailure } = useCalculation(place, document);
  const { data: bought, failure } = useOrders(place, document);
  const stored = useSingle(place, 'actuals', projectId);
  const loadQuotes = useCallback(
    async () =>
      (await findAll(place!.register, 'quote', { project: projectId })).map(
        ({ fields }): Quote => fields,
      ),
    [place, projectId],
  );
  const { data: quotes } = useLoaded(place && `${place.id} ${projectId}`, place && loadQuotes);
  const { busy, notice, run } = useRun(stored.refresh);

  if (place && !place.can('actuals', 'read')) return <PurchasingHidden what="Kosten und Margen" />;
  if (!place || !bought || !loaded || !quotes || !stored.loaded) {
    const problem = failure ?? calculationFailure ?? stored.failure;
    if (place && problem === undefined) return null;
    return (
      <p className="p-4 text-muted-foreground">
        {problem !== undefined && `${problem} `}
        {studio && 'Die Kosten dieses Projekts liegen im Studio und brauchen eine Verbindung.'}
      </p>
    );
  }
  const disabled = busy || !place.can('actuals', 'edit') || !session.editable;
  const actuals = stored.record?.fields ?? newActuals(projectId);
  const orders = ordersOf(bought.orders.filter(({ left }) => !left));
  const needs = needsOf(document, offer, bought.purchases, orders);
  const review = reviewOf({ offer, needs, orders, quotes, actuals });
  const change = (next: Actuals) =>
    void run(() =>
      place.register.save('actuals', [
        { id: projectId, version: stored.record?.version ?? 0, fields: next },
      ]),
    );
  const priceOf = (productId: string) => {
    const product = document.entities.products[productId];
    const purchase = product && bought.purchases.get(product.sourceId);
    const own = product?.variantId && purchase?.variants[product.variantId];
    return (typeof own === 'number' ? own : purchase?.price) ?? undefined;
  };
  const offered = offer.lines.filter(({ omitted }) => !omitted);
  const over = review.budget !== null && review.revenue > review.budget;

  return (
    <div className="grid content-start gap-5 p-4">
      <RunNotice notice={notice} />
      <section aria-label="Budget" className="grid gap-1">
        <h2 className="font-medium">Budget</h2>
        <div className="flex flex-wrap items-center gap-2">
          <span>Der Auftraggeber will netto höchstens ausgeben:</span>
          <CellInput
            label="Budget netto"
            value={actuals.budget === null ? undefined : actuals.budget / 100}
            money
            placeholder="offen"
            disabled={disabled}
            onChange={(value) =>
              change({ ...actuals, budget: value === undefined ? null : Math.round(value * 100) })
            }
          />
        </div>
        {review.budget !== null && (
          <p className={over ? 'text-warning' : undefined} data-testid="budget">
            {over
              ? `${formatMoney(review.revenue - review.budget)} über dem Budget`
              : `${formatMoney(review.budget - review.revenue)} unter dem Budget`}
          </p>
        )}
      </section>

      <section aria-label="Kosten" className="grid gap-2">
        <h2 className="font-medium">Geplant und wirklich</h2>
        {review.unpriced.length > 0 && (
          <p className="text-warning">
            Ohne Einkaufspreis, deshalb nicht in den geplanten Kosten: {review.unpriced.join(', ')}
          </p>
        )}
        <div className="overflow-x-auto">
          <table
            className="w-full min-w-sm text-right tabular-nums [&_td]:py-1"
            data-testid="review"
          >
            <thead className="border-b text-xs text-muted-foreground">
              <tr>
                <th className="py-1 text-left font-medium">Einzelkosten netto</th>
                <th className="font-medium">Geplant</th>
                <th className="font-medium">Wirklich</th>
                <th className="font-medium">Unterschied</th>
              </tr>
            </thead>
            <tbody>
              {review.rows.map((row) => (
                <CostRow key={row.kind} row={row} />
              ))}
              <tr className="border-b font-medium">
                <th className="py-1 text-left">Summe</th>
                <td>{formatMoney(review.planned)}</td>
                <td>{formatMoney(review.actual)}</td>
                <td>{formatMoney(review.actual - review.planned)}</td>
              </tr>
              <tr>
                <th className="py-1 text-left font-normal">
                  {review.revenueFrom === 'quotes'
                    ? 'Erlös aus angenommenen Angeboten'
                    : 'Erlös laut Kalkulation'}
                </th>
                <td>{formatMoney(review.revenue)}</td>
                <td>{formatMoney(review.revenue)}</td>
                <td />
              </tr>
              <tr className="font-semibold">
                <th className="py-1 text-left">Deckungsbeitrag</th>
                <td>
                  {formatMoney(review.plannedMargin)}
                  <span className="block text-xs font-normal">
                    {percent(marginOf(review.revenue, review.planned))}
                  </span>
                </td>
                <td>
                  {formatMoney(review.actualMargin)}
                  <span className="block text-xs font-normal">
                    {percent(marginOf(review.revenue, review.actual))}
                  </span>
                </td>
                <td />
              </tr>
            </tbody>
          </table>
        </div>
        <p className="text-muted-foreground">
          Einkauf ist, was bestellt wurde, dazu eingetragene Belege. Aus dem Deckungsbeitrag werden
          Gemeinkosten und Gewinn bezahlt.
        </p>
      </section>

      <section aria-label="Kosten eintragen" className="grid gap-2">
        <h2 className="font-medium">Zeiten und Belege</h2>
        {actuals.entries.length > 0 && (
          <ul className="divide-y" data-testid="actual-entries">
            {[...actuals.entries]
              .sort((a, b) => (a.date < b.date ? 1 : -1))
              .map((entry) => (
                <li key={entry.id} className="flex items-start gap-2 py-1.5">
                  <span className="flex-1 wrap-anywhere">
                    {entry.text}
                    <span className="block text-xs text-muted-foreground">
                      {day(entry.date)}, {COST_KIND_LABELS[entry.kind]}
                      {entry.minutes !== null && `, ${hours.format(entry.minutes / 60)} Stunden`}
                    </span>
                  </span>
                  <span className="tabular-nums">{formatMoney(entry.amount)}</span>
                  <Button
                    size="icon-xs"
                    variant="ghost"
                    disabled={disabled}
                    aria-label={`${entry.text} entfernen`}
                    onClick={() =>
                      change({
                        ...actuals,
                        entries: actuals.entries.filter(({ id }) => id !== entry.id),
                      })
                    }
                  >
                    <Trash2Icon />
                  </Button>
                </li>
              ))}
          </ul>
        )}
        {!disabled && (
          <EntryForm
            rules={rules}
            onAdd={(entry) => change({ ...actuals, entries: [...actuals.entries, entry] })}
          />
        )}
      </section>

      {offered.length > 0 && (
        <section aria-label="Margen" className="grid gap-2">
          <h2 className="font-medium">Marge je Zeile</h2>
          <table className="w-full text-right tabular-nums" data-testid="margins">
            <thead className="border-b text-xs text-muted-foreground">
              <tr>
                <th className="py-1 text-left font-medium">Leistung</th>
                <th className="font-medium">Preis</th>
                <th className="font-medium">Kosten</th>
                <th className="font-medium">Marge</th>
              </tr>
            </thead>
            <tbody>
              {offered.map((line) => {
                const cost = lineCost(line, priceOf);
                return (
                  <tr key={line.key} className="border-b align-top">
                    <td className="py-1 text-left wrap-anywhere">{line.text}</td>
                    <td className="whitespace-nowrap">{formatMoney(line.net)}</td>
                    <td className="whitespace-nowrap">
                      {cost === undefined ? 'unbekannt' : formatMoney(cost)}
                    </td>
                    <td className="whitespace-nowrap">
                      {percent(cost === undefined ? undefined : marginOf(line.net, cost))}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </section>
      )}
    </div>
  );
}

function CostRow({ row }: { row: ReviewRow }) {
  const time = (minutes: number | undefined) =>
    minutes !== undefined && (
      <span className="block text-xs text-muted-foreground">{hours.format(minutes / 60)} Std.</span>
    );
  return (
    <tr className="border-b align-top">
      <th className="py-1 text-left font-normal">{COST_KIND_LABELS[row.kind]}</th>
      <td>
        {formatMoney(row.planned)}
        {time(row.plannedMinutes)}
      </td>
      <td>
        {formatMoney(row.actual)}
        {time(row.actualMinutes)}
      </td>
      <td className={row.actual > row.planned ? 'text-warning' : undefined}>
        {formatMoney(row.actual - row.planned)}
      </td>
    </tr>
  );
}

interface EntryFormProps {
  rules: CostRules | undefined;
  onAdd: (entry: ActualEntry) => void;
}
function EntryForm({ rules, onAdd }: EntryFormProps) {
  const [kind, setKind] = useState<CostKind>('workshop');
  const [text, setText] = useState('');
  const [date, setDate] = useState(() => localDay(new Date()));
  const [value, setValue] = useState('');
  const [rate, setRate] = useState<string>();
  const [error, setError] = useState<string>();
  const work = isWork(kind);
  // Beispielsätze sind keine echten Löhne und werden deshalb nicht vorgeschlagen.
  const usual = work && rules && !rules.example ? rules.rates[kind] : undefined;
  const shownRate = rate ?? (usual === undefined ? '' : String(usual).replace('.', ','));
  const add = (event: FormEvent) => {
    event.preventDefault();
    const number = parseDecimal(value, !work);
    const hourly = parseDecimal(shownRate, true);
    if (date === '') return setError('Ein Datum ist nötig.');
    if (number === undefined || (work && (number <= 0 || number > 10_000)))
      return setError(work ? 'Bitte die Stunden eintragen.' : 'Bitte den Betrag eintragen.');
    if (work && (hourly === undefined || hourly < 0 || hourly > 10_000))
      return setError('Bitte den Stundensatz eintragen.');
    if (!work && Math.abs(number) > 10_000_000) return setError('Der Betrag ist zu groß.');
    const base = { id: newId(), date, kind, text: text.trim() || COST_KIND_LABELS[kind] };
    const minutes = Math.max(1, Math.round(number * 60));
    const fixedRate = Math.round((hourly ?? 0) * 1e4) / 1e4;
    onAdd(
      work
        ? { ...base, minutes, rate: fixedRate, amount: wageOf(minutes, fixedRate) }
        : { ...base, minutes: null, rate: null, amount: amountOf(1, number) },
    );
    setError(undefined);
    setText('');
    setValue('');
    return undefined;
  };
  return (
    <form noValidate onSubmit={add} className="grid gap-2 rounded-md border p-3">
      <div className="grid grid-cols-2 gap-2">
        <Field label="Art">
          {(control) => (
            <NativeSelect
              value={kind}
              onChange={(event) => {
                setKind(event.target.value as CostKind);
                setRate(undefined);
              }}
              {...control}
            >
              {COST_KINDS.map((entry) => (
                <NativeSelectOption key={entry} value={entry}>
                  {COST_KIND_LABELS[entry]}
                </NativeSelectOption>
              ))}
            </NativeSelect>
          )}
        </Field>
        <Field label="Datum">
          {(control) => (
            <Input
              type="date"
              value={date}
              onChange={(event) => setDate(event.target.value)}
              {...control}
            />
          )}
        </Field>
        <Field label={work ? 'Stunden' : 'Betrag netto'}>
          {(control) => (
            <Input
              inputMode="decimal"
              autoComplete="off"
              value={value}
              onChange={(event) => setValue(event.target.value)}
              {...control}
            />
          )}
        </Field>
        {work && (
          <Field label="Stundensatz">
            {(control) => (
              <Input
                inputMode="decimal"
                autoComplete="off"
                value={shownRate}
                onChange={(event) => setRate(event.target.value)}
                {...control}
              />
            )}
          </Field>
        )}
      </div>
      <Field label="Wofür">
        {(control) => (
          <Input
            value={text}
            maxLength={500}
            onChange={(event) => setText(event.target.value)}
            {...control}
          />
        )}
      </Field>
      {error !== undefined && (
        <p role="alert" className="text-destructive">
          {error}
        </p>
      )}
      <Button type="submit" size="sm" className="justify-self-start">
        Eintragen
      </Button>
    </form>
  );
}
