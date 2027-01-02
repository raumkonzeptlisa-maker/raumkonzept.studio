import {
  groupParts,
  isBoard,
  isMadeToMeasure,
  partsOf,
  resolve,
  valuesOf,
  type Furniture,
} from '@interior-studio/core';
import { useDraft } from '@/modules/projects/drafts';
import { Input } from '@/ui/input';
import type { DefinitionChanges } from './BodyForm';
import { MaterialSelect } from './MaterialSelect';

export const SLOT_LABELS: Record<string, string> = {
  korpus: 'Korpus',
  front: 'Front',
  rückwand: 'Rückwand',
  kasten: 'Schubkästen',
  sockel: 'Sockel',
  arbeitsplatte: 'Arbeitsplatte',
  bezug: 'Bezug',
  kissen: 'Kissen',
  matratze: 'Matratze und Kopfkissen',
  decke: 'Bettdecke',
  teppich: 'Teppich',
  holz: 'Holz',
  metall: 'Metall',
  keramik: 'Keramik',
  gerät: 'Gerät',
  glas: 'Glas',
  spiegel: 'Spiegel',
  schirm: 'Schirm',
};
const number = new Intl.NumberFormat('de-DE', { maximumFractionDigits: 1, useGrouping: false });

interface Props {
  furniture: Furniture;
  disabled: boolean;
  change: (changes: DefinitionChanges) => string | undefined;
}

export function FurnitureForm({ furniture, disabled, change }: Props) {
  const slots = [...new Set(furniture.rules.map(({ slot }) => slot))];
  const own = Object.entries(furniture.parameters);
  return (
    <>
      {own.length > 0 && (
        <fieldset className="grid gap-2">
          <legend className="mb-1 font-medium">Aufteilung</legend>
          {own
            .filter(([, { derived }]) => !derived)
            .map(([name]) => (
              <ParameterInput
                key={name}
                name={name}
                furniture={furniture}
                disabled={disabled}
                onChange={(value) => change({ parameters: { [name]: value } })}
              />
            ))}
          <details>
            <summary>Mit Formeln rechnen</summary>
            <p className="py-1 text-muted-foreground">
              Statt einer Zahl geht auch eine Formel, zum Beispiel{' '}
              <code>aufrunden(breite / 600)</code> bei den Feldern. Alle Werte zählen in
              Millimetern. Diese Namen sind möglich:
            </p>
            <ul className="grid gap-0.5">
              {['breite', 'tiefe', 'höhe', ...own.map(([name]) => name)].map((name) => (
                <li key={name} className="flex justify-between gap-2">
                  <code>{name}</code>
                  <span className="tabular-nums">{valueText(furniture, name)}</span>
                </li>
              ))}
            </ul>
          </details>
        </fieldset>
      )}
      <fieldset className="grid gap-2">
        <legend className="mb-1 font-medium">Materialien</legend>
        {slots.map((slot) => (
          <MaterialSelect
            key={slot}
            label={SLOT_LABELS[slot] ?? slot}
            value={furniture.materials?.[slot]}
            disabled={disabled}
            onChange={(materialId) => change({ materials: { [slot]: materialId } })}
          />
        ))}
      </fieldset>
      <PartList furniture={furniture} />
    </>
  );
}

function valueText(furniture: Furniture, name: string): string {
  try {
    return number.format(resolve(valuesOf(furniture))(name));
  } catch {
    return '–';
  }
}

interface ParameterProps {
  name: string;
  furniture: Furniture;
  disabled: boolean;
  onChange: (value: number | string) => string | undefined;
}
function ParameterInput({ name, furniture, disabled, onChange }: ParameterProps) {
  const { label, value, unit } = furniture.parameters[name]!;
  const shown = typeof value === 'number' ? number.format(value) : value;
  const { input, error } = useDraft(shown, (text) => {
    const entered = text.trim();
    if (entered === shown) return undefined;
    if (!entered) return 'Bitte eine Zahl oder Formel eingeben.';
    const plain = Number(entered.replace(',', '.'));
    return onChange(Number.isFinite(plain) ? plain : entered);
  });
  return (
    <label className="flex flex-wrap items-center gap-x-2">
      {label}
      <Input
        {...input}
        disabled={disabled}
        aria-invalid={error !== undefined}
        className={typeof value === 'number' ? 'h-7 w-20 text-right tabular-nums' : 'h-7 w-44'}
      />
      {unit === 'mm' && <span className="text-muted-foreground">mm</span>}
      {typeof value === 'string' && (
        <span className="text-muted-foreground">ergibt {valueText(furniture, name)}</span>
      )}
      {error !== undefined && <span className="basis-full text-xs text-destructive">{error}</span>}
    </label>
  );
}

function PartList({ furniture }: { furniture: Furniture }) {
  const parts = (() => {
    try {
      return partsOf(furniture).filter(isBoard);
    } catch {
      return undefined;
    }
  })();
  if (!parts)
    return (
      <p className="text-warning">
        Eine Regel dieses Möbels geht nicht auf. Es steht als Quader da.
      </p>
    );
  if (!isMadeToMeasure(furniture)) return null;
  return (
    <details>
      <summary>Stückliste ({parts.length} Teile)</summary>
      <table className="w-full text-left tabular-nums">
        <thead>
          <tr>
            <th className="font-medium">Teil</th>
            <th className="text-right font-medium">Anzahl</th>
            <th className="text-right font-medium">Maße in mm</th>
          </tr>
        </thead>
        <tbody>
          {groupParts(parts).map(({ label, slot, count, size }) => (
            <tr key={label + slot + size.join()}>
              <td>{label}</td>
              <td className="text-right">{count}</td>
              <td className="text-right">
                {size.map((value) => number.format(value)).join(' × ')}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </details>
  );
}
