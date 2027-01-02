import {
  collisionsOf,
  formatArea,
  formatLength,
  freeStretch,
  labelPoint,
  newId,
  PLAN_LAYERS,
  vec,
  type Command,
  type LevelPlan,
  type Opening,
  type PlanProblemCode,
  type Region,
  type Room,
  type Wall,
} from '@interior-studio/core';
import { EyeIcon, EyeOffIcon, LockIcon, LockOpenIcon, Trash2Icon } from 'lucide-react';
import { useState, type ReactNode } from 'react';
import { attempt, LAYER_LABELS, OPENING_LABELS } from '@/app/texts';
import { useDraft } from '@/modules/projects/drafts';
import { Button } from '@/ui/button';
import { Field } from '@/ui/field';
import { Input } from '@/ui/input';
import { BodyForm } from '@/modules/model/BodyForm';
import { LightForm } from '@/modules/model/LightForm';
import { MaterialSelect } from '@/modules/model/MaterialSelect';
import { LengthInput } from './LengthInput';
import { setPlan, usePlan } from './plan-state';
import { removeCommand, type Selection } from './tools';

const PROBLEMS: Record<PlanProblemCode, string> = {
  'wall-overlap': 'Die Wand liegt auf einer anderen.',
  'wall-too-short': 'Die Wand ist für ihre Anschlüsse zu kurz.',
  'opening-outside': 'Die Öffnung ragt über die Wand hinaus.',
  'opening-overlap': 'Die Öffnung überschneidet eine andere.',
  'opening-blocked': 'An der Öffnung stößt eine Wand an.',
  'opening-too-high': 'Die Öffnung ist höher als die Wand.',
};

/** Führt Befehle aus und hält den Text einer Ablehnung fest. */
function useRun() {
  const { session, document } = usePlan();
  const [error, setError] = useState<string>();
  const run = (command: Command | undefined): string | undefined => {
    const problem = command && attempt(() => session.execute(command));
    setError(problem);
    return problem;
  };
  const locked = (layer: Selection['layer']) => {
    const settings = document.settings.layers?.[layer];
    return !session.editable || settings?.locked === true || settings?.hidden === true;
  };
  return { run, error, locked };
}

export function ElementsPanel() {
  const { plan, selection } = usePlan();
  if (!plan) return <p className="p-4 text-muted-foreground">Noch kein Geschoss angelegt.</p>;
  return (
    <div className="grid content-start gap-5 p-4">
      <Hints plan={plan} />
      <Section title="Auswahl">
        {selection ? (
          // Ein anderes Objekt beginnt mit leeren Eingaben.
          <SelectionForm key={selection.ids.join()} plan={plan} selection={selection} />
        ) : (
          <p className="text-muted-foreground">
            Im Plan, im Modell oder in der Liste unten etwas auswählen, um es zu ändern.
          </p>
        )}
      </Section>
      <Layers />
      <Lists plan={plan} />
    </div>
  );
}

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="grid gap-2">
      <h2 className="font-semibold">{title}</h2>
      {children}
    </section>
  );
}

function Alert({ children }: { children: string | undefined }) {
  if (children === undefined) return null;
  return (
    <p role="alert" className="text-destructive">
      {children}
    </p>
  );
}

/** Wie ein Bauteil in Hinweisen und Listen heißt. */
export function nameOf(plan: LevelPlan, id: string): string {
  const body = plan.bodies.find(({ placement }) => placement.id === id);
  if (body) return body.placement.name ?? body.definition.name;
  const light = plan.lights.find((item) => item.id === id);
  if (light) return light.name;
  const opening = plan.openings.find((item) => item.id === id);
  if (opening) return OPENING_LABELS[opening.kind];
  const room = plan.rooms.find((item) => item.room.id === id);
  return room ? room.room.name : `Wand ${[...plan.walls.keys()].indexOf(id) + 1}`;
}

const layerOf = (plan: LevelPlan, id: string): Selection['layer'] =>
  plan.walls.has(id) ? 'walls' : 'openings';

function Hints({ plan }: { plan: LevelPlan }) {
  const open = plan.rooms.filter(({ state }) => state === 'open');
  const collisions = new Map<string, string[]>();
  for (const { id, other } of collisionsOf(plan))
    collisions.set(id, [...(collisions.get(id) ?? []), nameOf(plan, other)]);
  const count = plan.problems.length + open.length + plan.unassigned.length + collisions.size;
  if (count === 0) return null;
  return (
    <Section title="Hinweise">
      <ul className="grid gap-2">
        {plan.problems.map(({ code, id }) => (
          <li key={code + id} className="flex items-center justify-between gap-2 text-warning">
            {PROBLEMS[code]}
            <Button
              variant="outline"
              size="xs"
              onClick={() => setPlan({ selection: { layer: layerOf(plan, id), ids: [id] } })}
            >
              Auswählen
            </Button>
          </li>
        ))}
        {open.map(({ room }) => (
          <li key={room.id} className="text-warning">
            {room.name} ist offen: Eine Wand fehlt oder steht woanders.
          </li>
        ))}
        {[...collisions].map(([id, others]) => (
          <li key={id} className="flex items-center justify-between gap-2 text-warning">
            {nameOf(plan, id)} überschneidet sich mit: {others.join(', ')}
            <Button
              variant="outline"
              size="xs"
              onClick={() => setPlan({ selection: { layer: 'furniture', ids: [id] } })}
            >
              Auswählen
            </Button>
          </li>
        ))}
        {plan.unassigned.map((region) => (
          <UnassignedRegion key={region.polygon.join()} plan={plan} region={region} />
        ))}
      </ul>
    </Section>
  );
}

/** Eine umschlossene Fläche bekommt einen neuen Raum oder einen, der noch keine Fläche hat. */
function UnassignedRegion({ plan, region }: { plan: LevelPlan; region: Region }) {
  const { document } = usePlan();
  const { run, error, locked } = useRun();
  const free = plan.rooms.filter(({ state }) => state !== 'closed');
  const at = labelPoint(region);
  const assign = (id: string) => {
    if (id === 'neu') {
      const name = `Raum ${Object.keys(document.entities.rooms).length + 1}`;
      const created = newId();
      if (run({ type: 'addRoom', id: created, levelId: plan.level.id, name, at }) === undefined)
        setPlan({ selection: { layer: 'rooms', ids: [created] } });
    } else if (run({ type: 'updateRoom', id, changes: { at } }) === undefined)
      setPlan({ selection: { layer: 'rooms', ids: [id] } });
  };
  return (
    <li className="grid gap-1">
      <span>Eine Fläche von {formatArea(region.area)} gehört zu keinem Raum.</span>
      <span className="flex flex-wrap gap-1">
        <Button
          variant="outline"
          size="xs"
          disabled={locked('rooms')}
          onClick={() => assign('neu')}
        >
          Raum anlegen
        </Button>
        {free.map(({ room }) => (
          <Button
            key={room.id}
            variant="outline"
            size="xs"
            disabled={locked('rooms')}
            onClick={() => assign(room.id)}
          >
            {room.name} zuordnen
          </Button>
        ))}
      </span>
      <Alert>{error}</Alert>
    </li>
  );
}

function SelectionForm({ plan, selection }: { plan: LevelPlan; selection: Selection }) {
  const { run, error, locked } = useRun();
  const disabled = locked(selection.layer);
  const remove = () => {
    if (run(removeCommand(selection)) === undefined) setPlan({ selection: undefined });
  };
  const id = selection.ids[0]!;
  const content = () => {
    if (selection.layer === 'walls')
      return <WallForm plan={plan} ids={selection.ids} disabled={disabled} run={run} />;
    if (selection.layer === 'openings') {
      const opening = plan.openings.find((item) => item.id === id)!;
      return <OpeningForm plan={plan} opening={opening} disabled={disabled} run={run} />;
    }
    if (selection.layer === 'rooms') {
      const room = plan.rooms.find((item) => item.room.id === id)!;
      return <RoomForm plan={plan} {...room} disabled={disabled} run={run} />;
    }
    if (selection.layer === 'furniture') {
      const body = plan.bodies.find(({ placement }) => placement.id === id)!;
      return <BodyForm plan={plan} body={body} disabled={disabled} run={run} />;
    }
    if (selection.layer === 'lights') {
      const light = plan.lights.find((item) => item.id === id)!;
      return <LightForm light={light} disabled={disabled} run={run} />;
    }
    const dimension = plan.dimensions.find((item) => item.id === id)!;
    return (
      <p>{dimension.points.length === 2 ? 'Maß' : `Maßkette, ${dimension.points.length} Punkte`}</p>
    );
  };
  return (
    <div className="grid gap-3" data-testid="selection">
      {content()}
      <Alert>{error}</Alert>
      <Button
        variant="outline"
        size="sm"
        className="justify-self-start"
        disabled={disabled}
        onClick={remove}
      >
        <Trash2Icon /> {selection.layer === 'rooms' ? 'Raum löschen, Wände behalten' : 'Löschen'}
      </Button>
    </div>
  );
}

export interface FormProps {
  plan: LevelPlan;
  disabled: boolean;
  run: (command: Command | undefined) => string | undefined;
}

/** „oben“ und „rechts“, wie es auf dem Plan aussieht. */
const sideName = ([x, y]: readonly [number, number]): string =>
  Math.abs(x) > Math.abs(y) ? (x > 0 ? 'rechts' : 'links') : y > 0 ? 'oben' : 'unten';

const normalOf = (wall: Wall) => vec.leftOf(vec.unit(vec.minus(wall.end, wall.start)));

function WallForm({ plan, ids, disabled, run }: FormProps & { ids: readonly string[] }) {
  const walls = ids.map((id) => plan.walls.get(id)!.wall);
  const wall = walls[0]!;
  const [distance, setDistance] = useState(100);
  const length = vec.distance(wall.start, wall.end);
  const update = (changes: {
    thickness?: number;
    height?: number | null;
    materialId?: string | null;
  }) => run({ type: 'updateWalls', ids: [...ids], changes });
  const normal = normalOf(wall);
  return (
    <>
      <p>{walls.length === 1 ? 'Wand' : `${walls.length} Wände`}</p>
      <LengthInput
        label="Dicke"
        value={wall.thickness}
        min={10}
        max={2000}
        disabled={disabled}
        onChange={(thickness) => update({ thickness })}
      />
      <LengthInput
        label="Höhe"
        value={plan.walls.get(wall.id)!.wall.height ?? plan.level.height}
        min={1}
        disabled={disabled}
        // So hoch wie das Geschoss heißt: Sie geht mit, wenn sich dessen Höhe ändert.
        onChange={(height) => update({ height: height === plan.level.height ? null : height })}
      />
      <MaterialSelect
        label="Oberfläche"
        value={
          walls.every(({ materialId }) => materialId === wall.materialId) ? wall.materialId : ''
        }
        disabled={disabled}
        onChange={(materialId) => update({ materialId })}
      />
      {walls.length === 1 && (
        <>
          <LengthInput
            label="Länge der Achse"
            value={length}
            min={1}
            disabled={disabled}
            onChange={(size) =>
              run({
                type: 'moveCorner',
                levelId: plan.level.id,
                from: wall.end,
                to: vec.between(wall.start, wall.end, size / length),
              })
            }
          />
          <div className="flex flex-wrap items-center gap-2">
            <LengthInput
              label="Verschieben um"
              value={distance}
              min={1}
              disabled={disabled}
              onChange={setDistance}
            />
            {([-1, 1] as const).map((sign) => (
              <Button
                key={sign}
                variant="outline"
                size="xs"
                disabled={disabled}
                onClick={() => run({ type: 'moveWall', id: wall.id, distance: sign * distance })}
              >
                nach {sideName(vec.times(normal, sign))}
              </Button>
            ))}
          </div>
        </>
      )}
    </>
  );
}

function OpeningForm({ plan, opening, disabled, run }: FormProps & { opening: Opening }) {
  const { id, kind, offset, width, height, sill, hinge, opensTo } = opening;
  const wall = plan.walls.get(opening.wallId)!.wall;
  const direction = vec.unit(vec.minus(wall.end, wall.start));
  const stretch = freeStretch(plan, wall.id, offset + width / 2, id);
  const update = (changes: Partial<Opening>) => run({ type: 'updateOpening', id, changes });
  const length = (label: string, value: number, min: number, key: 'width' | 'height' | 'sill') => (
    <LengthInput
      label={label}
      value={value}
      min={min}
      max={20_000}
      disabled={disabled}
      onChange={(next) => update({ [key]: next })}
    />
  );
  return (
    <>
      <p>{OPENING_LABELS[kind]}</p>
      {length('Breite', width, 50, 'width')}
      {length('Höhe', height, 50, 'height')}
      {kind === 'window' && length('Brüstung', sill, 0, 'sill')}
      {stretch && (
        <>
          <LengthInput
            label={`Abstand nach ${sideName(vec.times(direction, -1))}`}
            value={offset - stretch[0]}
            min={0}
            disabled={disabled}
            onChange={(gap) => update({ offset: stretch[0] + gap })}
          />
          <LengthInput
            label={`Abstand nach ${sideName(direction)}`}
            value={stretch[1] - offset - width}
            min={0}
            disabled={disabled}
            onChange={(gap) => update({ offset: stretch[1] - width - gap })}
          />
        </>
      )}
      {kind === 'door' && (
        <div className="flex flex-wrap gap-2">
          <Button
            variant="outline"
            size="xs"
            disabled={disabled}
            onClick={() => update({ hinge: hinge === 'end' ? 'start' : 'end' })}
          >
            Anschlag wechseln
          </Button>
          <Button
            variant="outline"
            size="xs"
            disabled={disabled}
            onClick={() => update({ opensTo: opensTo === 'right' ? 'left' : 'right' })}
          >
            Zur anderen Seite öffnen
          </Button>
        </div>
      )}
    </>
  );
}

interface RoomFormProps extends FormProps {
  room: Room;
  state: 'undrawn' | 'open' | 'closed';
  region?: Region;
}

function RoomForm({ plan, room, state, region, disabled, run }: RoomFormProps) {
  const update = (changes: {
    name?: string;
    number?: string | null;
    floorMaterialId?: string | null;
  }) => run({ type: 'updateRoom', id: room.id, changes });
  const name = useDraft(room.name, (text) =>
    text.trim() ? update({ name: text.trim() }) : 'Ein Name ist nötig.',
  );
  const number = useDraft(room.number ?? '', (text) => update({ number: text.trim() || null }));
  const { document } = usePlan();
  const unit = document.settings.lengthDisplay;
  const box = region && rectangleOf(plan, region);
  return (
    <>
      <div className="grid grid-cols-[6rem_1fr] gap-2">
        <Field label="Nummer" error={number.error}>
          {(control) => <Input {...control} {...number.input} disabled={disabled} />}
        </Field>
        <Field label="Name" error={name.error}>
          {(control) => <Input {...control} {...name.input} disabled={disabled} />}
        </Field>
      </div>
      {region && (
        <p data-testid="room-size">
          {formatArea(region.area)}, Umfang {formatLength(region.perimeter, unit)} {unit}
        </p>
      )}
      <MaterialSelect
        label="Bodenbelag"
        value={room.floorMaterialId}
        disabled={disabled}
        onChange={(floorMaterialId) => update({ floorMaterialId })}
      />
      {state === 'undrawn' && <p className="text-muted-foreground">Noch nicht gezeichnet.</p>}
      {box?.map(({ label, size, wallId, outwards }) => (
        <LengthInput
          key={label}
          label={label}
          value={size}
          min={1}
          disabled={disabled}
          onChange={(next) =>
            run({ type: 'moveWall', id: wallId, distance: outwards * (next - size) })
          }
        />
      ))}
    </>
  );
}

/** Lichte Breite und Tiefe eines rechteckigen Raums samt der Wand, die für neue Maße wandert. */
function rectangleOf(plan: LevelPlan, { polygon, sides, holes }: Region) {
  if (polygon.length !== 4 || sides.length !== 4 || holes.length > 0) return undefined;
  return (['Breite', 'Tiefe'] as const).flatMap((label, axis) => {
    const values = polygon.map((point) => point[axis]!);
    const size = Math.max(...values) - Math.min(...values);
    // Die rechte und die obere Wand gehen mit, die anderen bleiben stehen.
    const side = sides.find(({ wallId, side }) => {
      const normal = normalOf(plan.walls.get(wallId)!.wall);
      const inwards = side === 'left' ? normal : vec.times(normal, -1);
      return inwards[axis]! < -0.9999;
    });
    if (!side) return [];
    return [{ label, size, wallId: side.wallId, outwards: side.side === 'left' ? -1 : 1 }];
  });
}

function Layers() {
  const { session, document } = usePlan();
  const { run, error } = useRun();
  return (
    <Section title="Ebenen">
      <ul className="grid gap-1">
        {PLAN_LAYERS.map((layer) => {
          const { hidden = false, locked = false } = document.settings.layers?.[layer] ?? {};
          const label = LAYER_LABELS[layer];
          const toggle = (changes: { hidden?: boolean; locked?: boolean }) =>
            run({ type: 'setLayer', layer, changes });
          return (
            <li key={layer} className="flex items-center gap-1">
              <span className={hidden ? 'flex-1 text-muted-foreground' : 'flex-1'}>{label}</span>
              <Button
                variant="ghost"
                size="icon-xs"
                aria-label={`${label} sichtbar`}
                title={hidden ? 'Einblenden' : 'Ausblenden'}
                aria-pressed={!hidden}
                disabled={!session.editable}
                onClick={() => toggle({ hidden: !hidden })}
              >
                {hidden ? <EyeOffIcon /> : <EyeIcon />}
              </Button>
              <Button
                variant="ghost"
                size="icon-xs"
                aria-label={`${label} gesperrt`}
                title={locked ? 'Entsperren' : 'Sperren'}
                aria-pressed={locked}
                disabled={!session.editable}
                onClick={() => toggle({ locked: !locked })}
              >
                {locked ? <LockIcon /> : <LockOpenIcon />}
              </Button>
            </li>
          );
        })}
      </ul>
      <Alert>{error}</Alert>
    </Section>
  );
}

function Lists({ plan }: { plan: LevelPlan }) {
  const { selection, document } = usePlan();
  const unit = document.settings.lengthDisplay;
  const text = (value: number) => formatLength(value, unit);
  const groups: { layer: Selection['layer']; items: { id: string; label: string }[] }[] = [
    {
      layer: 'rooms',
      items: plan.rooms.map(({ room, region }) => ({
        id: room.id,
        label: region ? `${room.name}, ${formatArea(region.area)}` : room.name,
      })),
    },
    {
      layer: 'walls',
      items: [...plan.walls.values()].map(({ wall, length }, index) => ({
        id: wall.id,
        label: `Wand ${index + 1}, ${text(length)} lang, ${text(wall.thickness)} dick`,
      })),
    },
    {
      layer: 'openings',
      items: plan.openings.map(({ id, kind, width, height }) => ({
        id,
        label: `${OPENING_LABELS[kind]}, ${text(width)} / ${text(height)}`,
      })),
    },
    {
      layer: 'furniture',
      items: plan.bodies.map(({ placement, definition: { size } }) => ({
        id: placement.id,
        label: `${nameOf(plan, placement.id)}, ${size.map(text).join(' / ')}`,
      })),
    },
    {
      layer: 'lights',
      items: plan.lights.map(({ id, name, lumens }) => ({ id, label: `${name}, ${lumens} lm` })),
    },
    {
      layer: 'dimensions',
      items: plan.dimensions.map(({ id, points }, index) => ({
        id,
        label: `Maß ${index + 1}, ${points.length} Punkte`,
      })),
    },
  ];
  const shown = groups.filter(({ items }) => items.length > 0);
  if (shown.length === 0) return null;
  return (
    <Section title="Bauteile">
      {shown.map(({ layer, items }) => (
        <details key={layer}>
          <summary>
            {LAYER_LABELS[layer]} ({items.length})
          </summary>
          <ul className="grid gap-0.5 py-1">
            {items.map(({ id, label }) => (
              <li key={id}>
                <Button
                  variant={selection?.ids.includes(id) ? 'secondary' : 'ghost'}
                  size="xs"
                  aria-pressed={selection?.ids.includes(id) ?? false}
                  className="w-full justify-start"
                  onClick={() => setPlan({ selection: { layer, ids: [id] } })}
                >
                  {label}
                </Button>
              </li>
            ))}
          </ul>
        </details>
      ))}
    </Section>
  );
}
