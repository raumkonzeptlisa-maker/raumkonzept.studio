import type { Command, Light, Point3 } from '@interior-studio/core';
import { LengthInput } from '@/modules/plan/LengthInput';
import { useDraft } from '@/modules/projects/drafts';
import { Field } from '@/ui/field';
import { Input } from '@/ui/input';
import { ArticleForm } from './ArticleForm';
import { LightFields } from './LightFields';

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
      <LightFields light={light} disabled={disabled} onChange={change} />
      {light.productId !== undefined && (
        <ArticleForm
          productId={light.productId}
          kind="other"
          disabled={disabled}
          assign={({ productId }, product) =>
            run({
              type: 'updateLight',
              id: light.id,
              changes: { productId: productId ?? null },
              ...(product && { product }),
            })
          }
        />
      )}
    </>
  );
}
