import type { Light } from '@interior-studio/core';
import { NativeSelect, NativeSelectOption } from '@/ui/native-select';
import { NumberInput } from './NumberInput';

type Source = Pick<Light, 'kind' | 'lumens' | 'kelvin' | 'beam'>;
interface Props {
  light: Source;
  disabled: boolean;
  onChange: (changes: Partial<Source>) => string | undefined;
}

/** Was eine Lichtquelle abgibt, bei einzelnen Leuchten und bei Leuchten mit Körper. */
export function LightFields({ light, disabled, onChange }: Props) {
  return (
    <>
      <label className="flex items-center gap-2">
        Art
        <NativeSelect
          size="sm"
          value={light.kind}
          disabled={disabled}
          onChange={(event) => onChange({ kind: event.target.value as Light['kind'] })}
        >
          <NativeSelectOption value="lamp">strahlt rundum</NativeSelectOption>
          <NativeSelectOption value="spot">Strahler nach unten</NativeSelectOption>
        </NativeSelect>
      </label>
      <NumberInput
        label="Lichtstrom"
        value={light.lumens}
        min={1}
        max={200_000}
        unit="Lumen"
        disabled={disabled}
        onChange={(lumens) => onChange({ lumens })}
      />
      <NumberInput
        label="Lichtfarbe"
        value={light.kelvin}
        min={1000}
        max={15_000}
        unit="Kelvin"
        disabled={disabled}
        onChange={(kelvin) => onChange({ kelvin })}
      />
      {light.kind === 'spot' && (
        <NumberInput
          label="Öffnungswinkel"
          value={light.beam}
          min={5}
          max={170}
          unit="Grad"
          disabled={disabled}
          onChange={(beam) => onChange({ beam })}
        />
      )}
    </>
  );
}
