import type { ContainerResult } from '@interior-studio/io';
import { invoke } from '@tauri-apps/api/core';
import { describeSaveFailure } from '@/app/texts';
import { IS_DESKTOP } from './desktop';

/** Im Browser landet die Datei im Download-Ordner, auf dem Desktop fragt das System nach dem Ort. */
export async function saveFile(name: string, bytes: Uint8Array<ArrayBuffer>): Promise<void> {
  if (IS_DESKTOP) {
    // Kopfzeilen erlauben keine Umlaute, daher die Kodierung.
    const headers = { 'file-name': encodeURIComponent(name) };
    await invoke('save_file', bytes, { headers }).catch((code: unknown) => {
      throw new Error(describeSaveFailure(String(code)));
    });
  } else {
    downloadFile(name, bytes);
  }
}

function downloadFile(name: string, bytes: Uint8Array<ArrayBuffer>): void {
  const url = URL.createObjectURL(new Blob([bytes], { type: 'application/zip' }));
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
