import { invoke, isTauri } from '@tauri-apps/api/core';
import { listen } from '@tauri-apps/api/event';
import { getCurrentWindow } from '@tauri-apps/api/window';

/** Wahr in der Desktop-App, falsch im Browser. */
export const IS_DESKTOP = isTauri();

/**
 * Fragt vor dem Schließen des Programmfensters nach. Liefert `mayClose` falsch, bleibt es offen.
 * Der Browser kennt dafür `beforeunload`, das Programmfenster nicht.
 */
export function onWindowClose(mayClose: () => Promise<boolean>): () => void {
  if (!IS_DESKTOP) return () => undefined;
  const registered = getCurrentWindow().onCloseRequested(async (event) => {
    if (!(await mayClose())) event.preventDefault();
  });
  return () => void registered.then((unregister) => unregister());
}

/** Schließt das Programmfenster ohne weitere Rückfrage. */
export function closeWindow(): void {
  void getCurrentWindow().destroy();
}

/** Meldet die Kennung eines Befehls, der im Programmmenü gewählt wurde. Nur der Mac hat eins. */
export function onMenuCommand(run: (id: string) => void): () => void {
  if (!IS_DESKTOP) return () => undefined;
  const registered = listen<string>('menu', (event) => run(event.payload));
  return () => void registered.then((unregister) => unregister());
}

/** Graut Einträge im Programmmenü aus, die gerade nichts bewirken würden. */
export function setMenuState(state: { undo: boolean; redo: boolean }): void {
  if (IS_DESKTOP) void invoke('set_menu_state', state);
}
