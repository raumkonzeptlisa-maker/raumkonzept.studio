import {
  isMadeToMeasure,
  newId,
  type Command,
  type Placement,
  type Point3,
} from '@interior-studio/core';
import { CopyIcon, RotateCcwIcon, SplitIcon } from 'lucide-react';
import type { FormProps } from '@/modules/plan/ElementsPanel';
import { LengthInput } from '@/modules/plan/LengthInput';
import { setPlan, usePlan } from '@/modules/plan/plan-state';
import { createdBy } from '@/modules/plan/tools';
import { useDraft } from '@/modules/projects/drafts';
import { Button } from '@/ui/button';
import { Field } from '@/ui/field';
import { Input } from '@/ui/input';
import { ArticleForm } from './ArticleForm';
import { repeatCommand } from './bodies';
import { FurnitureForm } from './FurnitureForm';
import { LightFields } from './LightFields';
import { MaterialSelect } from './MaterialSelect';
import { ModelPartsForm } from './ModelPartsForm';
import { ShapeForm } from './ShapeForm';

export type DefinitionChanges = Extract<Command, { type: 'updateDefinition' }>['changes'];

const SIZES = ['Breite', 'Tiefe', 'Höhe'] as const;

export function BodyForm({
  plan,
  body: { placement, definition },
  disabled,
  run,
}: FormProps & { body: FormProps['plan']['bodies'][number] }) {
  const { document } = usePlan();
  const { position, rotation } = placement.transform;
  const change = (changes: DefinitionChanges) =>
    run({ type: 'updateDefinition', id: definition.id, changes });
  const move = (changes: Partial<Placement['transform']>) =>
    run({ type: 'updatePlacement', id: placement.id, changes });
  const name = useDraft(definition.name, (text) =>
    text.trim() ? change({ name: text.trim() }) : 'Ein Name ist nötig.',
  );
  const angle = useDraft(format(rotation), (text) => {
    if (text.trim() === format(rotation)) return undefined;
    const value = Number(text.trim().replace(',', '.'));
    if (!text.trim() || !Number.isFinite(value)) return 'Bitte eine Zahl in Grad eingeben.';
    return move({ rotation: turned(value) });
  });
  const uses = Object.values(document.entities.placements).filter(
    ({ ref }) => 'definitionId' in ref && ref.definitionId === definition.id,
  ).length;
  const product = 'productId' in definition ? definition.productId : undefined;
  const light = 'light' in definition ? definition.light : undefined;
  const repeat = () => {
    const command = repeatCommand(plan, placement.id);
    if (command && run(command) === undefined) setPlan({ selection: createdBy(command) });
  };
  return (
    <>
      <Field label="Name" error={name.error}>
        {(control) => <Input {...control} {...name.input} disabled={disabled} />}
      </Field>
      {uses > 1 && (
        <div className="grid justify-items-start gap-1">
          <p className="text-muted-foreground">
            {uses}-mal aufgestellt. Name, Maße und Aussehen gelten für alle.
          </p>
          <Button
            variant="outline"
            size="xs"
            disabled={disabled}
            title="Danach wirken Änderungen hier nicht mehr auf die anderen"
            onClick={() =>
              run({ type: 'separateBody', placementId: placement.id, definitionId: newId() })
            }
          >
            <SplitIcon /> Nur dieses ändern
          </Button>
        </div>
      )}
      {SIZES.map((label, axis) => (
        <LengthInput
          key={label}
          label={label}
          value={definition.size[axis]!}
          min={1}
          max={20_000}
          disabled={disabled}
          onChange={(value) =>
            change({ size: definition.size.map((old, i) => (i === axis ? value : old)) as Point3 })
          }
        />
      ))}
      <LengthInput
        label="Höhe über dem Boden"
        value={position[2]}
        min={0}
        max={20_000}
        disabled={disabled}
        onChange={(z) => move({ position: [position[0], position[1], z] })}
      />
      <div className="flex flex-wrap items-center gap-2">
        <label className="flex items-center gap-2">
          Drehung
          <Input
            {...angle.input}
            disabled={disabled}
            inputMode="decimal"
            aria-invalid={angle.error !== undefined}
            className="h-7 w-16 text-right tabular-nums"
          />
          <span className="text-muted-foreground">Grad</span>
        </label>
        <Button
          variant="outline"
          size="xs"
          disabled={disabled}
          onClick={() => move({ rotation: turned(rotation + 90) })}
        >
          <RotateCcwIcon /> Um 90 Grad
        </Button>
        {angle.error !== undefined && (
          <span className="basis-full text-xs text-destructive">{angle.error}</span>
        )}
      </div>
      {(definition.kind === 'box' || definition.kind === 'mesh') && (
        <MaterialSelect
          label="Oberfläche"
          value={definition.materialId}
          disabled={disabled}
          onChange={(materialId) => change({ materialId })}
        />
      )}
      {product !== undefined && (
        <ArticleForm
          productId={product}
          kind={
            definition.kind === 'box' || definition.kind === 'model' ? definition.kind : 'other'
          }
          disabled={disabled}
          assign={(changes, data) =>
            run({
              type: 'updateDefinition',
              id: definition.id,
              changes,
              ...(data && { product: data }),
            })
          }
        />
      )}
      {product === undefined && definition.kind === 'furniture' && !isMadeToMeasure(definition) && (
        <p className="text-muted-foreground">
          Dieses Möbel wird gekauft. Einen Preis bekommt es mit einem Artikel aus dem Panel
          „Bibliothek“.
        </p>
      )}
      {light && (
        <fieldset className="grid gap-2">
          <legend className="mb-1 font-medium">Licht</legend>
          <LightFields
            light={light}
            disabled={disabled}
            onChange={(changes) => change({ light: { ...light, ...changes } })}
          />
          <LengthInput
            label="Lichtquelle ab Unterkante"
            value={light.height}
            min={0}
            max={20_000}
            disabled={disabled}
            onChange={(height) => change({ light: { ...light, height } })}
          />
        </fieldset>
      )}
      {definition.kind === 'model' && (
        <ModelPartsForm definition={definition} disabled={disabled} change={change} />
      )}
      {definition.kind === 'furniture' && (
        <FurnitureForm furniture={definition} disabled={disabled} change={change} />
      )}
      {'color' in definition && definition.materialId === undefined && (
        <label className="flex items-center gap-2">
          Farbe
          <input
            type="color"
            value={definition.color}
            disabled={disabled}
            className="h-7 w-12 rounded border border-input bg-transparent"
            onChange={(event) => change({ color: event.target.value })}
          />
        </label>
      )}
      {(definition.kind === 'box' || definition.kind === 'mesh') && (
        <ShapeForm
          plan={plan}
          placement={placement}
          definition={definition}
          disabled={disabled}
          run={run}
        />
      )}
      <Button
        variant="outline"
        size="sm"
        className="justify-self-start"
        disabled={disabled}
        onClick={repeat}
      >
        <CopyIcon /> Kopie daneben
      </Button>
    </>
  );
}

const format = (value: number) => String(Math.round(value * 100) / 100).replace('.', ',');
const turned = (value: number) => ((value % 360) + 360) % 360;
