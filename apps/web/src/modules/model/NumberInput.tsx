import { useDraft } from '@/modules/projects/drafts';
import { Input } from '@/ui/input';

const format = new Intl.NumberFormat('de-DE', { maximumFractionDigits: 4, useGrouping: false });

interface Props {
  label: string;
  value: number;
  min: number;
  max: number;
  unit?: string;
  disabled?: boolean;
  onChange: (value: number) => string | undefined | void;
}

/** Eine Zahl mit Komma oder Punkt, übernommen beim Verlassen oder mit der Eingabetaste. */
export function NumberInput({ label, value, min, max, unit, disabled, onChange }: Props) {
  const { input, error } = useDraft(format.format(value), (text) => {
    if (text.trim() === format.format(value)) return undefined;
    const next = Number(text.trim().replace(',', '.'));
    if (!text.trim() || !Number.isFinite(next)) return 'Bitte eine Zahl eingeben.';
    if (next < min || next > max)
      return `Möglich sind ${format.format(min)} bis ${format.format(max)}.`;
    return onChange(next) ?? undefined;
  });
  return (
    <label className="flex flex-wrap items-center gap-x-2">
      {label}
      <Input
        {...input}
        disabled={disabled}
        inputMode="decimal"
        aria-invalid={error !== undefined}
        className="h-7 w-20 text-right tabular-nums"
      />
      {unit && <span className="text-muted-foreground">{unit}</span>}
      {error !== undefined && <span className="basis-full text-xs text-destructive">{error}</span>}
    </label>
  );
}
