import { formatLength, parseLength } from '@interior-studio/core';
import { useDraft } from '@/modules/projects/drafts';
import { useOpenProject } from '@/modules/projects/project-context';
import { Input } from '@/ui/input';

interface Props {
  label: string;
  value: number;
  min?: number;
  max?: number;
  disabled?: boolean;
  /** Liefert bei Ablehnung den Grund. */
  onChange: (value: number) => string | undefined | void;
}

/** Ein Maß in der Einheit des Projekts. Andere Einheiten lassen sich dazuschreiben. */
export function LengthInput({ label, value, min, max, disabled, onChange }: Props) {
  const { document } = useOpenProject();
  const unit = document.settings.lengthDisplay;
  const { input, error } = useDraft(formatLength(value, unit), (text) => {
    // Unverändert heißt unverändert, auch wenn die Anzeige gerundet ist.
    if (text.trim() === formatLength(value, unit)) return undefined;
    const length = parseLength(text, unit);
    if (length === undefined) return 'Bitte ein Maß eingeben.';
    if (min !== undefined && length < min) return `Mindestens ${formatLength(min, unit)} ${unit}.`;
    if (max !== undefined && length > max) return `Höchstens ${formatLength(max, unit)} ${unit}.`;
    return onChange(length) ?? undefined;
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
      <span className="text-muted-foreground">{unit}</span>
      {error !== undefined && <span className="basis-full text-xs text-destructive">{error}</span>}
    </label>
  );
}
