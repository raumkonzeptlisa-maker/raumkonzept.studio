import { afterEach, expect, it, vi } from 'vitest';
import { clientHref, libraryHref, replaceRouteFrom } from '../src/app/route';

afterEach(() => vi.unstubAllGlobals());

function at(hash: string) {
  const replace = vi.fn();
  vi.stubGlobal('window', { location: { hash, replace } });
  return replace;
}

it('wechselt nach dem Speichern zum neuen Eintrag', () => {
  const replace = at('#/bibliothek/geraet/neu');
  replaceRouteFrom(libraryHref('geraet', 'neu'), libraryHref('geraet', 'a1'));
  expect(replace).toHaveBeenCalledExactlyOnceWith('#/bibliothek/geraet/a1');
});

it('holt niemanden zurück, der inzwischen weitergegangen ist', () => {
  const replace = at('#/');
  replaceRouteFrom(libraryHref('geraet', 'neu'), libraryHref('geraet', 'a1'));
  replaceRouteFrom(clientHref('geraet', 'neu'), clientHref('geraet', 'k1'));
  expect(replace).not.toHaveBeenCalled();
});
