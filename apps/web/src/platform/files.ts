import type { ContainerResult } from '@interior-studio/io';
import { invoke } from '@tauri-apps/api/core';
import { describeSaveFailure } from '@/app/texts';
import { IS_DESKTOP } from './desktop';

/**
 * Im Browser landet die Datei im Download-Ordner, auf dem Desktop fragt das System nach dem Ort.
 * Falsch, wenn dort jemand abgebrochen hat.
 */
export async function saveFile(name: string, bytes: Uint8Array<ArrayBuffer>): Promise<boolean> {
  if (IS_DESKTOP) {
    // Kopfzeilen erlauben keine Umlaute, daher die Kodierung.
    const headers = { 'file-name': encodeURIComponent(name) };
    return invoke<boolean>('save_file', bytes, { headers }).catch((code: unknown) => {
      throw new Error(describeSaveFailure(String(code)));
    });
  }
  downloadFile(name, bytes);
  return true;
}

function downloadFile(name: string, bytes: Uint8Array<ArrayBuffer>): void {
  const url = URL.createObjectURL(
    new Blob([bytes], {
      type: name.endsWith('.json') ? 'application/json' : 'application/zip',
    }),
  );
  const link = document.createElement('a');
  link.href = url;
  link.download = name;
  link.click();
  // Der Download hat die Adresse nach dem Klick übernommen, in manchen Browsern etwas später.
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
}

const READ_TIMEOUT = 30_000;

/** Liest eine fremde Datei in einem eigenen Worker, der sich jederzeit abbrechen lässt. */
export async function readProjectFile(
  file: File,
): Promise<ContainerResult | { status: 'timeout' }> {
  const worker = new Worker(new URL('./read-file.worker.ts', import.meta.url), { type: 'module' });
  try {
    return await new Promise((resolve, reject) => {
      setTimeout(() => resolve({ status: 'timeout' }), READ_TIMEOUT);
      worker.onmessage = (event: MessageEvent<ContainerResult>) => resolve(event.data);
      worker.onerror = () => reject(new Error('Die Datei konnte nicht gelesen werden.'));
      worker.postMessage(file);
    });
  } finally {
    worker.terminate();
  }
}
