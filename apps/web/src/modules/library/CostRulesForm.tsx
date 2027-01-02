import {
  costRulesSchema,
  newId,
  UNITS,
  WORK_GROUPS,
  type CostRules,
  type Unit,
  type WorkGroup,
} from '@interior-studio/core';
import { PlusIcon, Trash2Icon } from 'lucide-react';
import { useState, type FormEvent, type ReactNode } from 'react';
import { registerFailure } from '@/modules/clients/places';
import { Button } from '@/ui/button';
import { Input } from '@/ui/input';
import { NativeSelect, NativeSelectOption } from '@/ui/native-select';
import { DecimalField } from './DecimalField';
import { UNIT_LABELS, WORK_LABELS } from './labels';

interface Props {
  rules: CostRules;
  readOnly?: boolean;
  onSubmit: (rules: CostRules) => Promise<void>;
  extra?: ReactNode;
}

/** Stundensätze, Zuschläge und die Zeilen für Material und Arbeit eines Möbels nach Maß. */
export function CostRulesForm({ rules, readOnly = false, onSubmit, extra }: Props) {
  const [draft, setDraft] = useState(rules);
  const [error, setError] = useState<string>();
  const [busy, setBusy] = useState(false);
  const change = (changes: Partial<CostRules>) => setDraft((before) => ({ ...before, ...changes }));
  const changeMaterial = (id: string, changes: Partial<CostRules['materials'][number]>) =>
    change({
      materials: draft.materials.map((row) => (row.id === id ? { ...row, ...changes } : row)),
    });
  const changeWork = (id: string, changes: Partial<CostRules['work'][number]>) =>
    change({ work: draft.work.map((row) => (row.id === id ? { ...row, ...changes } : row)) });

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    const result = costRulesSchema.safeParse(draft);
    if (!result.success) {
      const [table, index] = result.error.issues[0]!.path;
      const line =
        table === 'materials' || table === 'work'
          ? ` Zeile ${Number(index) + 1} unter „${table === 'work' ? 'Arbeit' : 'Material'}“`
          : ' Sätze und Zuschläge';
      return setError(`Bitte prüfen:${line}. Nötig sind Name, Formel und lesbare Zahlen.`);
    }
    setError(undefined);
    setBusy(true);
    try {
      await onSubmit(result.data);
    } catch (reason) {
      setError(registerFailure(reason));
    } finally {
      setBusy(false);
    }
  };
  const numbers = 'grid grid-cols-[repeat(auto-fit,minmax(11rem,1fr))] gap-4';
  const remove = (label: string, action: () => void) =>
    !readOnly && (
      <Button
        type="button"
        size="icon-xs"
        variant="ghost"
        aria-label={`${label} entfernen`}
        onClick={action}
      >
        <Trash2Icon />
      </Button>
    );

  return (
    <form noValidate className="grid gap-6" onSubmit={(event) => void submit(event)}>
      <label className="flex items-center gap-2">
        <input
          type="checkbox"
          checked={!draft.example}
          disabled={readOnly}
          onChange={(event) => change({ example: !event.target.checked })}
        />
        Diese Werte sind geprüft und gelten für Angebote
      </label>
      {draft.example && (
        <p className="text-warning">
          Das sind Beispielwerte. Solange sie nicht geprüft sind, entsteht daraus kein Angebot.
        </p>
      )}
      <div className={numbers}>
        {WORK_GROUPS.map((group) => (
          <DecimalField
            key={group}
            label={`${WORK_LABELS[group]}, € je Stunde`}
            value={draft.rates[group]}
            money
            required
            disabled={readOnly}
            onChange={(rate) => change({ rates: { ...draft.rates, [group]: rate ?? NaN } })}
          />
        ))}
        {(
          [
            ['materialOverhead', 'Materialgemeinkosten in %'],
            ['labourOverhead', 'Lohngemeinkosten in %'],
            ['profit', 'Gewinn in %'],
          ] as const
        ).map(([key, label]) => (
          <DecimalField
            key={key}
            label={label}
            value={draft[key]}
            max={1000}
            required
            disabled={readOnly}
            onChange={(value) => change({ [key]: value ?? NaN })}
          />
        ))}
      </div>
      <p className="max-w-prose text-xs text-muted-foreground">
        Mengen und Minuten sind Formeln für alle gleichen Möbel zusammen. Sie kennen die Werte des
        Möbels, zum Beispiel <code>höhe</code>, und dazu <code>möbel</code>, <code>teile</code>,{' '}
        <code>kanten</code> (m), <code>fläche_korpus</code>, <code>fläche_front</code> (m²) und{' '}
        <code>anzahl_einlegeboden</code>.
      </p>
      <section className="grid justify-items-start gap-2" aria-label="Material">
        <h3 className="font-medium">Material</h3>
        <div className="w-full overflow-x-auto">
          <table className="w-full min-w-3xl text-left">
            <thead className="text-xs text-muted-foreground">
              <tr>
                <th className="font-medium">Name</th>
                <th className="font-medium">Menge</th>
                <th className="font-medium">Einheit</th>
                <th className="font-medium">Einkauf in €</th>
                <th className="font-medium">Verschnitt in %</th>
                <td />
              </tr>
            </thead>
            <tbody>
              {draft.materials.map((row, index) => {
                const nth = `Material ${index + 1}`;
                return (
                  <tr key={row.id}>
                    <td className="w-52 py-0.5 pr-2">
                      <Input
                        aria-label={`Name, ${nth}`}
                        maxLength={200}
                        readOnly={readOnly}
                        value={row.label}
                        onChange={(event) => changeMaterial(row.id, { label: event.target.value })}
                      />
                    </td>
                    <td className="pr-2">
                      <Input
                        aria-label={`Menge, ${nth}`}
                        maxLength={500}
                        readOnly={readOnly}
                        value={row.amount}
                        title={row.amount}
                        onChange={(event) => changeMaterial(row.id, { amount: event.target.value })}
                      />
                    </td>
                    <td className="w-28 pr-2">
                      <NativeSelect
                        aria-label={`Einheit, ${nth}`}
                        disabled={readOnly}
                        value={row.unit}
                        onChange={(event) =>
                          changeMaterial(row.id, { unit: event.target.value as Unit })
                        }
                      >
                        {UNITS.map((unit) => (
                          <NativeSelectOption key={unit} value={unit}>
                            {UNIT_LABELS[unit]}
                          </NativeSelectOption>
                        ))}
                      </NativeSelect>
                    </td>
                    <td className="w-28 pr-2">
                      <DecimalField
                        bare
                        money
                        label={`Einkauf, ${nth}`}
                        value={row.price}
                        disabled={readOnly}
                        onChange={(price) => changeMaterial(row.id, { price })}
                      />
                    </td>
                    <td className="w-28 pr-2">
                      <DecimalField
                        bare
                        label={`Verschnitt, ${nth}`}
                        value={row.waste}
                        max={1000}
                        required
                        disabled={readOnly}
                        onChange={(waste) => changeMaterial(row.id, { waste: waste ?? NaN })}
                      />
                    </td>
                    <td>
                      {remove(row.label || nth, () =>
                        change({ materials: draft.materials.filter(({ id }) => id !== row.id) }),
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
        {!readOnly && (
          <Button
            type="button"
            size="sm"
            variant="outline"
            onClick={() =>
              change({
                materials: [
                  ...draft.materials,
                  { id: newId(), label: '', amount: '1', unit: 'piece', price: null, waste: 0 },
                ],
              })
            }
          >
            <PlusIcon /> Material hinzufügen
          </Button>
        )}
      </section>
      <section className="grid justify-items-start gap-2" aria-label="Arbeit">
        <h3 className="font-medium">Arbeit</h3>
        <div className="w-full overflow-x-auto">
          <table className="w-full min-w-2xl text-left">
            <thead className="text-xs text-muted-foreground">
              <tr>
                <th className="font-medium">Name</th>
                <th className="font-medium">Minuten</th>
                <th className="font-medium">Stundensatz</th>
                <td />
              </tr>
            </thead>
            <tbody>
              {draft.work.map((row, index) => {
                const nth = `Arbeit ${index + 1}`;
                return (
                  <tr key={row.id}>
                    <td className="w-64 py-0.5 pr-2">
                      <Input
                        aria-label={`Name, ${nth}`}
                        maxLength={200}
                        readOnly={readOnly}
                        value={row.label}
                        onChange={(event) => changeWork(row.id, { label: event.target.value })}
                      />
                    </td>
                    <td className="pr-2">
                      <Input
                        aria-label={`Minuten, ${nth}`}
                        maxLength={500}
                        readOnly={readOnly}
                        value={row.minutes}
                        title={row.minutes}
                        onChange={(event) => changeWork(row.id, { minutes: event.target.value })}
                      />
                    </td>
                    <td className="w-44 pr-2">
                      <NativeSelect
                        aria-label={`Stundensatz, ${nth}`}
                        disabled={readOnly}
                        value={row.group}
                        onChange={(event) =>
                          changeWork(row.id, { group: event.target.value as WorkGroup })
                        }
                      >
                        {WORK_GROUPS.map((group) => (
                          <NativeSelectOption key={group} value={group}>
                            {WORK_LABELS[group]}
                          </NativeSelectOption>
                        ))}
                      </NativeSelect>
                    </td>
                    <td>
                      {remove(row.label || nth, () =>
                        change({ work: draft.work.filter(({ id }) => id !== row.id) }),
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
        {!readOnly && (
          <Button
            type="button"
            size="sm"
            variant="outline"
            onClick={() =>
              change({
                work: [
                  ...draft.work,
                  { id: newId(), label: '', group: 'workshop', minutes: '30 * möbel' },
                ],
              })
            }
          >
            <PlusIcon /> Arbeit hinzufügen
          </Button>
        )}
      </section>
      {error !== undefined && (
        <p role="alert" className="text-destructive">
          {error}
        </p>
      )}
      <div className="flex flex-wrap items-center gap-3">
        {!readOnly && (
          <Button type="submit" disabled={busy}>
            Speichern
          </Button>
        )}
        {extra}
      </div>
    </form>
  );
}
