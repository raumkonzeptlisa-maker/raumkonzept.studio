import {
  autoExposure,
  CHANNELS,
  develop,
  type TraceImage,
  type TraceScene,
} from '@interior-studio/render/trace';
import type { Texture } from 'three';
import type { TraceAnswer, TraceJob } from './trace.worker';

/** Zeilen je Auftrag. Klein genug, damit am Ende kein Kern lange auf die anderen wartet. */
const ROWS = 24;
/** Größere Bilder auf Flächen bringen im fertigen Bild nichts mehr. */
const MAX_IMAGE = 2048;

export interface PhotoJob {
  /** Zeigt das werdende Bild. */
  canvas: HTMLCanvasElement;
  /** Das fertige PNG oder nichts nach einem Abbruch. */
  done: Promise<Blob | undefined>;
  /** Hört nach dem laufenden Durchgang auf und stellt das Bild fertig. */
  finish: () => void;
  cancel: () => void;
}
interface JobOptions {
  /** So viele Lichtwege je Bildpunkt. */
  passes: number;
  /** Faktor auf die selbst gefundene Belichtung. */
  brightness: number;
  onProgress: (part: number) => void;
}

/** Verteilt die Lichtwege auf die Rechenkerne. Ab drei bleibt einer frei, damit die Bedienung flüssig ist. */
export function startPhoto(
  scene: TraceScene,
  { passes, brightness, onProgress }: JobOptions,
): PhotoJob {
  const { width, height } = scene;
  const canvas = Object.assign(document.createElement('canvas'), { width, height });
  const context = canvas.getContext('2d')!;
  const strips = Math.ceil(height / ROWS);
  const sum = new Float32Array(width * height * CHANNELS);
  const counts = new Uint32Array(strips);
  const workers = Array.from(
    { length: Math.max(2, Math.min(16, (navigator.hardwareConcurrency || 2) - 1)) },
    () => new Worker(new URL('./trace.worker.ts', import.meta.url), { type: 'module' }),
  );
  const close = () => workers.forEach((worker) => worker.terminate());

  let goal = passes;
  let next = 0;
  let finished = 0;
  let exposure = 0;
  let cancel = () => {};

  const show = (light: Float32Array, stride: number, scale: number, top: number, rows: number) => {
    const image = new ImageData(width, rows);
    develop(light, stride, scale * brightness, image.data);
    context.putImageData(image, 0, top);
  };
  const preview = (strip: number) => {
    if (exposure === 0) return;
    const top = strip * ROWS;
    const rows = Math.min(ROWS, height - top);
    const at = top * width * CHANNELS;
    const part = sum.subarray(at, at + rows * width * CHANNELS);
    show(part, CHANNELS, exposure / counts[strip]!, top, rows);
  };

  const traced = new Promise<boolean>((resolve, reject) => {
    cancel = () => resolve(false);
    const give = (worker: Worker) => {
      if (next >= goal * strips) return;
      const strip = next % strips;
      const pass = Math.floor(next / strips);
      next += 1;
      const from = strip * ROWS;
      worker.onmessage = ({ data }: MessageEvent<TraceAnswer>) => {
        const at = from * width * CHANNELS;
        for (let i = 0; i < data.length; i += 1) sum[at + i]! += data[i]!;
        counts[strip]! += 1;
        finished += 1;
        if (finished === strips) {
          exposure = autoExposure(sum, width, 1);
          for (let each = 0; each < strips; each += 1) preview(each);
        } else preview(strip);
        onProgress(Math.min(1, finished / (goal * strips)));
        if (finished === goal * strips) resolve(true);
        else give(worker);
      };
      worker.postMessage({
        type: 'rows',
        from,
        to: Math.min(height, from + ROWS),
        pass,
      } satisfies TraceJob);
    };
    for (const worker of workers) {
      worker.onerror = () => reject(new Error('Das Bild konnte nicht gerechnet werden.'));
      worker.postMessage({ type: 'scene', scene } satisfies TraceJob);
      give(worker);
    }
  });

  const complete = async (): Promise<Blob | undefined> => {
    try {
      if (!(await traced)) return undefined;
      exposure = autoExposure(sum, width, goal);
      const worker = workers[0]!;
      const light = await new Promise<TraceAnswer | undefined>((resolve, reject) => {
        cancel = () => resolve(undefined);
        worker.onerror = () => reject(new Error('Das Bild konnte nicht geglättet werden.'));
        worker.onmessage = ({ data }: MessageEvent<TraceAnswer>) => resolve(data);
        worker.postMessage(
          { type: 'denoise', sum, width, height, passes: goal } satisfies TraceJob,
          [sum.buffer],
        );
      });
      if (!light) return undefined;
      show(light, 3, exposure, 0, height);
      return await new Promise<Blob>((resolve, reject) =>
        canvas.toBlob(
          (blob) =>
            blob ? resolve(blob) : reject(new Error('Das Bild konnte nicht erzeugt werden.')),
          'image/png',
        ),
      );
    } finally {
      close();
    }
  };
  return {
    canvas,
    done: complete(),
    finish: () => {
      // Angefangene Durchgänge laufen zu Ende, sonst wären die Streifen verschieden fein.
      goal = Math.min(goal, Math.max(1, Math.ceil(next / strips)));
    },
    cancel: () => cancel(),
  };
}

/** Bildpunkte einer Textur, wenn nötig verkleinert. */
export function readPixels(texture: Texture): TraceImage | undefined {
  const image = texture.image as (CanvasImageSource & { width: number; height: number }) | null;
  if (!image?.width || !image.height) return undefined;
  const scale = Math.min(1, MAX_IMAGE / Math.max(image.width, image.height));
  const width = Math.max(1, Math.round(image.width * scale));
  const height = Math.max(1, Math.round(image.height * scale));
  const context = Object.assign(document.createElement('canvas'), { width, height }).getContext(
    '2d',
    { willReadFrequently: true },
  )!;
  context.drawImage(image, 0, 0, width, height);
  return {
    width,
    height,
    data: context.getImageData(0, 0, width, height).data,
    flip: texture.flipY,
  };
}
