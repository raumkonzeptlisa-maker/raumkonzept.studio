import type { ProductFields } from '@interior-studio/core';
import { Field } from '@/ui/field';
import { NativeSelect, NativeSelectOption } from '@/ui/native-select';
import { DecimalField } from './DecimalField';

type ProductLight = NonNullable<ProductFields['light']>;

interface Props {
  light: ProductLight | null;
  /** Höhe des Artikels in Millimetern, soweit bekannt. Daraus folgt ein erster Vorschlag. */
  height: number | null;
  error: string | undefined;
  readOnly: boolean;
  onChange: (light: ProductLight | null) => void;
}

/** Angaben zum Licht eines Artikels. Aufgestellt leuchtet er damit im Modell und im Bild. */
export function LightSection({ light, height, error, readOnly, onChange }: Props) {
  const number = (
    key: 'lumens' | 'kelvin' | 'beam' | 'height',
    label: string,
    min: number,
    max: number,
  ) =>
    light && (
      <DecimalField
        label={label}
        value={light[key]}
        min={min}
        max={max}
        required
        disabled={readOnly}
        onChange={(value) => onChange({ ...light, [key]: value ?? NaN })}
      />
    );
  return (
    <fieldset className="grid gap-3">
      <legend className="mb-2 font-medium">Licht</legend>
      <label className="flex items-center gap-2">
        <input
          type="checkbox"
          checked={light !== null}
          disabled={readOnly}
          onChange={(event) =>
            onChange(
              event.target.checked
                ? {
                    kind: 'lamp',
                    lumens: 800,
                    kelvin: 2700,
                    beam: 60,
                    height: Math.round((height ?? 0) * 0.85),
                    mount: 'floor',
                  }
                : null,
            )
          }
        />
        Ist eine Leuchte
      </label>
      {light && (
        <div className="grid grid-cols-[repeat(auto-fit,minmax(12rem,1fr))] gap-4">
          <Field label="Art des Lichts">
            {(control) => (
              <NativeSelect
                value={light.kind}
                disabled={readOnly}
                onChange={(event) =>
                  onChange({ ...light, kind: event.target.value as ProductLight['kind'] })
                }
                {...control}
              >
                <NativeSelectOption value="lamp">strahlt rundum</NativeSelectOption>
                <NativeSelectOption value="spot">Strahler nach unten</NativeSelectOption>
              </NativeSelect>
            )}
          </Field>
          <Field label="Standort">
            {(control) => (
              <NativeSelect
                value={light.mount}
                disabled={readOnly}
                onChange={(event) =>
                  onChange({ ...light, mount: event.target.value as ProductLight['mount'] })
                }
                {...control}
              >
                <NativeSelectOption value="floor">steht auf dem Boden</NativeSelectOption>
                <NativeSelectOption value="ceiling">hängt an der Decke</NativeSelectOption>
              </NativeSelect>
            )}
          </Field>
          {number('lumens', 'Lichtstrom in Lumen', 1, 200_000)}
          {number('kelvin', 'Lichtfarbe in Kelvin', 1000, 15_000)}
          {light.kind === 'spot' && number('beam', 'Öffnungswinkel in Grad', 5, 170)}
          {number('height', 'Höhe der Lichtquelle ab Unterkante, in mm', 0, 20_000)}
        </div>
      )}
      {error !== undefined && <p className="text-xs text-destructive">{error}</p>}
    </fieldset>
  );
}
