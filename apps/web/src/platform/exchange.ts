import { ExchangeError, type Drawing, type IfcBuilding, type RawMesh } from '@interior-studio/io';
import type { ExchangeAnswer, ExchangeJob } from './exchange.worker';

const TIMEOUT = 60_000;
/** Gebäude und Maschinen sind viel größer, und ihre Leser laden erst einmal selbst. */
const LONG_TIMEOUT = 300_000;

/** Liest eine Datei aus einem anderen Programm. Ein Worker lässt sich auch in einer Schleife abbrechen. */
async function read<T>(job: ExchangeJob, timeout = TIMEOUT): Promise<T> {
  const worker = new Worker(new URL('./exchange.worker.ts', import.meta.url), { type: 'module' });
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    return await new Promise((resolve, reject) => {
      timer = setTimeout(() => reject(new ExchangeError('timeout')), timeout);
      worker.onmessage = ({ data }: MessageEvent<ExchangeAnswer<T>>) =>
        'code' in data ? reject(new ExchangeError(data.code)) : resolve(data.result);
      worker.onerror = () => reject(new ExchangeError('damaged'));
      worker.postMessage(job);
    });
  } finally {
    clearTimeout(timer);
    worker.terminate();
  }
}

export const readDrawing = (file: Blob): Promise<Drawing> => read({ kind: 'dxf', file });
export const readBuilding = (file: Blob): Promise<IfcBuilding> =>
  read({ kind: 'ifc', file }, LONG_TIMEOUT);
export const readSolids = (file: Blob): Promise<RawMesh[]> =>
  read({ kind: 'step', file }, LONG_TIMEOUT);
