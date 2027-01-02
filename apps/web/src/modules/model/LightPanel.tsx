import type { Command, Lighting } from '@interior-studio/core';
import { LampCeilingIcon, LampIcon } from 'lucide-react';
import { useEffect, useState } from 'react';
import { attempt } from '@/app/texts';
import { setPlan, usePlan } from '@/modules/plan/plan-state';
import { createdBy } from '@/modules/plan/tools';
import { Button } from '@/ui/button';
import { Input } from '@/ui/input';
import { NativeSelect, NativeSelectOption } from '@/ui/native-select';
import { addLightCommand, defaultLighting, describeSun, localTime, PLACES } from './lighting';
import { NumberInput } from './NumberInput';

/** Mehr Leuchten rechnet die Arbeitsansicht nicht gleichzeitig, siehe `LightRig`. */
const LIVE = 12;

export function LightPanel() {
  const { session, document, plan, selection } = usePlan();
  const [error, setError] = useState<string>();
  const [fallback] = useState(() => defaultLighting(new Date()));
  const lighting = document.settings.lighting ?? fallback;
  const layer = document.settings.layers?.lights;
  const disabled = !session.editable;
  const run = (command: Command) => {
    const problem = attempt(() => session.execute(command));
    setError(problem);
    return problem;
  };
  const change = (changes: Partial<Lighting>) =>
    run({ type: 'setLighting', lighting: { ...lighting, ...changes } });
  const add = (kind: 'lamp' | 'spot') => {
    if (!plan) return;
    const room = selection?.layer === 'rooms' ? selection.ids[0] : undefined;
    const command = addLightCommand(plan, room, kind);
    if (run(command) === undefined) setPlan({ selection: createdBy(command) });
  };
  const place = Object.entries(PLACES).find(
    ([, [latitude, longitude]]) =>
      latitude === lighting.latitude && longitude === lighting.longitude,
  )?.[0];
  const real = lighting.mode === 'real';
  return (
    <div className="grid content-start gap-3 p-4">
      <label className="flex items-center gap-2">
        Licht
        <NativeSelect
          size="sm"
          value={lighting.mode}
          disabled={disabled}
          onChange={(event) => change({ mode: event.target.value as Lighting['mode'] })}
        >
          <NativeSelectOption value="neutral">gleichmäßig zum Arbeiten</NativeSelectOption>
          <NativeSelectOption value="real">Sonne und Leuchten</NativeSelectOption>
        </NativeSelect>
      </label>
      {real && (
        <>
          <label className="flex flex-wrap items-center gap-2">
            Zeitpunkt
            <MomentInput
              value={lighting.at}
              disabled={disabled}
              onChange={(at) => change({ at })}
            />
          </label>
          <label className="flex items-center gap-2">
            Ort
            <NativeSelect
              size="sm"
              value={place ?? ''}
              disabled={disabled}
              onChange={(event) => {
                const [latitude, longitude] = PLACES[event.target.value]!;
                change({ latitude, longitude });
              }}
            >
              {place === undefined && (
                <NativeSelectOption value="" disabled>
                  eigener
                </NativeSelectOption>
              )}
              {Object.keys(PLACES).map((name) => (
                <NativeSelectOption key={name}>{name}</NativeSelectOption>
              ))}
            </NativeSelect>
          </label>
          <div className="flex flex-wrap gap-3">
            <NumberInput
              label="Breite"
              value={lighting.latitude}
              min={-90}
              max={90}
              unit="Grad Nord"
              disabled={disabled}
              onChange={(latitude) => change({ latitude })}
            />
            <NumberInput
              label="Länge"
              value={lighting.longitude}
              min={-180}
              max={180}
              unit="Grad Ost"
              disabled={disabled}
              onChange={(longitude) => change({ longitude })}
            />
          </div>
          <NumberInput
            label="Norden, von oben im Uhrzeigersinn"
            value={lighting.north}
            min={0}
            max={360}
            unit="Grad"
            disabled={disabled}
            onChange={(north) => change({ north })}
          />
          <p className="text-muted-foreground">{describeSun(lighting)}</p>
          <NumberInput
            label="Helligkeit"
            value={lighting.exposure}
            min={-8}
            max={8}
            unit="Blenden"
            disabled={disabled}
            onChange={(exposure) => change({ exposure })}
          />
        </>
      )}
      <div className="flex flex-wrap gap-2">
        {(['lamp', 'spot'] as const).map((kind) => (
          <Button
            key={kind}
            variant="outline"
            size="sm"
            disabled={disabled || !plan || layer?.hidden === true || layer?.locked === true}
            onClick={() => add(kind)}
          >
            {kind === 'lamp' ? <LampIcon /> : <LampCeilingIcon />}
            {kind === 'lamp' ? 'Leuchte' : 'Strahler'}
          </Button>
        ))}
      </div>
      {!real && plan !== undefined && plan.lights.length > 0 && (
        <p className="text-muted-foreground">Leuchten wirken erst mit „Sonne und Leuchten“.</p>
      )}
      {real && plan !== undefined && plan.lights.length > LIVE && (
        <p className="text-muted-foreground">
          Im Modell leuchten die ersten {LIVE}, im gerechneten Bild alle {plan.lights.length}.
        </p>
      )}
      {error !== undefined && (
        <p role="alert" className="text-destructive">
          {error}
        </p>
      )}
    </div>
  );
}

interface MomentProps {
  value: string;
  disabled: boolean;
  onChange: (value: string) => void;
}
/** Halb eingetippte Zeiten sind leer. Übernommen wird nur, was vollständig ist. */
function MomentInput({ value, disabled, onChange }: MomentProps) {
  const shown = localTime(value);
  const [text, setText] = useState(shown);
  useEffect(() => setText(shown), [shown]);
  return (
    <Input
      type="datetime-local"
      value={text}
      disabled={disabled}
      className="h-7 w-auto"
      onChange={(event) => setText(event.target.value)}
      onBlur={() => {
        const time = Date.parse(text);
        if (Number.isNaN(time)) return setText(shown);
        if (text !== shown) onChange(new Date(time).toISOString());
      }}
      onKeyDown={(event) => event.key === 'Enter' && event.currentTarget.blur()}
    />
  );
}
