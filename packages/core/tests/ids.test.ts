import { expect, it } from 'vitest';
import { newId } from '../src/index';

it('erzeugt eine Million eindeutige, zeitlich sortierte Kennungen', () => {
  const seen = new Set<string>();
  let previous = '';
  let unsorted = 0;
  for (let i = 0; i < 1_000_000; i++) {
    const id = newId();
    if (id <= previous) unsorted++;
    previous = id;
    seen.add(id);
  }
  expect(seen.size).toBe(1_000_000);
  expect(unsorted).toBe(0);
  expect(previous).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-7[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/);
}, 60_000);
