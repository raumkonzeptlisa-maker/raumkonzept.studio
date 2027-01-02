import { globSync, readFileSync } from 'node:fs';
import { expect, it } from 'vitest';
import { handbookHref, parseRoute } from '../src/app/route';
import { CHAPTERS, searchChapters } from '../src/modules/handbook/chapters';

it('nennt nur Beschriftungen, die es in der App gibt', () => {
  const folder = new URL('../src/', import.meta.url);
  const source = globSync('**/*.{ts,tsx}', { cwd: folder })
    .filter((name) => !name.includes('handbook'))
    .map((name) => readFileSync(new URL(name, folder), 'utf8'))
    .join('\n')
    .replace(/\s+/g, ' ');
  const text = CHAPTERS.flatMap(({ intro, steps = [], entries }) => [
    intro,
    ...steps,
    ...entries.flat(),
  ]).join(' ');
  const labels = [...new Set([...text.matchAll(/„([^“]+)“/g)].map(([, label]) => label!))];
  expect(labels.length).toBeGreaterThan(50);
  // Eine Beschriftung steht für sich: in Anführungszeichen oder zwischen zwei Elementen.
  const shown = (label: string) =>
    ["'", '"', '`'].some((quote) => source.includes(`${quote}${label}`)) ||
    source.includes(`> ${label}`) ||
    source.includes(`>${label}`) ||
    source.includes(`} ${label}`);
  expect(labels.filter((label) => !shown(label))).toEqual([]);
});

it('gibt jedem Kapitel eine eigene Adresse', () => {
  expect(new Set(CHAPTERS.map(({ id }) => id)).size).toBe(CHAPTERS.length);
  expect(parseRoute('#/handbuch')).toEqual({ page: 'handbook', chapter: undefined });
  for (const { id } of CHAPTERS)
    expect(parseRoute(`#/handbuch/${id}`)).toEqual({ page: 'handbook', chapter: id });
});

it('führt von jeder Seite zu einem Kapitel, das es gibt', () => {
  const ids: unknown[] = CHAPTERS.map(({ id }) => id);
  const pages = ['kunden', 'bibliothek', 'planung', 'konto', 'studio/a'];
  const workspaces = ['grundriss', 'modell', 'kalkulation', 'moodboard'];
  for (const hash of [...pages, ...workspaces.map((name) => `projekt/a/${name}`)]) {
    const target = parseRoute(handbookHref(parseRoute(`#/${hash}`)));
    expect(target.page === 'handbook' && ids.includes(target.chapter), hash).toBe(true);
  }
  expect(handbookHref(parseRoute('#/'))).toBe('#/handbuch');
});

it('findet Einträge nach allen Wörtern der Suche', () => {
  expect(searchChapters('  ')).toHaveLength(CHAPTERS.length);
  const found = searchChapters('türen öffnen');
  expect(found.map(({ id }) => id)).toEqual(['grundriss']);
  expect(found[0]?.entries.map(([term]) => term)).toEqual(['Tür, Fenster, Durchgang']);
  expect(searchChapters('qwertz')).toEqual([]);
});
