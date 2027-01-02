import {
  adjustUnderlay,
  boundsOf,
  drawPlan,
  formatLength,
  pick,
  planOfLevel,
  snap,
  vec,
  type Command,
  type LevelPlan,
  type Shape,
  type Snap,
  type SnapKind,
  type Vec2,
} from '@interior-studio/core';
import {
  paint,
  paintUnderlays,
  toScreen,
  toWorld,
  type PlanColors,
  type View,
} from '@interior-studio/render';
import { MaximizeIcon, MinusIcon, PlusIcon } from 'lucide-react';
import {
  useEffect,
  useMemo,
  useRef,
  useState,
  type KeyboardEvent,
  type PointerEvent,
  type ReactNode,
} from 'react';
import { attempt, COMMAND_ERRORS } from '@/app/texts';
import { Button } from '@/ui/button';
import { Input } from '@/ui/input';
import { setPlan, usePlan } from './plan-state';
import {
  aim,
  click,
  commandAt,
  createdBy,
  dragCommand,
  isOpeningTool,
  removeCommand,
  tryOut,
  typed,
  type Grip,
  type Selection,
  type Tool,
  type ToolContext,
} from './tools';
import {
  boundsOfPoints,
  painted,
  segmentsNear,
  underlayBounds,
  useSegments,
  useUnderlays,
  type LoadedUnderlay,
} from './underlays';

const SNAP_LABELS: Record<SnapKind, string> = {
  end: 'Endpunkt',
  corner: 'Ecke',
  middle: 'Mitte',
  perpendicular: 'Lot',
  axis: 'Wandachse',
  face: 'Wandseite',
  underlay: 'Vorlage',
  aligned: 'Ausgerichtet',
  grid: 'Raster',
};
const HINTS: Record<Tool, [string, string]> = {
  select: ['Anklicken wählt aus, Ziehen verschiebt. Ins Leere ziehen bewegt den Plan.', ''],
  room: ['Erste lichte Ecke des Raums setzen.', 'Gegenüberliegende Ecke setzen.'],
  wall: ['Anfang der Wand setzen.', 'Weiter zur nächsten Ecke. Noch ein Klick darauf beendet.'],
  door: ['Auf eine Wand klicken. Die Tür öffnet zur Seite des Zeigers.', ''],
  window: ['Auf eine Wand klicken.', ''],
  passage: ['Auf eine Wand klicken.', ''],
  dimension: [
    'Zwei oder mehr Ecken anklicken.',
    'Weitere Ecke anklicken oder das Maß daneben absetzen.',
  ],
};
/** Bildschirmpunkte, in denen etwas als getroffen gilt. */
const REACH = 9;
const MIN_ZOOM = 0.002;
const MAX_ZOOM = 5;

/** Rasterweite, die auf dem Bildschirm gerade noch zu treffen ist. */
const gridFor = (zoom: number) => [10, 50, 100, 500, 1000].find((size) => size * zoom >= 6) ?? 1000;

interface Drag {
  grip: Grip | undefined;
  /** Anfang im Plan und auf dem Bildschirm. */
  world: Vec2;
  screen: Vec2;
  center: Vec2;
  moved: boolean;
}

export function PlanCanvas({ plan }: { plan: LevelPlan }) {
  const { session, document, history, tool, options, selection, scale, adjusting } = usePlan();
  const underlays = useUnderlays(plan);
  const segments = useSegments(underlays);
  const canvas = useRef<HTMLCanvasElement>(null);
  const [size, setSize] = useState<[number, number]>([0, 0]);
  const [camera, setCamera] = useState<{ center: Vec2; zoom: number }>();
  const [pointer, setPointer] = useState<Vec2>();
  const [points, setPoints] = useState<Snap[]>([]);
  const [drag, setDrag] = useState<Drag>();
  const [entry, setEntry] = useState('');
  const [message, setMessage] = useState<{ text: string; error?: boolean }>();
  const levelId = plan.level.id;
  const settled = useMemo(() => drawPlan(document, levelId, scale), [document, levelId, scale]);
  const colors = useColors(canvas);

  // Ein anderes Werkzeug oder Geschoss beginnt von vorn.
  const [lastLevel, setLastLevel] = useState(levelId);
  if (levelId !== lastLevel) {
    setLastLevel(levelId);
    setCamera(undefined);
  }
  const mode = `${tool}:${levelId}`;
  const [lastMode, setLastMode] = useState(mode);
  if (mode !== lastMode) {
    setLastMode(mode);
    setPoints([]);
    setDrag(undefined);
    setEntry('');
    setMessage(undefined);
  }

  // Der Ausschnitt richtet sich nur beim Öffnen und auf Wunsch nach dem Plan, sonst bleibt er stehen.
  const { center, zoom } = camera ?? fit(settled, underlays, size);
  if (!camera && size[0] > 0) setCamera({ center, zoom });
  const view: View = { center, zoom, width: size[0], height: size[1] };

  const nearby = (at: Vec2, only?: string) =>
    [...segments]
      .filter(([id]) => only === undefined || id === only)
      .flatMap(([, list]) => segmentsNear(list, at, REACH / zoom));
  const context: ToolContext = {
    tool,
    options,
    plan,
    reach: REACH / zoom,
    grid: gridFor(zoom),
    underlay: (at) => nearby(at),
    roomName: `Raum ${Object.keys(document.entities.rooms).length + 1}`,
  };
  /** Punkte beim Ausrichten: die der Vorlage, nur das Ziel beim Verschieben liegt im Plan. */
  const adjustAt = (at: Vec2): Snap => {
    const inPlan = adjusting?.kind === 'move' && adjusting.points.length === 1;
    return snap(inPlan ? plan : undefined, at, {
      reach: REACH / zoom,
      grid: 0,
      target: 'faces',
      underlay: inPlan ? [] : nearby(at, adjusting?.id),
    });
  };
  const target = pointer && (adjusting ? adjustAt(pointer) : aim(context, points, pointer));
  const gripSnap = (at: Vec2): Snap =>
    aim({ ...context, tool: 'wall', options: { ...options, reference: 'axis' } }, [], at);

  const planned = (): Command | undefined => {
    if (!session.editable || !pointer || !target) return undefined;
    if (!drag) return tool === 'select' ? undefined : commandAt(context, points, target);
    if (!drag.grip || !drag.moved) return undefined;
    return dragCommand(plan, drag.grip, drag.world, pointer, gripSnap(pointer));
  };
  const command = planned();
  const trial = command && tryOut(history, command, new Date().toISOString());
  const preview = trial && 'document' in trial ? trial : undefined;
  const shapes = preview ? drawPlan(preview.document, levelId, scale) : settled;
  const fresh = preview && createdBy(preview.command);
  const marked = new Set(fresh && !drag ? fresh.ids : selection?.ids);

  useEffect(() => {
    const element = canvas.current?.parentElement;
    if (!element) return undefined;
    const observer = new ResizeObserver(() => setSize([element.clientWidth, element.clientHeight]));
    observer.observe(element);
    return () => observer.disconnect();
  }, []);

  useEffect(() => {
    const element = canvas.current;
    const brush = element?.getContext('2d');
    if (!element || !brush || !colors || size[0] === 0) return;
    const ratio = window.devicePixelRatio;
    element.width = Math.round(size[0] * ratio);
    element.height = Math.round(size[1] * ratio);
    brush.setTransform(ratio, 0, 0, ratio, 0, 0);
    drawGrid(brush, view, colors.grid);
    paintUnderlays(brush, painted(underlays, colors.dark), view, colors);
    paint(brush, shapes, view, zoom * scale, colors, marked);
    const shown = preview ? planOfLevel(preview.document, levelId) : plan;
    drawOverlay(brush, view, colors, {
      points: adjusting ? adjusting.points.map((point) => ({ point, kind: 'end' })) : points,
      target: tool === 'select' && !adjusting ? undefined : target,
      handles: shown && selection ? handlesOf(shown, selection) : [],
    });
  });

  // React hängt Rad-Ereignisse passiv an, dann ließe sich das Blättern der Seite nicht verhindern.
  const zoomAt = (at: Vec2, factor: number) => {
    const next = Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, zoom * factor));
    const fixed = toWorld(view, at);
    const moved = toWorld({ ...view, zoom: next }, at);
    setCamera({ center: vec.plus(center, vec.minus(fixed, moved)), zoom: next });
  };
  const onWheel = useRef<(event: WheelEvent) => void>(undefined);
  useEffect(() => {
    onWheel.current = (event) => {
      event.preventDefault();
      const lines = event.deltaMode === 1 ? 30 : 1;
      const strength = event.ctrlKey ? 0.01 : 0.002;
      zoomAt(positionOf(event, canvas.current!), Math.exp(-event.deltaY * lines * strength));
    };
  });
  useEffect(() => {
    const element = canvas.current!;
    const listener = (event: WheelEvent) => onWheel.current?.(event);
    element.addEventListener('wheel', listener, { passive: false });
    return () => element.removeEventListener('wheel', listener);
  }, []);

  const execute = (next: Command): boolean => {
    const result = tryOut(history, next, new Date().toISOString());
    if ('error' in result) {
      setMessage({ text: COMMAND_ERRORS[result.error], error: true });
      return false;
    }
    const problem = attempt(() => session.execute(result.command));
    setMessage(problem === undefined ? undefined : { text: problem, error: true });
    if (problem !== undefined) return false;
    const created = createdBy(result.command);
    if (created) setPlan({ selection: created });
    return true;
  };

  /** Klick oder Eingabetaste an einer Stelle. */
  const act = (at: Vec2, extend = false) => {
    if (adjusting) return adjust(adjustAt(at).point);
    if (tool === 'select') {
      const found = pick(document, levelId, settled, at, REACH / zoom);
      setPlan({ selection: found && extended(selection, found, extend) });
      setMessage(undefined);
      return;
    }
    const aimed = aim(context, points, at);
    place(points, aimed);
  };
  const adjust = (point: Vec2) => {
    if (!adjusting) return;
    const { id, kind } = adjusting;
    const marks = [...adjusting.points.slice(0, adjusting.points.length % 2), point];
    const [from, to] = marks;
    // Die Länge zum Maßstab wird im Panel „Vorlagen“ eingetragen.
    if (!from || !to || kind === 'scale')
      return setPlan({ adjusting: { id, kind, points: marks } });
    const changes = adjustUnderlay(document.entities.underlays[id]!, { kind }, from, to);
    if (changes && execute({ type: 'updateUnderlay', id, changes }))
      setPlan({ adjusting: undefined });
  };
  const place = (before: Snap[], aimed: Snap) => {
    const result = click(context, before, aimed);
    if (!result.command && isOpeningTool(tool)) {
      setMessage({ text: 'Hier ist kein Platz in einer Wand.', error: true });
      return;
    }
    if (!result.command || execute(result.command)) {
      setPoints(result.points);
      if (!result.command) setMessage(undefined);
    }
  };
  const applyEntry = () => {
    const parts = typed(context, points, pointer ?? center, entry, document.settings.lengthDisplay);
    if (!parts) {
      const wanted = tool === 'room' ? 'Zum Beispiel 4200 x 3600.' : 'Zum Beispiel 3600.';
      setMessage({ text: `Dieses Maß ist nicht lesbar. ${wanted}`, error: true });
      return;
    }
    place(parts.from ? [parts.from] : points, parts.target);
    setPointer(parts.target.point);
    setEntry('');
    canvas.current?.focus();
  };

  const cancel = () => {
    if (drag) setDrag(undefined);
    else if (adjusting) setPlan({ adjusting: undefined });
    else if (points.length > 0) setPoints([]);
    else if (tool !== 'select') setPlan({ tool: 'select' });
    else setPlan({ selection: undefined });
    setMessage(undefined);
  };
  const remove = () => {
    const removal = selection && session.editable && removeCommand(selection);
    if (removal && execute(removal)) setPlan({ selection: undefined });
  };

  const onPointerDown = (event: PointerEvent<HTMLCanvasElement>) => {
    const screen = positionOf(event, event.currentTarget);
    const world = toWorld(view, screen);
    event.currentTarget.focus();
    if (event.button === 0 && (tool !== 'select' || adjusting)) {
      // Der Klick zählt beim Drücken, so verrutscht beim Loslassen nichts.
      setPointer(world);
      act(world);
      return;
    }
    if (event.button > 1) return;
    event.preventDefault();
    event.currentTarget.setPointerCapture(event.pointerId);
    const grip = event.button === 0 && session.editable ? gripAt(world) : undefined;
    setPointer(world);
    setDrag({ grip, world, screen, center, moved: false });
  };
  const gripAt = (world: Vec2): Grip | undefined => {
    const handle = (selection ? handlesOf(plan, selection) : []).find(
      ({ at }) => vec.distance(at, world) <= REACH / zoom,
    );
    if (handle) return handle.grip;
    const found = pick(document, levelId, settled, world, REACH / zoom);
    return found && found.layer !== 'rooms' ? { kind: 'body', ...found } : undefined;
  };
  const onPointerMove = (event: PointerEvent<HTMLCanvasElement>) => {
    const screen = positionOf(event, event.currentTarget);
    setPointer(toWorld(view, screen));
    if (!drag) return;
    const moved = drag.moved || vec.distance(screen, drag.screen) > 3;
    if (moved !== drag.moved) setDrag({ ...drag, moved });
    if (moved && !drag.grip) {
      const [x, y] = vec.times(vec.minus(screen, drag.screen), 1 / zoom);
      setCamera({ center: [drag.center[0] - x, drag.center[1] + y], zoom });
    }
  };
  const onPointerUp = (event: PointerEvent<HTMLCanvasElement>) => {
    if (!drag) return;
    setDrag(undefined);
    if (!drag.moved) {
      if (event.button === 0) act(drag.world, event.shiftKey);
      return;
    }
    if (!drag.grip) return;
    const { grip } = drag;
    if (command && execute(command)) {
      const moved: Selection =
        grip.kind === 'body'
          ? { layer: grip.layer, ids: [grip.id] }
          : { layer: 'walls', ids: [grip.wallId] };
      setPlan({ selection: moved });
    }
  };

  const onKeyDown = (event: KeyboardEvent<HTMLCanvasElement>) => {
    const { key } = event;
    if (event.ctrlKey || event.metaKey) {
      // Ein begonnener Zug ist der jüngste Schritt und wird als erster zurückgenommen.
      if (key.toLowerCase() === 'z' && !event.shiftKey && points.length > 0) {
        event.preventDefault();
        event.stopPropagation();
        setPoints(points.slice(0, -1));
      }
      return;
    }
    if (event.altKey) return;
    const arrow = ARROWS[key];
    if (arrow) {
      const step = event.shiftKey ? 10 : Math.max(100, context.grid);
      const from = target?.point ?? pointer ?? center;
      const next = vec.plus(from, vec.times(arrow, step));
      setPointer(next);
      const { point, kind } = aim({ ...context, reach: 1 }, points, next);
      setMessage({ text: `${SNAP_LABELS[kind]}: ${coordinates(point)}` });
      const [x, y] = toScreen(view, next);
      // Der Zeiger bleibt im Bild.
      if (x < 20 || y < 20 || x > size[0] - 20 || y > size[1] - 20)
        setCamera({ center: next, zoom });
    } else if (key === 'Enter') act(pointer ?? center, event.shiftKey);
    else if (key === 'Escape') cancel();
    else if (key === 'Delete' || key === 'Backspace') remove();
    else if (key === '+') zoomAt([size[0] / 2, size[1] / 2], 1.25);
    else if (key === '-') zoomAt([size[0] / 2, size[1] / 2], 0.8);
    else if (/^[\d,]$/.test(key) && entryLabel) {
      setEntry(key);
      input.current?.focus();
    } else return;
    event.preventDefault();
  };
  const input = useRef<HTMLInputElement>(null);
  const entryLabel = session.editable
    ? tool === 'room'
      ? 'Breite x Tiefe'
      : tool === 'wall' && points.length > 0
        ? 'Länge'
        : undefined
    : undefined;
  const unit = document.settings.lengthDisplay;
  const coordinates = ([x, y]: Vec2) =>
    `${formatLength(x, unit)} / ${formatLength(y, unit)} ${unit}`;
  const last = points.at(-1);
  const measure =
    target && last && tool === 'room'
      ? `${formatLength(Math.abs(target.point[0] - last.point[0]), unit)} x ${formatLength(Math.abs(target.point[1] - last.point[1]), unit)} ${unit}`
      : target && last && tool === 'wall'
        ? `${formatLength(vec.distance(last.point, target.point), unit)} ${unit}`
        : undefined;
  const hint =
    HINTS[tool][points.length > (tool === 'dimension' ? 1 : 0) ? 1 : 0] || HINTS[tool][0];
  const failed = trial && 'error' in trial ? COMMAND_ERRORS[trial.error] : undefined;

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <div className="relative min-h-0 flex-1 overflow-hidden">
        <canvas
          ref={canvas}
          tabIndex={0}
          role="application"
          aria-label="Zeichenfläche"
          aria-describedby="plan-hint"
          data-testid="plan-canvas"
          data-center={center.join()}
          data-zoom={zoom}
          className="absolute inset-0 size-full touch-none outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset"
          style={{
            cursor:
              tool === 'select' && !adjusting
                ? drag?.moved
                  ? 'grabbing'
                  : 'default'
                : 'crosshair',
          }}
          onPointerDown={onPointerDown}
          onPointerMove={onPointerMove}
          onPointerUp={onPointerUp}
          onPointerCancel={() => setDrag(undefined)}
          onPointerLeave={() => !drag && setPointer(undefined)}
          onKeyDown={onKeyDown}
        />
        <div className="absolute top-2 right-2 grid gap-1">
          <ViewButton label="Vergrößern" onClick={() => zoomAt([size[0] / 2, size[1] / 2], 1.25)}>
            <PlusIcon />
          </ViewButton>
          <ViewButton label="Verkleinern" onClick={() => zoomAt([size[0] / 2, size[1] / 2], 0.8)}>
            <MinusIcon />
          </ViewButton>
          <ViewButton label="Alles zeigen" onClick={() => setCamera(undefined)}>
            <MaximizeIcon />
          </ViewButton>
        </div>
      </div>
      <div className="flex min-h-10 flex-wrap items-center gap-x-4 gap-y-1 border-t px-3 py-1 text-xs">
        {entryLabel && (
          <label className="flex items-center gap-2">
            {entryLabel}
            <Input
              ref={input}
              value={entry}
              inputMode="text"
              className="h-7 w-32 tabular-nums"
              placeholder={unit}
              onChange={(event) => setEntry(event.target.value)}
              onKeyDown={(event) => {
                if (event.key === 'Enter') applyEntry();
                if (event.key === 'Escape') {
                  setEntry('');
                  canvas.current?.focus();
                }
              }}
            />
          </label>
        )}
        {measure !== undefined && <span className="tabular-nums">{measure}</span>}
        <span id="plan-hint" className="text-muted-foreground">
          {adjusting
            ? 'Zwei Punkte für die Vorlage anklicken. Escape bricht ab.'
            : session.editable
              ? hint
              : 'Nur zum Lesen. Ziehen bewegt den Plan.'}
        </span>
        <span
          role="status"
          className={message?.error || failed ? 'text-destructive' : 'sr-only'}
          data-testid="plan-message"
        >
          {message?.text ?? failed}
        </span>
        {target && (
          <span className="ml-auto text-muted-foreground tabular-nums" data-testid="plan-position">
            {(adjusting || (tool !== 'select' && !isOpeningTool(tool))) &&
              `${SNAP_LABELS[target.kind]} · `}
            {coordinates(target.point)}
          </span>
        )}
      </div>
    </div>
  );
}

function ViewButton(props: { label: string; onClick: () => void; children: ReactNode }) {
  return (
    <Button
      variant="outline"
      size="icon-sm"
      aria-label={props.label}
      title={props.label}
      onClick={props.onClick}
    >
      {props.children}
    </Button>
  );
}

const ARROWS: Record<string, Vec2> = {
  ArrowLeft: [-1, 0],
  ArrowRight: [1, 0],
  ArrowUp: [0, 1],
  ArrowDown: [0, -1],
};

const positionOf = (event: { clientX: number; clientY: number }, element: Element): Vec2 => {
  const { left, top } = element.getBoundingClientRect();
  return [event.clientX - left, event.clientY - top];
};

/** Mit Umschalttaste kommen weitere Wände dazu oder gehen wieder weg. */
function extended(
  selection: Selection | undefined,
  { layer, id }: { layer: Selection['layer']; id: string },
  extend: boolean,
): Selection {
  if (!extend || layer !== 'walls' || selection?.layer !== 'walls') return { layer, ids: [id] };
  const without = selection.ids.filter((other) => other !== id);
  return { layer, ids: without.length < selection.ids.length ? without : [...without, id] };
}

/** Ausschnitt, in dem alles Platz hat. Ein leerer Plan zeigt rund zehn mal acht Meter. */
function fit(
  shapes: readonly Shape[],
  underlays: readonly LoadedUnderlay[],
  [width, height]: [number, number],
) {
  const both = [boundsOf(shapes), underlayBounds(underlays)].flatMap((bounds) =>
    bounds ? [bounds.min, bounds.max] : [],
  );
  const bounds = boundsOfPoints(both) ?? { min: [-1000, -1000], max: [9000, 7000] };
  const [w, h] = vec.minus(bounds.max, bounds.min);
  const zoom = Math.min((width - 80) / Math.max(w, 1), (height - 80) / Math.max(h, 1));
  return {
    center: vec.between(bounds.min, bounds.max, 0.5),
    zoom: Math.min(0.5, Math.max(MIN_ZOOM, zoom)),
  };
}

type Colors = PlanColors & { grid: string; accent: string; paper: string; dark: boolean };

/** Farben aus den Design-Tokens. Nach einem Wechsel zwischen hell und dunkel neu gelesen. */
function useColors(canvas: { current: HTMLCanvasElement | null }): Colors | undefined {
  const [colors, setColors] = useState<Colors>();
  useEffect(() => {
    const read = () => {
      const style = getComputedStyle(canvas.current!);
      const token = (name: string) => style.getPropertyValue(`--${name}`).trim();
      setColors({
        ink: token('foreground'),
        wall: token('input'),
        selected: token('ring'),
        grid: token('border'),
        accent: token('primary'),
        paper: token('surface'),
        font: style.fontFamily,
        dark: document.documentElement.classList.contains('dark'),
      });
    };
    read();
    const observer = new MutationObserver(read);
    observer.observe(document.documentElement, { attributeFilter: ['class'] });
    return () => observer.disconnect();
  }, [canvas]);
  return colors;
}

/** Linien alle Meter, weit herausgezoomt alle zehn. */
function drawGrid(brush: CanvasRenderingContext2D, view: View, color: string): void {
  const step = [1000, 10_000, 100_000].find((size) => size * view.zoom >= 12);
  brush.clearRect(0, 0, view.width, view.height);
  if (step === undefined) return;
  const [left, top] = toWorld(view, [0, 0]);
  const [right, bottom] = toWorld(view, [view.width, view.height]);
  brush.strokeStyle = color;
  brush.lineWidth = 0.5;
  brush.beginPath();
  for (let x = Math.ceil(left / step) * step; x <= right; x += step) {
    const [at] = toScreen(view, [x, 0]);
    brush.moveTo(at, 0);
    brush.lineTo(at, view.height);
  }
  for (let y = Math.ceil(bottom / step) * step; y <= top; y += step) {
    const [, at] = toScreen(view, [0, y]);
    brush.moveTo(0, at);
    brush.lineTo(view.width, at);
  }
  brush.stroke();
}

interface Handle {
  at: Vec2;
  grip: Grip;
}
/** Griffe an den Enden einer einzeln ausgewählten Wand. */
function handlesOf(plan: LevelPlan, { layer, ids }: Selection): Handle[] {
  const wall = layer === 'walls' && ids.length === 1 ? plan.walls.get(ids[0]!)?.wall : undefined;
  if (!wall) return [];
  return (['start', 'end'] as const).map((kind) => ({
    at: wall[kind],
    grip: { kind, wallId: wall.id },
  }));
}

function drawOverlay(
  brush: CanvasRenderingContext2D,
  view: View,
  colors: Colors,
  { points, target, handles }: { points: Snap[]; target: Snap | undefined; handles: Handle[] },
): void {
  brush.lineWidth = 1;
  brush.strokeStyle = colors.accent;
  brush.fillStyle = colors.paper;
  if (target?.guide) {
    const [[x1, y1], [x2, y2]] = [toScreen(view, target.guide), toScreen(view, target.point)];
    brush.setLineDash([4, 4]);
    brush.beginPath();
    brush.moveTo(x1, y1);
    brush.lineTo(x2, y2);
    brush.stroke();
    brush.setLineDash([]);
  }
  for (const { at } of handles) {
    const [x, y] = toScreen(view, at);
    brush.beginPath();
    brush.rect(x - 4, y - 4, 8, 8);
    brush.fill();
    brush.stroke();
  }
  for (const { point } of points) {
    const [x, y] = toScreen(view, point);
    brush.beginPath();
    brush.arc(x, y, 3.5, 0, Math.PI * 2);
    brush.fill();
    brush.stroke();
  }
  if (!target) return;
  const [x, y] = toScreen(view, target.point);
  brush.beginPath();
  if (target.kind === 'grid') {
    brush.moveTo(x - 6, y);
    brush.lineTo(x + 6, y);
    brush.moveTo(x, y - 6);
    brush.lineTo(x, y + 6);
  } else brush.rect(x - 5, y - 5, 10, 10);
  brush.stroke();
}
