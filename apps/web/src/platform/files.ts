import type { ContainerResult, writeContainer } from '@interior-studio/io';
import { invoke } from '@tauri-apps/api/core';
import { describeSaveFailure } from '@/app/texts';
import type { ContainerAnswer, ContainerJob } from './container.worker';
import { IS_DESKTOP } from './desktop';

/** So viel geht auf einmal an die Desktop-App. */
const CHUNK = 8 * 2 ** 20;

/**
 * Im Browser landet die Datei im Download-Ordner, auf dem Desktop fragt das System nach dem Ort.
 * Falsch, wenn dort jemand abgebrochen hat.
 */
export async function saveFile(name: string, content: Blob): Promise<boolean> {
  if (!IS_DESKTOP) {
    downloadFile(name, content);
    return true;
  }
  try {
    const id = await invoke<number | null>('save_begin', { name });
    if (id === null) return false;
    try {
      const headers = { 'save-id': String(id) };
      for (let at = 0; at < content.size; at += CHUNK) {
        const chunk = await content.slice(at, at + CHUNK).arrayBuffer();
        await invoke('save_chunk', chunk, { headers });
      }
      await invoke('save_end', { id, complete: true });
    } catch (error) {
      await invoke('save_end', { id, complete: false }).catch(() => undefined);
      throw error;
    }
    return true;
  } catch (code) {
    const reason = code instanceof Error ? code.message : String(code);
    throw new Error(describeSaveFailure(reason), { cause: code });
  }
}

function downloadFile(name: string, content: Blob): void {
  // Ohne genaue Art hängt mancher Browser eine eigene Endung an oder zeigt die Datei an.
  const url = URL.createObjectURL(new Blob([content], { type: 'application/octet-stream' }));
  const link = document.createElement('a');
  link.href = url;
  link.download = name;
  link.click();
  // Der Download hat die Adresse nach dem Klick übernommen, in manchen Browsern etwas später.
  setTimeout(() => URL.revokeObjectURL(url), 60_000);
}

const READ_TIMEOUT = 60_000;

/** Liest eine fremde Datei. Ein Worker lässt sich jederzeit abbrechen, auch in einer Schleife. */
export const readProjectFile = (file: File): Promise<ContainerResult | { status: 'timeout' }> =>
  inWorker<ContainerResult | { status: 'timeout' }>({ read: file }, (resolve) =>
    setTimeout(() => resolve({ status: 'timeout' }), READ_TIMEOUT),
  );

export const packProject = (...write: Parameters<typeof writeContainer>): Promise<Blob> =>
  inWorker<Blob>({ write });

async function inWorker<T>(
  job: ContainerJob,
  onStart?: (resolve: (result: T) => void) => void,
): Promise<T> {
  const worker = new Worker(new URL('./container.worker.ts', import.meta.url), { type: 'module' });
  try {
    return await new Promise((resolve, reject) => {
      onStart?.(resolve);
      worker.onmessage = ({ data }: MessageEvent<ContainerAnswer<T>>) =>
        'error' in data ? reject(new Error(data.error)) : resolve(data.result);
      worker.onerror = () => reject(new Error('Die Datei konnte nicht verarbeitet werden.'));
      worker.postMessage(job);
    });
  } finally {
    worker.terminate();
  }
}
