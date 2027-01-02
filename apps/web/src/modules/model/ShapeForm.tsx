import {
  formatLength,
  type Definition,
  type LevelPlan,
  type Mesh,
  type Placement,
  type Point3,
} from '@interior-studio/core';
import { cornersOf, faceFrame, type MeshSpot } from '@interior-studio/render/model';
import { useEffect, useMemo, useState } from 'react';
import { messageOf } from '@/app/texts';
import { nameOf, type FormProps } from '@/modules/plan/ElementsPanel';
import { LengthInput } from '@/modules/plan/LengthInput';
import { setPlan, usePlan } from '@/modules/plan/plan-state';
import { Button } from '@/ui/button';
import { NativeSelect, NativeSelectOption } from '@/ui/native-select';
import { keepFace, loadShaping, meshOf, spotsOf, toolsFrom, tryShape, useShaper } from './shape';

interface Props extends Pick<FormProps, 'disabled' | 'run'> {
  plan: LevelPlan;
  placement: Placement;
  definition: Definition;
}
type Kind = MeshSpot['kind'];
const KINDS: Record<Kind, string> = { face: 'Fläche', edge: 'Kante', corner: 'Ecke' };

/** Form eines Körpers ändern: ziehen und drücken, aussparen, verschieben, verknüpfen. */
export function ShapeForm(props: Props) {
  const { spot } = usePlan();
  const [open, setOpen] = useState(false);
  return (
    <details
      className="rounded border"
      open={open || spot !== undefined}
      onToggle={(event) => {
        setOpen(event.currentTarget.open);
        if (!event.currentTarget.open) setPlan({ spot: undefined });
      }}
    >
      <summary className="cursor-pointer px-3 py-2 font-medium">Form bearbeiten</summary>
      {(open || spot) && <ShapeTools {...props} />}
    </details>
  );
}

function ShapeTools({ plan, placement, definition, disabled, run }: Props) {
  const { session, document, spot: chosen } = usePlan();
  const shaper = useShaper();
  const [error, setError] = useState<string>();
  const mesh = useMemo(() => meshOf(definition)!, [definition]);
  const names = useMemo(() => spotsOf(mesh), [mesh]);
  const unit = document.settings.lengthDisplay;
  const length = (value: number) => `${formatLength(value, unit)} ${unit}`;
  useEffect(() => {
    loadShaping().catch((reason: unknown) => setError(messageOf(reason)));
  }, []);

  const spot = chosen?.spot;
  const kind = spot?.kind ?? 'face';
  const choose = (next: MeshSpot | undefined) =>
    setPlan({ spot: next && { definition, spot: next } });
  const first = (next: Kind): MeshSpot | undefined =>
    next === 'face'
      ? names.faces[0] && { kind: 'face', face: names.faces[0].face }
      : next === 'edge'
        ? names.edges[0] && { kind: 'edge', ends: names.edges[0].ends }
        : names.corners[0] && { kind: 'corner', corner: names.corners[0].corner };
  const shape = (action: Parameters<typeof tryShape>[0], face?: number) => {
    const result = tryShape(action);
    if (!result) return;
    const problem =
      'error' in result
        ? result.error
        : run({ type: 'reshape', id: definition.id, ...result.mesh });
    setError(problem);
    if (problem !== undefined || !('mesh' in result)) return;
    if (face === undefined) setPlan({ spot: undefined });
    else keepFace(session, definition.id, result.mesh, face, definition);
  };
  const blocked = disabled || !shaper;
  const options =
    kind === 'face'
      ? names.faces.map(({ face, name }) => {
          const [width, height] = faceFrame(mesh, face).size;
          return { value: String(face), label: `${name}, ${length(width)} × ${length(height)}` };
        })
      : kind === 'edge'
        ? names.edges.map(({ ends, name }) => ({ value: ends.join(), label: name }))
        : names.corners.map(({ corner, name }) => ({ value: String(corner), label: name }));
  const value =
    spot?.kind === 'face'
      ? String(spot.face)
      : spot?.kind === 'edge'
        ? spot.ends.join()
        : spot
          ? String(spot.corner)
          : '';
  return (
    <div className="grid gap-3 border-t p-3">
      <div className="flex flex-wrap gap-2">
        <NativeSelect
          size="sm"
          aria-label="Art der Stelle"
          value={kind}
          onChange={(event) => choose(first(event.target.value as Kind))}
        >
          {Object.entries(KINDS).map(([id, label]) => (
            <NativeSelectOption key={id} value={id}>
              {label}
            </NativeSelectOption>
          ))}
        </NativeSelect>
        <NativeSelect
          size="sm"
          aria-label="Stelle"
          value={options.some((option) => option.value === value) ? value : ''}
          onChange={(event) => {
            const text = event.target.value;
            if (kind === 'face') choose({ kind, face: Number(text) });
            else if (kind === 'edge')
              choose({ kind, ends: text.split(',').map(Number) as [number, number] });
            else choose({ kind, corner: Number(text) });
          }}
        >
          <NativeSelectOption value="" disabled>
            wählen
          </NativeSelectOption>
          {options.map((option) => (
            <NativeSelectOption key={option.value} value={option.value}>
              {option.label}
            </NativeSelectOption>
          ))}
        </NativeSelect>
      </div>
      {spot === undefined && (
        <p className="text-muted-foreground">
          Im Modell wählt ein zweiter Klick auf den Körper die Fläche unter dem Zeiger. Gewählte
          Flächen lassen sich dort ziehen und drücken.
        </p>
      )}
      {spot?.kind === 'face' && (
        <FaceTools
          key={`${spot.face}`}
          mesh={mesh}
          face={spot.face}
          blocked={blocked}
          shape={shape}
        />
      )}
      {spot && spot.kind !== 'face' && (
        <MoveTools
          blocked={blocked}
          onMove={(by) => shape((tool) => tool.move(mesh, cornersOf(mesh, spot), by))}
        />
      )}
      <Combine plan={plan} placement={placement} blocked={blocked} shape={shape} mesh={mesh} />
      {error !== undefined && (
        <p role="alert" className="text-destructive">
          {error}
        </p>
      )}
    </div>
  );
}

type Shape = (action: Parameters<typeof tryShape>[0], face?: number) => void;

function FaceTools({
  mesh,
  face,
  blocked,
  shape,
}: {
  mesh: Mesh;
  face: number;
  blocked: boolean;
  shape: Shape;
}) {
  const [width, height] = faceFrame(mesh, face).size;
  const [distance, setDistance] = useState(100);
  const [form, setForm] = useState<'rectangle' | 'circle'>('rectangle');
  const [at, setAt] = useState<[number, number]>([width / 2, height / 2]);
  const [size, setSize] = useState<[number, number]>([
    Math.round(width / 2),
    Math.round(height / 2),
  ]);
  const [depth, setDepth] = useState(20);
  const feature = (by: number) =>
    shape((tool) => tool.feature(mesh, face, { kind: form, at, size }, by));
  // Durch den ganzen Körper: weiter, als er je groß sein kann.
  const through = Math.hypot(
    ...([0, 1, 2] as const).map((axis) => Math.max(...mesh.points.map((point) => point[axis]))),
  );
  return (
    <>
      <fieldset className="grid gap-2">
        <legend className="mb-1 font-medium">Ganze Fläche</legend>
        <LengthInput label="um" value={distance} min={0.1} max={20_000} onChange={setDistance} />
        <div className="flex flex-wrap gap-2">
          <Button
            variant="outline"
            size="sm"
            disabled={blocked}
            onClick={() => shape((tool) => tool.pushPull(mesh, face, distance), face)}
          >
            Herausziehen
          </Button>
          <Button
            variant="outline"
            size="sm"
            disabled={blocked}
            onClick={() => shape((tool) => tool.pushPull(mesh, face, -distance), face)}
          >
            Hineindrücken
          </Button>
        </div>
      </fieldset>
      <fieldset className="grid gap-2">
        <legend className="mb-1 font-medium">Aussparung oder Aufsatz</legend>
        <NativeSelect
          size="sm"
          aria-label="Umriss"
          value={form}
          onChange={(event) => setForm(event.target.value as typeof form)}
        >
          <NativeSelectOption value="rectangle">Rechteck</NativeSelectOption>
          <NativeSelectOption value="circle">Kreis</NativeSelectOption>
        </NativeSelect>
        <LengthInput
          label={form === 'circle' ? 'Durchmesser' : 'Breite'}
          value={size[0]}
          min={1}
          max={20_000}
          onChange={(next) => setSize([next, size[1]])}
        />
        {form === 'rectangle' && (
          <LengthInput
            label="Höhe"
            value={size[1]}
            min={1}
            max={20_000}
            onChange={(next) => setSize([size[0], next])}
          />
        )}
        <LengthInput
          label="Mitte von links"
          value={at[0]}
          min={0}
          max={width}
          onChange={(next) => setAt([next, at[1]])}
        />
        <LengthInput
          label="Mitte von unten"
          value={at[1]}
          min={0}
          max={height}
          onChange={(next) => setAt([at[0], next])}
        />
        <LengthInput label="Tiefe" value={depth} min={0.1} max={20_000} onChange={setDepth} />
        <div className="flex flex-wrap gap-2">
          <Button variant="outline" size="sm" disabled={blocked} onClick={() => feature(-depth)}>
            Aussparen
          </Button>
          <Button variant="outline" size="sm" disabled={blocked} onClick={() => feature(-through)}>
            Ganz durch
          </Button>
          <Button variant="outline" size="sm" disabled={blocked} onClick={() => feature(depth)}>
            Aufsetzen
          </Button>
        </div>
      </fieldset>
    </>
  );
}

function MoveTools({ blocked, onMove }: { blocked: boolean; onMove: (by: Point3) => void }) {
  const [by, setBy] = useState<Point3>([0, 0, 0]);
  return (
    <fieldset className="grid gap-2">
      <legend className="mb-1 font-medium">Verschieben</legend>
      {(['nach rechts', 'nach hinten', 'nach oben'] as const).map((label, axis) => (
        <LengthInput
          key={label}
          label={label}
          value={by[axis]!}
          min={-20_000}
          max={20_000}
          onChange={(value) => setBy(by.map((old, i) => (i === axis ? value : old)) as Point3)}
        />
      ))}
      <Button
        variant="outline"
        size="sm"
        className="justify-self-start"
        disabled={blocked || by.every((value) => value === 0)}
        onClick={() => onMove(by)}
      >
        Verschieben
      </Button>
    </fieldset>
  );
}

const OPERATIONS = { subtract: 'Abziehen', add: 'Vereinen', intersect: 'Nur Gemeinsames' } as const;

function Combine({
  plan,
  placement,
  blocked,
  shape,
  mesh,
}: Pick<Props, 'plan' | 'placement'> & { blocked: boolean; shape: Shape; mesh: Mesh }) {
  const [otherId, setOtherId] = useState('');
  const others = plan.bodies.filter(
    ({ placement: { id }, definition, parts }) =>
      id !== placement.id && (meshOf(definition) !== undefined || parts !== undefined),
  );
  const other = others.find((body) => body.placement.id === otherId);
  const target = plan.bodies.find((body) => body.placement.id === placement.id)!;
  if (others.length === 0) return null;
  return (
    <fieldset className="grid gap-2">
      <legend className="mb-1 font-medium">Mit einem anderen Körper</legend>
      <NativeSelect
        size="sm"
        aria-label="Anderer Körper"
        value={other ? otherId : ''}
        onChange={(event) => setOtherId(event.target.value)}
      >
        <NativeSelectOption value="" disabled>
          wählen
        </NativeSelectOption>
        {others.map(({ placement: { id } }) => (
          <NativeSelectOption key={id} value={id}>
            {nameOf(plan, id)}
          </NativeSelectOption>
        ))}
      </NativeSelect>
      <div className="flex flex-wrap gap-2">
        {(Object.keys(OPERATIONS) as (keyof typeof OPERATIONS)[]).map((operation) => (
          <Button
            key={operation}
            variant="outline"
            size="sm"
            disabled={blocked || !other}
            onClick={() =>
              shape((tool) => tool.combine(mesh, toolsFrom(target, other!), operation))
            }
          >
            {OPERATIONS[operation]}
          </Button>
        ))}
      </div>
      <p className="text-muted-foreground">Der andere Körper bleibt stehen, wie er ist.</p>
    </fieldset>
  );
}
