import {
  newId,
  type Board,
  type BoardItem,
  type Command,
  type ProjectDocument,
} from '@interior-studio/core';
import type { ProjectSession } from '@interior-studio/io';
import { useSyncExternalStore } from 'react';
import { attempt } from '@/app/texts';
import { useOpenProject } from '@/modules/projects/project-context';

/** Höhe eines Moodboards als Anteil der Breite. */
export const BOARD_HEIGHT = 9 / 16;

let chosen: string | undefined;
const listeners = new Set<() => void>();
const subscribe = (listener: () => void) => {
  listeners.add(listener);
  return () => void listeners.delete(listener);
};
export function chooseBoard(id: string | undefined): void {
  chosen = id;
  for (const listener of listeners) listener();
}

export const boardsOf = (document: ProjectDocument): Board[] =>
  Object.values(document.entities.boards).sort((a, b) =>
    a.title.localeCompare(b.title, 'de', { numeric: true }),
  );

/** Das gewählte Moodboard, sonst das erste. Alle Panels meinen dasselbe. */
export function useActiveBoard(): Board | undefined {
  const { document } = useOpenProject();
  const id = useSyncExternalStore(subscribe, () => chosen);
  return document.entities.boards[id ?? ''] ?? boardsOf(document)[0];
}

type Extra = Pick<Extract<Command, { type: 'updateBoard' }>, 'product'>['product'];

/** Legt etwas auf ein Moodboard, jedes Mal etwas versetzt, damit nichts genau übereinanderliegt. */
export function addToBoard(
  session: ProjectSession,
  boardId: string,
  item: Partial<BoardItem> & Pick<BoardItem, 'kind'>,
  product?: Extra,
): string | undefined {
  const board = session.getState().history.document.entities.boards[boardId];
  if (!board) return 'Dieses Moodboard gibt es nicht mehr.';
  if (board.items.length >= 300) return 'Ein Moodboard fasst höchstens 300 Dinge.';
  const shift = (board.items.length % 8) * 0.03;
  const next = {
    id: newId(),
    x: 0.06 + shift,
    y: 0.05 + shift,
    width: 0.25,
    height: 0.18,
    ...item,
  };
  return attempt(() =>
    session.execute({
      type: 'updateBoard',
      id: boardId,
      changes: { items: [...board.items, next] },
      ...(product && { product }),
    }),
  );
}
