import { applyPatches } from 'immer';
import { expect, it } from 'vitest';
import {
  CommandError,
  execute,
  openDocument,
  redo,
  undo,
  validateDocument,
  type Command,
  type History,
  type Step,
} from '../src/index';
import { HASH, LATER, start, uid } from './helpers';

/** Kleiner Zufallsgenerator mit festem Startwert, damit jeder Lauf gleich ist (Mulberry32). */
function generator(seed: number) {
  return () => {
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const COUNT = 10_000;

it(`${COUNT} zufällige Änderungen lassen sich vollständig zurücknehmen und wiederholen`, () => {
  const random = generator(12345);
  const int = (max: number) => Math.floor(random() * max);
  const pick = (ids: string[]) => ids[int(ids.length)] ?? uid(999_999);
  let nextId = 1000;

  const command = ({ document }: History): Command => {
    const levels = Object.keys(document.entities.levels);
    const placements = Object.keys(document.entities.placements);
    const rooms = Object.keys(document.entities.rooms);
    const position: [number, number, number] = [random() * 10_000, random() * 10_000, int(3)];
    switch (int(14)) {
      case 0:
        return {
          type: 'updateProject',
          changes: { title: `Titel ${int(1e6)}`, notes: int(2) ? 'n' : null },
        };
      case 1:
        return {
          type: 'addLevel',
          id: uid(nextId++),
          name: 'G',
          elevation: int(9000),
          height: 2500,
        };
      case 2:
        return { type: 'updateLevel', id: pick(levels), changes: { height: 2000 + int(1000) } };
      case 3:
        return { type: 'removeLevel', id: pick(levels) };
      case 4:
      case 5:
        return {
          type: 'placeProduct',
          id: uid(nextId++),
          levelId: pick(levels),
          product: { id: uid(int(50)), rev: 1 + int(2) },
          hash: HASH,
          position,
        };
      case 6:
        return {
          type: 'updatePlacement',
          id: pick(placements),
          changes: { position, rotation: int(360), levelId: pick(levels) },
        };
      case 7:
        return { type: 'removePlacement', id: pick(placements) };
      case 8:
        return {
          type: 'updateProject',
          changes: { status: (['draft', 'offer', 'archived'] as const)[int(3)] },
        };
      case 9: {
        const current = document.entities.projects[document.projectId]?.clientId;
        return {
          type: 'setClient',
          id: current !== undefined && int(2) ? current : uid(nextId++),
          client: {
            name: `Kunde ${int(1e6)}`,
            address: { street: '', zip: '', city: `Ort ${int(9)}`, country: '' },
            ...(int(2) && { email: 'kunde@test.invalid' }),
          },
        };
      }
      case 10:
        return { type: 'removeClient' };
      case 11:
        return { type: 'addRoom', id: uid(nextId++), levelId: pick(levels), name: 'Raum' };
      case 12:
        return {
          type: 'updateRoom',
          id: pick(rooms),
          changes: { levelId: pick(levels), number: int(2) ? `${int(99)}` : null },
        };
      default:
        return { type: 'removeRoom', id: pick(rooms) };
    }
  };

  const initial = start();
  const steps: Step[] = [];
  const checkpoints = new Map<number, string>([[0, JSON.stringify(initial.document)]]);
  const parsed = (text: string | undefined) => JSON.parse(text ?? '') as unknown;
  let history = initial;
  let rejected = 0;

  while (steps.length < COUNT) {
    let next: History;
    try {
      next = execute(history, command(history), LATER);
    } catch (error) {
      if (!(error instanceof CommandError)) throw error;
      rejected++;
      continue;
    }
    if (next === history || !next.undoable) continue;
    history = next;
    steps.push(next.undoable.step);

    // Alle 100 Schritte: speichern, laden, vollständig prüfen.
    if (steps.length % 100 === 0) {
      const text = JSON.stringify(history.document);
      checkpoints.set(steps.length, text);
      const opened = openDocument(JSON.parse(text));
      expect(opened.status === 'ok' && opened.document).toEqual(history.document);
    }
  }
  expect(rejected).toBeGreaterThan(0);
  expect(new Set(steps.map(({ command }) => command.type)).size).toBe(12);
  const end = history.document;

  for (let i = COUNT; i > 0; i--) {
    const text = checkpoints.get(i);
    if (text) expect(history.document).toEqual(parsed(text));
    history = undo(history);
  }
  expect(history.undoable).toBeUndefined();
  expect(history.document).toEqual(initial.document);

  for (let i = 0; i < COUNT; i++) history = redo(history);
  expect(history.document).toEqual(end);
  expect(validateDocument(history.document)).toEqual([]);

  // Gespeicherte Schritte (Journal ab Meilenstein 1.3) ergeben denselben Endstand.
  const journal = JSON.parse(JSON.stringify(steps)) as Step[];
  const replayed = journal.reduce((doc, step) => applyPatches(doc, step.patches), initial.document);
  expect(replayed).toEqual(end);
}, 60_000);
