import { useEffect, useState } from 'react';

interface PercentSliderProps {
  label: string;
  value: number;
  /** Kleinster Wert in Prozent. */
  min?: number;
  disabled: boolean;
  onChange: (value: number) => void;
}
/** Übernimmt erst beim Loslassen, damit ein Zug ein einziger Schritt im Verlauf ist. */
export function PercentSlider({ label, value, min = 0, disabled, onChange }: PercentSliderProps) {
  const percent = Math.round(value * 100);
  const [draft, setDraft] = useState(percent);
  useEffect(() => setDraft(percent), [percent]);
  const commit = () => draft !== percent && onChange(draft / 100);
  return (
    <label className="flex items-center gap-2">
      {label}
      <input
        type="range"
        min={min}
        max={100}
        value={draft}
        disabled={disabled}
        onChange={(event) => setDraft(Number(event.target.value))}
        onPointerUp={commit}
        onKeyUp={commit}
        onBlur={commit}
      />
      <span className="tabular-nums">{draft} %</span>
    </label>
  );
}
