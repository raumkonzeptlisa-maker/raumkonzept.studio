import type { Command, Light, Point3 } from '@interior-studio/core';
import { LengthInput } from '@/modules/plan/LengthInput';
import { useDraft } from '@/modules/projects/drafts';
import { Field } from '@/ui/field';
import { Input } from '@/ui/input';
import { NativeSelect, NativeSelectOption } from '@/ui/native-select';
import { NumberInput } from './NumberInput';

interface Props {
  light: Light;
  disabled: boolean;
  run: (command: Command | undefined) => string | undefined;
}

export function LightForm({ light, disabled, run }: Props) {
  const change = (changes: Extract<Command, { type: 'updateLight' }>['changes']) =>
    run({ type: 'updateLight', id: light.id, changes });
  const name = useDraft(light.name, (text) =>
    text.trim() ? change({ name: text.trim() }) : 'Ein Name ist nötig.',
  );
  return (
    <>
      <Field label="Name" error={name.error}>
        {(control) => <Input {...control} {...name.input} disabled={disabled} />}
      </Field>
      <label className="flex items-center gap-2">
        Art
        <NativeSelect
          size="sm"
          value={light.kind}
          disabled={disabled}
          onChange={(event) => change({ kind: event.target.value as Light['kind'] })}
        >
          <NativeSelectOption value="lamp">strahlt rundum</NativeSelectOption>
          <NativeSelectOption value="spot">Strahler nach unten</NativeSelectOption>
        </NativeSelect>
      </label>
      <LengthInput
        label="Höhe über dem Boden"
        value={light.position[2]}
        min={0}
        max={20_000}
        disabled={disabled}
        onChange={(z) =>
          change({ position: [light.position[0], light.position[1], z] satisfies Point3 })
        }
      />
      <NumberInput
        label="Lichtstrom"
        value={light.lumens}
        min={1}
        max={200_000}
        unit="Lumen"
        disabled={disabled}
        onChange={(lumens) => change({ lumens })}
      />
      <NumberInput
        label="Lichtfarbe"
        value={light.kelvin}
        min={1000}
        max={15_000}
        unit="Kelvin"
        disabled={disabled}
        onChange={(kelvin) => change({ kelvin })}
      />
      {light.kind === 'spot' && (
        <NumberInput
          label="Öffnungswinkel"
          value={light.beam}
          min={5}
          max={170}
          unit="Grad"
          disabled={disabled}
          onChange={(beam) => change({ beam })}
        />
      )}
    </>
  );
}
