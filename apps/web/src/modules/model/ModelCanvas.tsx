import {
  collisionsOf,
  labelPoint,
  PLAN_LAYERS,
  planOfLevel,
  formatLength,
  meshNormal,
  placeAt,
  vec,
  type Command,
  type Point3,
  type LevelPlan,
  type PlanLayer,
  type Vec2,
} from '@interior-studio/core';
import {
  alongLine,
  applyCamera,
  disposeMark,
  faceAt,
  markOf,
  frame,
  LightRig,
  look,
  onPlane,
  orbit,
  pan,
  scaleAtTarget,
  SceneModel,
  standAt,
  walk,
  zoom,
  type CameraState,
  type Hit,
  type SceneOptions,
} from '@interior-studio/render/model';
import { Canvas, useThree } from '@react-three/fiber';
import {
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type KeyboardEvent,
  type PointerEvent,
} from 'react';
import { Group, PCFShadowMap, PerspectiveCamera } from 'three';
import { COMMAND_ERRORS } from '@/app/texts';
import { setPlan, usePlan } from '@/modules/plan/plan-state';
import { dragCommand, removeCommand, tryOut } from '@/modules/plan/tools';
import { nameOf } from '@/modules/plan/ElementsPanel';
import { intoBody, keepFace, meshOf, shaperNow, tryShape } from './shape';

interface Drag {
  kind: 'orbit' | 'pan' | 'move' | 'pull';
  screen: Vec2;
  camera: CameraState;
  hit: Hit | undefined;
  moved: boolean;
  /** Stelle auf der Ebene des angefassten Punkts. */
  to: Vec2 | undefined;
  /** Wo der Zug an einer Fläche begann, gemessen entlang ihrer Richtung, und wie weit er ging. */
  from?: number;
  distance?: number;
}
const TURN = 0.006;
const STEP = Math.PI / 36;

/** Kamera für ein Geschoss, das noch niemand gedreht hat. */
export function defaultCamera(
  plan: LevelPlan,
  aspect: number,
  direction: Parameters<typeof frame>[1] = 'corner',
): CameraState {
  const scene = new SceneModel();
  scene.update(plan);
  const bounds = scene.bounds() ?? { min: [0, 0, 0], max: [5000, 4000, plan.level.height] };
  scene.dispose();
  return frame(bounds, direction, aspect);
}
/** In Augenhöhe im gewählten oder ersten Raum, mit dem Rücken zur Wand und dem weitesten Blick. */
export function walkingCamera(plan: LevelPlan, roomId: string | undefined): CameraState {
  const region = plan.rooms.find(({ room }) => room.id === roomId)?.region ?? plan.regions[0];
  if (!region) return standAt([0, 0]);
  const middle = labelPoint(region);
  const far = region.polygon.reduce((best, point) =>
    vec.distance(point, middle) > vec.distance(best, middle) + 1 ? point : best,
  );
  const ahead = vec.unit(vec.minus(far, middle));
  const back = (distance: number) => vec.minus(middle, vec.times(ahead, distance));
  let distance = 0;
  while (distance < 10_000 && vec.contains(region.polygon, back(distance + 500))) distance += 100;
  return standAt(back(distance), Math.atan2(ahead[1], ahead[0]));
}

interface Props {
  plan: LevelPlan;
  models: SceneOptions['models'];
  images: SceneOptions['images'];
}
export function ModelCanvas({ plan, models, images }: Props) {
  const { session, document, history, selection, camera: chosen, walking, cut, spot } = usePlan();
  const element = useRef<HTMLDivElement>(null);
  const [size, setSize] = useState<[number, number]>([0, 0]);
  const [drag, setDrag] = useState<Drag>();
  const [message, setMessage] = useState<string>();
  const [scene] = useState(() => new SceneModel());
  const [rig] = useState(() => new LightRig());
  useEffect(
    () => () => {
      scene.dispose();
      rig.dispose();
    },
    [scene, rig],
  );
  const body =
    selection?.layer === 'furniture' && selection.ids.length === 1
      ? plan.bodies.find(({ placement }) => placement.id === selection.ids[0])
      : undefined;
  const aspect = size[0] / Math.max(1, size[1]);
  const levelId = plan.level.id;

  useEffect(() => {
    // Beim Verlassen meldet sich der Beobachter noch einmal, wenn der Verweis schon leer ist.
    const box = element.current!;
    const observer = new ResizeObserver(() => setSize([box.clientWidth, box.clientHeight]));
    observer.observe(box);
    return () => observer.disconnect();
  }, []);
  // Der Blick richtet sich nur beim Öffnen und auf Wunsch nach dem Modell, sonst bleibt er stehen.
  const fallback = useMemo(() => defaultCamera(plan, aspect || 1), [plan, aspect]);
  const camera = chosen ?? fallback;
  useEffect(() => {
    if (!chosen && size[0] > 0) setPlan({ camera: fallback });
  }, [chosen, fallback, size]);

  const active = body && spot?.spot.kind === 'face' ? spot.spot.face : undefined;
  const pulled =
    drag?.kind === 'pull' && drag.distance && body && active !== undefined
      ? tryShape((shaper) => shaper.pushPull(meshOf(body.definition)!, active, drag.distance!))
      : undefined;
  const command: Command | undefined =
    pulled && 'mesh' in pulled
      ? { type: 'reshape', id: body!.definition.id, ...pulled.mesh }
      : drag?.kind === 'move' && drag.moved && drag.hit && drag.to
        ? dragCommand(
            plan,
            { kind: 'body', layer: drag.hit.layer, id: drag.hit.id },
            [drag.hit.point[0], drag.hit.point[1]],
            drag.to,
            { point: drag.to, kind: 'grid' },
          )
        : undefined;
  const trial = command && tryOut(history, command, new Date().toISOString());
  const shown = (trial && 'document' in trial && planOfLevel(trial.document, levelId)) || plan;
  const [mark] = useState(() => new Group());
  useLayoutEffect(() => {
    const mesh = body && !pulled && meshOf(body.definition);
    if (!mesh || !spot) return undefined;
    const { transform } = body.placement;
    const shape = markOf(mesh, spot.spot, placeAt(transform, body.definition.size));
    mark.add(shape);
    return () => {
      mark.remove(shape);
      disposeMark(shape);
    };
  }, [mark, body, spot, pulled]);
  const collisions = useMemo(() => collisionsOf(shown), [shown]);

  const layers = (key: 'hidden' | 'locked'): ReadonlySet<PlanLayer> =>
    new Set(PLAN_LAYERS.filter((layer) => document.settings.layers?.[layer]?.[key]));
  useLayoutEffect(() => {
    scene.update(shown, {
      cut,
      models,
      images,
      materials: document.entities.materials,
      hidden: layers('hidden'),
      locked: layers('locked'),
      selected: new Set(selection?.ids),
      colliding: new Set(collisions.map(({ id }) => id)),
      // Von innen gehört die Decke dazu, von außen würde sie alles verdecken.
      ceiling: walking && !cut,
      lit: document.settings.lighting?.mode === 'real',
    });
    rig.update(shown, document.settings.lighting, {
      hidden: layers('hidden'),
      selected: new Set(selection?.ids),
    });
  });

  const toView = ([x, y]: Vec2): Vec2 => [(2 * x) / size[0] - 1, 1 - (2 * y) / size[1]];
  const hitAt = (screen: Vec2) => {
    const eye = new PerspectiveCamera();
    applyCamera(eye, camera, aspect);
    const lamp = layers('locked').has('lights') ? undefined : rig.pick(eye, toView(screen));
    const hit = scene.pick(eye, toView(screen));
    const away = ({ point }: Hit) =>
      Math.hypot(...point.map((value, axis) => value - camera.position[axis]!));
    return lamp && (!hit || away(lamp) < away(hit)) ? lamp : hit;
  };
  const show = (next: CameraState) => setPlan({ camera: next });
  /** Die Fläche des gewählten Körpers unter einer Stelle. */
  const faceUnder = (hit: Hit | undefined) => {
    const mesh = body && hit?.id === body.placement.id ? meshOf(body.definition) : undefined;
    if (!mesh || !body) return undefined;
    return faceAt(mesh, intoBody(body.placement.transform, body.definition.size)(hit!.point));
  };
  /** Wie weit eine Stelle des Bildes entlang der Richtung der gewählten Fläche liegt. */
  const pullAt = (screen: Vec2, hit: Hit) => {
    const mesh = body && meshOf(body.definition);
    if (!mesh || active === undefined) return undefined;
    const [x, y, z] = meshNormal(mesh, mesh.faces[active]!);
    const place = placeAt(body.placement.transform, body.definition.size);
    const [from, to] = [place([0, 0, 0]), place([x, y, z])];
    const direction = to.map((value, axis) => value - from[axis]!) as Point3;
    return alongLine(camera, aspect, toView(screen), hit.point, direction);
  };

  const onPointerDown = (event: PointerEvent<HTMLDivElement>) => {
    if (event.button > 2) return;
    event.preventDefault();
    event.currentTarget.focus();
    event.currentTarget.setPointerCapture(event.pointerId);
    const screen = positionOf(event, event.currentTarget);
    const hit = hitAt(screen);
    // Möbel lassen sich sofort ziehen. Wände und Öffnungen erst, wenn sie schon gewählt sind.
    const grip =
      hit !== undefined &&
      hit.layer !== 'rooms' &&
      (hit.layer === 'furniture' ||
        hit.layer === 'lights' ||
        selection?.ids.includes(hit.id) === true);
    const kind =
      event.button > 0 || event.shiftKey ? 'pan' : grip && session.editable ? 'move' : 'orbit';
    const pull =
      kind === 'move' && active !== undefined && shaperNow() && faceUnder(hit) === active
        ? pullAt(screen, hit!)
        : undefined;
    setDrag({
      kind: pull === undefined ? kind : 'pull',
      screen,
      camera,
      hit,
      moved: false,
      to: undefined,
      ...(pull !== undefined && { from: pull }),
    });
    setMessage(undefined);
  };
  const onPointerMove = (event: PointerEvent<HTMLDivElement>) => {
    if (!drag) return;
    const screen = positionOf(event, event.currentTarget);
    const [dx, dy] = vec.minus(screen, drag.screen);
    const moved = drag.moved || Math.hypot(dx, dy) > 3;
    if (!moved) return;
    if (drag.kind === 'pull') {
      const along = pullAt(screen, drag.hit!);
      // In ganzen Zentimetern, genauer geht es in den Eigenschaften.
      const distance = along === undefined ? undefined : Math.round((along - drag.from!) / 10) * 10;
      return setDrag({ ...drag, moved, distance: distance ?? drag.distance ?? 0 });
    }
    const to =
      drag.kind === 'move'
        ? onPlane(camera, aspect, toView(screen), drag.hit!.point[2])
        : undefined;
    setDrag({ ...drag, moved, to: to ?? drag.to });
    if (drag.kind === 'move') return;
    if (drag.kind === 'orbit')
      show((walking ? look : orbit)(drag.camera, (walking ? dx : -dx) * TURN, dy * TURN));
    else {
      const scale = scaleAtTarget(drag.camera, size[1]);
      show(pan(drag.camera, -dx * scale, dy * scale));
    }
  };
  const onPointerUp = () => {
    if (!drag) return;
    setDrag(undefined);
    if (!drag.moved) {
      const { hit } = drag;
      // Noch einmal auf denselben Körper geklickt, wählt die Fläche unter dem Zeiger.
      const face = faceUnder(hit);
      setPlan({
        selection: hit && { layer: hit.layer, ids: [hit.id] },
        spot:
          face === undefined
            ? undefined
            : { definition: body!.definition, spot: { kind: 'face', face } },
      });
      return;
    }
    if (drag.kind === 'pull') {
      if (pulled && 'error' in pulled) return setMessage(pulled.error);
      if (!command) return;
      session.execute(command);
      // Die gezogene Fläche bleibt gewählt, damit man weiterziehen kann.
      if (pulled && body)
        keepFace(session, body.definition.id, pulled.mesh, active!, body.definition);
      return;
    }
    if (drag.kind !== 'move') return;
    setPlan({ selection: { layer: drag.hit!.layer, ids: [drag.hit!.id] } });
    if (trial && 'error' in trial) setMessage(COMMAND_ERRORS[trial.error]);
    else if (command) session.execute(command);
  };

  const closer = (amount: number) =>
    show(walking ? walk(camera, -amount * 1500, 0) : zoom(camera, Math.exp(amount)));
  const onWheel = useRef<(event: WheelEvent) => void>(undefined);
  useEffect(() => {
    onWheel.current = (event) => {
      event.preventDefault();
      const lines = event.deltaMode === 1 ? 30 : 1;
      closer(event.deltaY * lines * (event.ctrlKey ? 0.01 : 0.0015));
    };
  });
  useEffect(() => {
    // React hängt Rad-Ereignisse passiv an, dann ließe sich das Blättern nicht verhindern.
    const target = element.current!;
    const listener = (event: WheelEvent) => onWheel.current?.(event);
    target.addEventListener('wheel', listener, { passive: false });
    return () => target.removeEventListener('wheel', listener);
  }, []);

  const onKeyDown = (event: KeyboardEvent) => {
    if (event.ctrlKey || event.metaKey || event.altKey) return;
    const { key } = event;
    const arrow = ARROWS[key];
    if (arrow) {
      const [x, y] = arrow;
      if (!walking) show(orbit(camera, x * STEP, y * STEP));
      else if (event.shiftKey) show(walk(camera, 0, x * 250));
      else show(y ? walk(camera, y * 250, 0) : look(camera, -x * STEP, 0));
    } else if (key === '+') closer(-0.2);
    else if (key === '-') closer(0.2);
    else if (key === 'Escape') {
      setDrag(undefined);
      setPlan({ selection: undefined });
    } else if (key === 'Delete' || key === 'Backspace') {
      const locked = selection && document.settings.layers?.[selection.layer]?.locked;
      const removal = selection && !locked && session.editable && removeCommand(selection);
      if (removal) session.execute(removal);
    } else return;
    event.preventDefault();
  };

  const selected =
    selection && selection.ids.length === 1 ? nameOf(plan, selection.ids[0]!) : undefined;
  const warnings = [
    ...new Set(
      collisions
        .filter(({ id, other }) => selection?.ids.some((own) => own === id || own === other))
        .map(({ id, other }) => `${nameOf(shown, id)} und ${nameOf(shown, other)}`),
    ),
  ];
  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <div
        ref={element}
        role="application"
        aria-label="Modell"
        aria-describedby="model-hint"
        tabIndex={0}
        data-testid="model-canvas"
        data-camera={[...camera.position, ...camera.target].map(Math.round).join()}
        className="relative min-h-0 flex-1 touch-none overflow-hidden outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset"
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerUp}
        onPointerCancel={() => setDrag(undefined)}
        onContextMenu={(event) => event.preventDefault()}
        onKeyDown={onKeyDown}
      >
        <Canvas
          frameloop="demand"
          dpr={[1, 2]}
          shadows={{ type: PCFShadowMap }}
          // Zeiger wertet die Ansicht selbst aus, damit auch ein Zug über den Rand hinaus zählt.
          style={{ pointerEvents: 'none' }}
        >
          <Frame camera={camera} rig={rig} />
          <primitive object={scene.root} dispose={null} />
          <primitive object={rig.root} dispose={null} />
          <primitive object={mark} dispose={null} />
        </Canvas>
      </div>
      <div className="flex min-h-10 flex-wrap items-center gap-x-4 gap-y-1 border-t px-3 py-1 text-xs">
        <span id="model-hint" className="text-muted-foreground">
          {walking
            ? 'Ziehen schaut sich um, Mausrad und Pfeiltasten gehen.'
            : 'Ziehen dreht, mit Umschalttaste verschiebt es den Blick. Möbel lassen sich ziehen, Wände und Öffnungen nach dem Anklicken.'}
        </span>
        {warnings.length > 0 && (
          <span className="text-warning" data-testid="model-collision">
            Überschneidung: {warnings.join(', ')}
          </span>
        )}
        <span
          role="status"
          className={message ? 'text-destructive' : drag?.distance ? '' : 'sr-only'}
        >
          {message ??
            (drag?.distance
              ? `${drag.distance > 0 ? 'Ziehen' : 'Drücken'} um ${formatLength(Math.abs(drag.distance), document.settings.lengthDisplay)} ${document.settings.lengthDisplay}`
              : undefined) ??
            (selected && `Ausgewählt: ${selected}`)}
        </span>
      </div>
    </div>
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

/** Kamera und Hintergrund. Gezeichnet wird nur, wenn sich etwas geändert hat. */
function Frame({ camera, rig }: { camera: CameraState; rig: LightRig }) {
  const { camera: eye, size, scene, invalidate } = useThree();
  useLayoutEffect(() => {
    applyCamera(eye as PerspectiveCamera, camera, size.width / Math.max(1, size.height));
    // React Three Fiber legt die Szene an, den Himmel bestimmt das Licht.
    Reflect.set(scene, 'background', rig.background ?? null);
    invalidate();
  });
  return null;
}
