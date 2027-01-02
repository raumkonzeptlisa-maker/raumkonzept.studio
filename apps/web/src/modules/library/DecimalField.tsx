import { parseDecimal } from '@interior-studio/core';
import { useState } from 'react';
import { Field } from '@/ui/field';
import { Input } from '@/ui/input';

const format = new Intl.NumberFormat('de-DE', { maximumFractionDigits: 4, useGrouping: false });
/** Gleichbleibender Text für die Anzeige im Eingabefeld. */
export const plainNumber = (value: number | null): string =>
  value === null ? '' : format.format(value);

interface Props {
  label: string;
  value: number | null;
  /** `NaN`, solange die Eingabe keine zulässige Zahl ist. */
  onChange: (value: number | null) => void;
  min?: number;
  max?: number;
  required?: boolean;
  disabled?: boolean | undefined;
  placeholder?: string | undefined;
  /** In Preisen trennt ein einzelner Punkt Tausender. */
  money?: boolean;
  /** Nur für Vorlesehilfen, etwa in Tabellen mit Überschriften. */
  bare?: boolean;
}

export function DecimalField(props: Props) {
  const { label, value, onChange, min = 0, max = 10_000_000, required, disabled, bare } = props;
  const [draft, setDraft] = useState<{ text: string; value: number | null }>();
  // Kommt der Wert von woanders, gilt er und nicht mehr die Eingabe.
  const own = draft !== undefined && Object.is(draft.value, value);
  const text = own ? draft.text : Number.isNaN(value) ? '' : plainNumber(value);
  const change = (next: string) => {
    const number = parseDecimal(next, props.money ?? false);
    const valid = number !== undefined && number >= min && number <= max;
    const result = next.trim() === '' && !required ? null : valid ? number : NaN;
    setDraft({ text: next, value: result });
    onChange(result);
  };
  const error = own && Number.isNaN(value) ? 'Bitte eine passende Zahl eingeben.' : undefined;
  const input = (control: object) => (
    <Input
      inputMode="decimal"
      autoComplete="off"
      className="text-right tabular-nums"
      value={text}
      disabled={disabled}
      placeholder={props.placeholder}
      onChange={(event) => change(event.target.value)}
      {...control}
    />
  );
  if (bare) return input({ 'aria-label': label, 'aria-invalid': error !== undefined });
  return (
    <Field label={label} error={error}>
      {input}
    </Field>
  );
}
