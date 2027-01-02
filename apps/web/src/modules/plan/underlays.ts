import {
  underlayToPlan,
  type LevelPlan,
  type Underlay,
  type UnderlayPlace,
  type Vec2,
} from '@interior-studio/core';
import type { Drawing } from '@interior-studio/io';
import type { PaintedUnderlay, UnderlayLines } from '@interior-studio/render';
import { useEffect, useMemo, useState } from 'react';
import { readProjectImage } from '@/modules/boards/use-images';
import { useOpenProject } from '@/modules/projects/project-context';
import { readDrawing } from '@/platform/exchange';

export type UnderlayContent = { drawing: Drawing } | { image: ImageBitmap };

/** Gelesene Vorlagen bleiben, bis ein anderes Projekt geöffnet wird. */
let cache = new Map<string, Promise<UnderlayContent | undefined>>();
let owner: string | undefined;

const sorted = (underlays: Underlay[]) =>
  underlays.sort((a, b) => a.createdAt.localeCompare(b.createdAt) || a.id.localeCompare(b.id));

/** Alle Vorlagen eines Geschosses mit ihrem Inhalt. `null` heißt: Die Datei fehlt oder ist beschädigt. */
export function useUnderlays(plan: LevelPlan | undefined) {
  const { store, document, session } = useOpenProject();
  const { projectId, entities } = document;
  const levelId = plan?.level.id;
  const list = useMemo(
    () => sorted(Object.values(entities.underlays).filter((item) => item.levelId === levelId)),
    [entities.underlays, levelId],
  );
  const wanted = [...new Set(list.map(({ kind, sha256 }) => `${kind}:${sha256}`))].sort().join(' ');
  const [contents, setContents] = useState<ReadonlyMap<string, UnderlayContent | null>>(new Map());
  useEffect(() => {
    let current = true;
    if (owner !== projectId) {
      owner = projectId;
      cache = new Map();
    }
    const target = cache;
    const read = async (key: string): Promise<UnderlayContent | undefined> => {
      const [kind, sha256] = key.split(':') as [Underlay['kind'], string];
      const file = await readProjectImage(store.files, projectId, sha256);
      if (!file) return undefined;
      try {
        return kind === 'dxf'
          ? { drawing: await readDrawing(file) }
          : { image: await createImageBitmap(file) };
      } catch {
        return undefined;
      }
    };
    for (const key of wanted.split(' ').filter(Boolean)) {
      const reading = target.get(key) ?? read(key);
      target.set(key, reading);
      void reading.then((content) => {
        // Beim nächsten Mal noch einmal versuchen: Die Datei kann inzwischen da sein.
        if (!content) target.delete(key);
        if (current) setContents((before) => new Map(before).set(key, content ?? null));
      });
    }
    return () => {
      current = false;
    };
  }, [wanted, store, projectId, session]);
  return useMemo(
    () =>
      list.map((underlay) => ({
        underlay,
        content: contents.get(`${underlay.kind}:${underlay.sha256}`),
      })),
    [list, contents],
  );
}
export type LoadedUnderlay = ReturnType<typeof useUnderlays>[number];

const visible = new WeakMap<Drawing, { key: string; lines: UnderlayLines }>();
/** Die Zeichnung ohne ausgeblendete Ebenen. Gleiche Auswahl, gleiches Ergebnis. */
export function visibleLines(drawing: Drawing, hiddenLayers: readonly string[]): UnderlayLines {
  const key = JSON.stringify(hiddenLayers);
  const known = visible.get(drawing);
  if (known?.key === key) return known.lines;
  const hidden = new Set(hiddenLayers);
  const shown = ({ layer }: { layer: number }) => !hidden.has(drawing.layers[layer]!.name);
  const lines = {
    lines: drawing.lines.filter(shown).map(({ points }) => points),
    texts: drawing.texts.filter(shown),
  };
  visible.set(drawing, { key, lines });
  return lines;
}

export interface Bounds {
  min: Vec2;
  max: Vec2;
}
export function boundsOfPoints(points: Iterable<Vec2>): Bounds | undefined {
  const min: Vec2 = [Infinity, Infinity];
  const max: Vec2 = [-Infinity, -Infinity];
  for (const point of points)
    for (const axis of [0, 1] as const) {
      min[axis] = Math.min(min[axis], point[axis]);
      max[axis] = Math.max(max[axis], point[axis]);
    }
  return min[0] > max[0] ? undefined : { min, max };
}
/** Umriss ohne ausgeblendete Ebenen. Darin stehen oft weit entfernte Hilfslinien. */
export function visibleBounds(drawing: Drawing, hiddenLayers: readonly string[]): Bounds {
  const { lines, texts } = visibleLines(drawing, hiddenLayers);
  return boundsOfPoints([...lines.flat(), ...texts.map(({ at }) => at)]) ?? drawing.bounds;
}

/** Umriss aller sichtbaren Vorlagen im Plan. */
export function underlayBounds(loaded: readonly LoadedUnderlay[]): Bounds | undefined {
  return boundsOfPoints(
    loaded.flatMap(({ underlay, content }) => {
      if (!content || underlay.hidden) return [];
      const { min, max }: Bounds =
        'drawing' in content
          ? visibleBounds(content.drawing, underlay.hiddenLayers)
          : { min: [0, 0], max: [content.image.width, content.image.height] };
      const corners: Vec2[] = [min, [max[0], min[1]], max, [min[0], max[1]]];
      return corners.map((corner) => underlayToPlan(underlay, corner));
    }),
  );
}

const papers = new WeakMap<ImageBitmap, CanvasImageSource>();
/** Auf dunklem Grund verdeckt weißes Papier die hellen Linien. Dann erscheint es umgekehrt. */
function onDark(image: ImageBitmap): CanvasImageSource {
  const known = papers.get(image);
  if (known) return known;
  const draw = (width: number, height: number) => {
    const canvas = window.document.createElement('canvas');
    [canvas.width, canvas.height] = [width, height];
    const brush = canvas.getContext('2d')!;
    brush.drawImage(image, 0, 0, width, height);
    return { canvas, brush };
  };
  const { data } = draw(16, 16).brush.getImageData(0, 0, 16, 16);
  const bright = data.reduce((sum, value, i) => (i % 4 === 3 ? sum : sum + value), 0) / (768 * 255);
  let result: CanvasImageSource = image;
  // Fotos sind selten so hell und blieben umgekehrt unkenntlich.
  if (bright > 0.75) {
    const { canvas, brush } = draw(image.width, image.height);
    brush.globalCompositeOperation = 'difference';
    brush.fillStyle = '#fff';
    brush.fillRect(0, 0, canvas.width, canvas.height);
    result = canvas;
  }
  papers.set(image, result);
  return result;
}

export const painted = (loaded: readonly LoadedUnderlay[], dark: boolean): PaintedUnderlay[] =>
  loaded.flatMap(({ underlay, content }) => {
    if (underlay.hidden || !content) return [];
    return {
      place: underlay,
      opacity: underlay.opacity,
      content:
        'image' in content
          ? {
              image: dark ? onDark(content.image) : content.image,
              width: content.image.width,
              height: content.image.height,
            }
          : visibleLines(content.drawing, underlay.hiddenLayers),
    };
  });

/** Strecken einer Vorlage im Plan, hintereinander als x1, y1, x2, y2. */
export function segmentsOf(place: UnderlayPlace, { lines }: UnderlayLines): Float64Array {
  const count = lines.reduce((sum, points) => sum + points.length - 1, 0);
  const result = new Float64Array(count * 4);
  let at = 0;
  for (const points of lines) {
    let before: Vec2 | undefined;
    for (const point of points) {
      const next = underlayToPlan(place, point);
      if (before) {
        result.set([...before, ...next], at);
        at += 4;
      }
      before = next;
    }
  }
  return result;
}

/** Mehr braucht der Fang nicht, und sonst stockte der Zeiger über dichten Schraffuren. */
const MAX_NEAR = 40;

/** Die Strecken, die höchstens `reach` vom Punkt entfernt sind, die nächsten zuerst. */
export function segmentsNear(
  segments: Float64Array,
  [x, y]: Vec2,
  reach: number,
): (readonly [Vec2, Vec2])[] {
  const found: { away: number; line: readonly [Vec2, Vec2] }[] = [];
  for (let i = 0; i < segments.length; i += 4) {
    const [x1, y1, x2, y2] = [segments[i]!, segments[i + 1]!, segments[i + 2]!, segments[i + 3]!];
    if (Math.min(x1, x2) > x + reach || Math.max(x1, x2) < x - reach) continue;
    if (Math.min(y1, y2) > y + reach || Math.max(y1, y2) < y - reach) continue;
    const [dx, dy] = [x2 - x1, y2 - y1];
    const size = dx * dx + dy * dy;
    const part = size === 0 ? 0 : Math.min(1, Math.max(0, ((x - x1) * dx + (y - y1) * dy) / size));
    const away = Math.hypot(x1 + part * dx - x, y1 + part * dy - y);
    if (away <= reach)
      found.push({
        away,
        line: [
          [x1, y1],
          [x2, y2],
        ],
      });
  }
  return found
    .sort((a, b) => a.away - b.away)
    .slice(0, MAX_NEAR)
    .map(({ line }) => line);
}

/** Strecken aller sichtbaren Zeichnungen, für den Fang. Bilder haben keine. */
export function useSegments(loaded: readonly LoadedUnderlay[]): ReadonlyMap<string, Float64Array> {
  return useMemo(
    () =>
      new Map(
        loaded.flatMap(({ underlay, content }) =>
          content && 'drawing' in content && !underlay.hidden
            ? [
                [
                  underlay.id,
                  segmentsOf(underlay, visibleLines(content.drawing, underlay.hiddenLayers)),
                ] as const,
              ]
            : [],
        ),
      ),
    [loaded],
  );
}

/** Einheiten, in denen gezeichnet wird, mit ihrer Länge in Millimetern. */
export const DRAWING_UNITS: readonly (readonly [number, string])[] = [
  [1, 'Millimeter'],
  [10, 'Zentimeter'],
  [1000, 'Meter'],
  [25.4, 'Zoll'],
  [304.8, 'Fuß'],
];

/** Nennt die Datei keine Einheit, gilt die, mit der ein Gebäude eine übliche Größe hat. */
export function unitOf(
  { unit }: Pick<Drawing, 'unit'>,
  { min, max }: Bounds,
): { scale: number; known: boolean } {
  if (unit !== undefined) return { scale: unit, known: true };
  const size = Math.max(max[0] - min[0], max[1] - min[1]);
  const likely = [1, 10, 1000].find((scale) => size * scale >= 2500 && size * scale <= 250_000);
  return { scale: likely ?? 1, known: false };
}
