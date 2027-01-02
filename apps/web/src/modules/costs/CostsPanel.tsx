import { without } from '@/modules/library/without';
import {
  exampleCosts,
  formatMoney,
  newId,
  UNITS,
  type Calculation,
  type OfferLine,
  type Unit,
} from '@interior-studio/core';
import { ChevronDownIcon, ChevronRightIcon, PlusIcon, Trash2Icon } from 'lucide-react';
import { Fragment, useState } from 'react';
import { libraryHref } from '@/app/route';
import { CostRulesForm } from '@/modules/library/CostRulesForm';
import { UNIT_LABELS, WORK_LABELS } from '@/modules/library/labels';
import { useProjectPlace } from '@/modules/library/project-library';
import { useDraft } from '@/modules/projects/drafts';
import { useOpenProject } from '@/modules/projects/project-context';
import { Button } from '@/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/ui/dialog';
import { Input } from '@/ui/input';
import { NativeSelect, NativeSelectOption } from '@/ui/native-select';
import { CellInput } from './CellInput';
import { describeProblem } from './cost-labels';
import { useCalculation } from './use-calculation';

const price = new Intl.NumberFormat('de-DE', {
  minimumFractionDigits: 2,
  maximumFractionDigits: 4,
});
const quantity = new Intl.NumberFormat('de-DE', { maximumFractionDigits: 2 });

export function CostsPanel() {
  const { document, session, studio } = useOpenProject();
  const place = useProjectPlace();
  const { calculation, offer, rules, change, loaded, failure, error } = useCalculation(
    place,
    document,
  );
  const [open, setOpen] = useState<string>();
  const [ruled, setRuled] = useState<OfferLine>();

  if (place && !place.can('calculation', 'read'))
    return (
      <p className="p-4 text-muted-foreground">
        Kalkulationen sehen nur Mitglieder mit dem Recht auf Einkaufspreise. Inhaber vergeben es auf
        der Seite des Studios.
      </p>
    );
  if (!place || !loaded) {
    if (place && failure === undefined) return null;
    return (
      <p className="p-4 text-muted-foreground">
        {failure !== undefined && `${failure} `}
        {studio && 'Die Kalkulation dieses Projekts liegt im Studio und braucht eine Verbindung.'}
      </p>
    );
  }
  const disabled = !place.can('calculation', 'edit') || !session.editable;
  const changeLine = (key: string, changes: Calculation['lines'][string]) =>
    change((before) => {
      const line = Object.fromEntries(
        Object.entries({ ...before.lines[key], ...changes }).filter(([, value]) => value != null),
      );
      const others = without(before.lines, key);
      return {
        ...before,
        lines: Object.keys(line).length > 0 ? { ...others, [key]: line } : others,
      };
    });
  const changeExtra = (id: string, changes: Partial<Calculation['extra'][number]>) =>
    change((before) => ({
      ...before,
      extra: before.extra.map((row) => (row.id === id ? { ...row, ...changes } : row)),
    }));
  const lines = offer.lines.filter(({ source }) => source !== 'extra');
  const needsRules = lines.some(({ problem }) => problem === 'no-rules' || problem === 'example');

  return (
    <div className="grid content-start gap-4 p-4">
      {error !== undefined && (
        <p role="alert" className="text-destructive">
          {error}
        </p>
      )}
      {needsRules && (
        <p className="text-warning">
          Für Möbel nach Maß fehlen geprüfte Stundensätze und Zuschläge.{' '}
          <a href={libraryHref(place.id, 'kosten')} className="underline">
            Kosten festlegen
          </a>
        </p>
      )}
      {offer.lines.length === 0 && (
        <p className="text-muted-foreground">
          Noch nichts zu kalkulieren. Zeilen entstehen aus aufgestellten Möbeln und aus Böden und
          Wänden mit einem Material aus der Bibliothek.
        </p>
      )}
      {lines.length > 0 && (
        <div className="overflow-x-auto">
          <table className="w-full min-w-xl text-left" data-testid="offer-lines">
            <thead className="border-b text-xs text-muted-foreground">
              <tr>
                <th className="py-1 font-medium">Leistung</th>
                <th className="text-right font-medium">Menge</th>
                <th className="text-right font-medium">Preis netto</th>
                <th className="text-right font-medium">Betrag</th>
                <th className="text-right font-medium">Anbieten</th>
              </tr>
            </thead>
            <tbody>
              {lines.map((line) => {
                const problem = line.omitted ? undefined : describeProblem(line);
                const own = calculation.lines[line.key];
                const expanded = open === line.key;
                return (
                  <Fragment key={line.key}>
                    <tr className={`border-b align-top ${line.omitted ? 'opacity-60' : ''}`}>
                      <td className="py-1.5 pr-3">
                        <span className="font-medium wrap-anywhere">{line.text}</span>
                        <span className="block text-muted-foreground wrap-anywhere">
                          {line.detail}
                        </span>
                        {problem && <span className="block text-warning">{problem}</span>}
                        {line.source === 'furniture' && (
                          <Button
                            size="xs"
                            variant="ghost"
                            aria-expanded={expanded}
                            onClick={() => setOpen(expanded ? undefined : line.key)}
                          >
                            {expanded ? <ChevronDownIcon /> : <ChevronRightIcon />} Kosten
                          </Button>
                        )}
                      </td>
                      <td className="py-1.5 pr-3 text-right whitespace-nowrap tabular-nums">
                        {quantity.format(line.quantity)} {UNIT_LABELS[line.unit]}
                        {line.waste !== undefined && (
                          <label className="mt-1 flex items-center justify-end gap-1 text-xs text-muted-foreground">
                            Verschnitt %
                            <CellInput
                              label={`Verschnitt in Prozent, ${line.text}`}
                              value={own?.waste}
                              max={100}
                              placeholder="0"
                              disabled={disabled}
                              onChange={(waste) => changeLine(line.key, { waste })}
                            />
                          </label>
                        )}
                      </td>
                      <td className="py-1.5 pr-3 text-right">
                        <CellInput
                          label={`Preis netto, ${line.text}`}
                          value={own?.price}
                          money
                          placeholder={
                            line.price === undefined ? 'fehlt' : price.format(line.price)
                          }
                          disabled={disabled}
                          onChange={(next) => changeLine(line.key, { price: next })}
                        />
                      </td>
                      <td className="py-1.5 pr-3 text-right whitespace-nowrap tabular-nums">
                        {formatMoney(line.net)}
                      </td>
                      <td className="py-1.5 text-right">
                        <input
                          type="checkbox"
                          aria-label={`${line.text} anbieten`}
                          checked={!line.omitted}
                          disabled={disabled}
                          onChange={(event) =>
                            changeLine(line.key, {
                              omitted: event.target.checked ? undefined : true,
                            })
                          }
                        />
                      </td>
                    </tr>
                    {expanded && (
                      <tr className="border-b bg-muted/40">
                        <td colSpan={5} className="p-3">
                          <FurnitureCosts line={line} />
                          <div className="mt-2 flex flex-wrap gap-2">
                            <Button
                              size="xs"
                              variant="outline"
                              disabled={disabled}
                              onClick={() => setRuled(line)}
                            >
                              {calculation.rules[line.definitionId!]
                                ? 'Eigene Regeln ändern'
                                : 'Eigene Regeln für dieses Möbel'}
                            </Button>
                            {calculation.rules[line.definitionId!] && (
                              <Button
                                size="xs"
                                variant="outline"
                                disabled={disabled}
                                onClick={() =>
                                  change((before) => ({
                                    ...before,
                                    rules: without(before.rules, line.definitionId!),
                                  }))
                                }
                              >
                                Wieder allgemeine Regeln
                              </Button>
                            )}
                          </div>
                        </td>
                      </tr>
                    )}
                  </Fragment>
                );
              })}
            </tbody>
          </table>
        </div>
      )}

      <section aria-label="Weitere Zeilen" className="grid justify-items-start gap-2">
        {calculation.extra.length > 0 && <h3 className="font-medium">Weitere Zeilen</h3>}
        {calculation.extra.map((row, index) => (
          <div key={row.id} className="flex w-full flex-wrap items-start gap-2">
            <ExtraText
              label={`Text der Zeile ${index + 1}`}
              value={row.text}
              disabled={disabled}
              onChange={(text) => changeExtra(row.id, { text })}
            />
            <div>
              <CellInput
                label={`Menge der Zeile ${index + 1}`}
                value={row.quantity}
                max={1_000_000}
                disabled={disabled}
                onChange={(amount) => changeExtra(row.id, { quantity: amount ?? 0 })}
              />
            </div>
            <NativeSelect
              size="sm"
              aria-label={`Einheit der Zeile ${index + 1}`}
              value={row.unit}
              disabled={disabled}
              onChange={(event) => changeExtra(row.id, { unit: event.target.value as Unit })}
            >
              {UNITS.map((unit) => (
                <NativeSelectOption key={unit} value={unit}>
                  {UNIT_LABELS[unit]}
                </NativeSelectOption>
              ))}
            </NativeSelect>
            <div>
              <CellInput
                label={`Preis der Zeile ${index + 1}`}
                value={row.price}
                min={-10_000_000}
                money
                disabled={disabled}
                onChange={(next) => changeExtra(row.id, { price: next ?? 0 })}
              />
            </div>
            <Button
              size="icon-xs"
              variant="ghost"
              disabled={disabled}
              aria-label={`${row.text} entfernen`}
              onClick={() =>
                change((before) => ({
                  ...before,
                  extra: before.extra.filter(({ id }) => id !== row.id),
                }))
              }
            >
              <Trash2Icon />
            </Button>
          </div>
        ))}
        <Button
          size="sm"
          variant="outline"
          disabled={disabled || calculation.extra.length >= 500}
          title="Zum Beispiel Beratung, Lieferung oder ein Nachlass mit negativem Preis"
          onClick={() =>
            change((before) => ({
              ...before,
              extra: [
                ...before.extra,
                { id: newId(), text: 'Beratung', quantity: 1, unit: 'h', price: 0 },
              ],
            }))
          }
        >
          <PlusIcon /> Zeile hinzufügen
        </Button>
      </section>

      <table className="justify-self-end text-right tabular-nums" data-testid="offer-total">
        <tbody>
          <tr>
            <th className="pr-4 font-normal">Summe netto</th>
            <td>{formatMoney(offer.net)}</td>
          </tr>
          <tr>
            <th className="pr-4 font-normal">
              <span className="flex items-center justify-end gap-1">
                Umsatzsteuer %
                <CellInput
                  label="Umsatzsteuer in Prozent"
                  value={calculation.tax}
                  max={100}
                  disabled={disabled}
                  onChange={(tax) => change((before) => ({ ...before, tax: tax ?? 0 }))}
                />
              </span>
            </th>
            <td>{formatMoney(offer.tax)}</td>
          </tr>
          <tr className="font-semibold">
            <th className="pr-4">Gesamt</th>
            <td>{formatMoney(offer.gross)}</td>
          </tr>
        </tbody>
      </table>

      <Dialog open={ruled !== undefined} onOpenChange={() => setRuled(undefined)}>
        <DialogContent className="max-h-[90vh] overflow-auto sm:max-w-5xl">
          {ruled && (
            <>
              <DialogHeader>
                <DialogTitle>Eigene Regeln: {ruled.text}</DialogTitle>
                <DialogDescription>
                  Sie gelten nur für dieses Möbel in diesem Projekt.
                </DialogDescription>
              </DialogHeader>
              <CostRulesForm
                rules={calculation.rules[ruled.definitionId!] ?? rules ?? exampleCosts(newId)}
                onSubmit={async (next) => {
                  change((before) => ({
                    ...before,
                    rules: { ...before.rules, [ruled.definitionId!]: next },
                  }));
                  setRuled(undefined);
                }}
              />
            </>
          )}
        </DialogContent>
      </Dialog>
    </div>
  );
}

interface ExtraTextProps {
  label: string;
  value: string;
  disabled: boolean;
  onChange: (text: string) => void;
}
function ExtraText({ label, value, disabled, onChange }: ExtraTextProps) {
  const { input, error } = useDraft(value, (text) => {
    if (text.trim() === '') return 'Ein Text ist nötig.';
    if (text.trim() !== value) onChange(text.trim());
    return undefined;
  });
  return (
    <div className="min-w-40 flex-1">
      <Input {...input} aria-label={label} maxLength={500} disabled={disabled} className="h-7" />
      {error !== undefined && <span className="text-xs text-destructive">{error}</span>}
    </div>
  );
}

function FurnitureCosts({ line: { cost, quantity: count } }: { line: OfferLine }) {
  if (!cost) return <p className="text-muted-foreground">Noch nicht kalkulierbar.</p>;
  const rows: [string, number][] = [
    ['Material', cost.material],
    ['Materialgemeinkosten', cost.materialOverhead],
    ['Lohn', cost.labour],
    ['Lohngemeinkosten', cost.labourOverhead],
    ['Selbstkosten', cost.cost],
    ['Gewinn', cost.profit],
    [count === 1 ? 'Preis' : `Preis für ${count} Stück`, cost.net],
  ];
  return (
    <div className="grid gap-3 sm:grid-cols-2">
      <ul className="grid content-start gap-0.5 tabular-nums">
        {cost.materials.map(({ label, amount, unit, cost: net }, index) => (
          <li key={index} className="flex justify-between gap-2">
            <span>
              {label}, {quantity.format(amount)} {UNIT_LABELS[unit]}
            </span>
            {formatMoney(net)}
          </li>
        ))}
        {cost.work.map(({ label, minutes, group }, index) => (
          <li key={`w${index}`} className="flex justify-between gap-2 text-muted-foreground">
            <span>{label === WORK_LABELS[group] ? label : `${label} (${WORK_LABELS[group]})`}</span>
            {minutes} min
          </li>
        ))}
      </ul>
      <dl className="grid content-start gap-0.5 tabular-nums">
        {rows.map(([label, value]) => (
          <div key={label} className="flex justify-between gap-2 last:font-semibold">
            <dt>{label}</dt>
            <dd>{formatMoney(value)}</dd>
          </div>
        ))}
      </dl>
    </div>
  );
}
