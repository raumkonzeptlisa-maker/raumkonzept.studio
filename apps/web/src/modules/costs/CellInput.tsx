import { parseDecimal } from '@interior-studio/core';
import { plainNumber } from '@/modules/library/DecimalField';
import { useDraft } from '@/modules/projects/drafts';
import { Input } from '@/ui/input';

interface Props {
  label: string;
  value: number | undefined;
  min?: number;
  max?: number;
  money?: boolean;
  /** Steht im leeren Feld. Ohne Angabe ist eine Zahl nötig. */
  placeholder?: string;
  disabled: boolean;
  onChange: (value: number | undefined) => void;
}

/** Eine Zahl in einer Tabelle, übernommen beim Verlassen oder nach einer Tipppause. */
export function CellInput(props: Props) {
  const { label, value, min = 0, max = 10_000_000, money, placeholder, disabled, onChange } = props;
  const shown = plainNumber(value ?? null);
  const { input, error } = useDraft(shown, (text) => {
    if (text.trim() === shown) return undefined;
    if (text.trim() === '' && placeholder !== undefined) return void onChange(undefined);
    const number = parseDecimal(text, money ?? false);
    if (number === undefined) return 'Bitte eine Zahl eingeben.';
    if (number < min || number > max)
      return `Möglich sind ${plainNumber(min)} bis ${plainNumber(max)}.`;
    onChange(Math.round(number * 1e4) / 1e4);
    return undefined;
  });
  return (
    <>
      <Input
        {...input}
        aria-label={label}
        aria-invalid={error !== undefined}
        inputMode="decimal"
        autoComplete="off"
        placeholder={placeholder}
        disabled={disabled}
        className="h-7 w-24 text-right tabular-nums"
      />
      {error !== undefined && <span className="block text-xs text-destructive">{error}</span>}
    </>
  );
}
