import { expect, it, vi } from 'vitest';

// Die Panels selbst prüfen die Browsertests. Hier geht es nur um das Befehlsverzeichnis.
vi.mock('../src/modules/projects/layout', () => ({ movePanel: vi.fn(), resetLayout: vi.fn() }));
const { commandForKey, COMMANDS, shortcutLabel } = await import('../src/modules/projects/commands');

const press = (key: string, options = {}) =>
  commandForKey({
    key,
    ctrlKey: false,
    metaKey: false,
    shiftKey: false,
    altKey: false,
    ...options,
  })?.id;

it('ordnet Tasten unter Windows und macOS zu', () => {
  expect(press('z', { ctrlKey: true })).toBe('undo');
  expect(press('z', { metaKey: true })).toBe('undo');
  expect(press('Z', { metaKey: true, shiftKey: true })).toBe('redo');
  expect(press('y', { ctrlKey: true })).toBe('redo');
});

it('lässt normales Tippen und fremde Kürzel in Ruhe', () => {
  expect(press('z')).toBeUndefined();
  expect(press('z', { ctrlKey: true, altKey: true })).toBeUndefined();
  expect(press('c', { metaKey: true })).toBeUndefined();
});

it('vergibt jede Kennung und jedes Kürzel nur einmal', () => {
  const ids = COMMANDS.map(({ id }) => id);
  const keys = COMMANDS.flatMap((command) => command.keys ?? []);
  expect(new Set(ids).size).toBe(ids.length);
  expect(new Set(keys).size).toBe(keys.length);
});

it('zeigt Kürzel in der Schreibweise des Systems', () => {
  const redo = COMMANDS.find(({ id }) => id === 'redo')!;
  expect(shortcutLabel(redo, true)).toBe('⇧⌘Z');
  expect(shortcutLabel(redo, false)).toBe('Strg+Umschalt+Z');
});
