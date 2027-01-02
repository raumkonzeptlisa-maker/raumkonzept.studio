import type { Project } from '@interior-studio/core';
import { describe, expect, it } from 'vitest';
import {
  visibleProjects,
  type Sorting,
  type StatusFilter,
} from '../src/modules/dashboard/project-list';
import { projectRows, type ProjectRow, type RowState } from '../src/modules/dashboard/rows';

const project = (
  number: string,
  title: string,
  status: Project['status'],
  day: number,
): ProjectRow => ({
  id: number,
  number,
  title,
  status,
  updatedAt: `2027-01-0${day}T09:00:00.000Z`,
  state: 'device',
  place: 'Auf diesem Gerät',
  home: undefined,
  remoteRevision: undefined,
});

const PROJECTS = [
  {
    ...project('2027-002', 'Küche Öztürk', 'offer', 2),
    client: { name: 'Kim', company: 'Nord AG' },
  },
  project('2027-010', 'Büro', 'draft', 3),
  project('2026-100', 'altes Bad', 'archived', 1),
];

const numbers = (
  search = '',
  status: StatusFilter = 'active',
  sorting: Sorting = { key: 'updatedAt', descending: true },
) => visibleProjects(PROJECTS, { search, status, sorting }).map(({ number }) => number);

describe('Projektliste', () => {
  it('zeigt zuletzt geänderte zuerst und blendet archivierte aus', () => {
    expect(numbers()).toEqual(['2027-010', '2027-002']);
    expect(numbers('', 'all')).toHaveLength(3);
    expect(numbers('', 'archived')).toEqual(['2026-100']);
  });

  it('sucht ohne Groß- und Kleinschreibung, alle Wörter müssen vorkommen', () => {
    expect(numbers('ÖZTÜRK küche')).toEqual(['2027-002']);
    expect(numbers('angebot')).toEqual(['2027-002']);
    expect(numbers('küche büro')).toEqual([]);
    expect(numbers('bad')).toEqual([]);
    expect(numbers('kim nord')).toEqual(['2027-002']);
  });

  it('sortiert nach Zahl, deutschem Alphabet und Projektablauf', () => {
    const by = (key: Sorting['key'], descending = false) => numbers('', 'all', { key, descending });
    expect(by('number')).toEqual(['2026-100', '2027-002', '2027-010']);
    expect(by('title')).toEqual(['2026-100', '2027-010', '2027-002']);
    expect(by('status')).toEqual(['2027-010', '2027-002', '2026-100']);
    expect(by('client', true)[0]).toBe('2027-002');
    expect(by('status', true)).toEqual(['2026-100', '2027-002', '2027-010']);
  });

  it('bleibt mit 500 Projekten unter 100 ms', () => {
    const many = Array.from({ length: 500 }, (_, i) => ({ ...PROJECTS[i % 3]!, id: String(i) }));
    const begin = performance.now();
    visibleProjects(many, {
      search: 'k',
      status: 'all',
      sorting: { key: 'title', descending: false },
    });
    expect(performance.now() - begin).toBeLessThan(100);
  });
});

describe('Projekte auf dem Gerät und im Studio', () => {
  const ORG = 'org';
  const studio = {
    orgId: ORG,
    label: 'Studio Nord',
    role: 'designer',
    canSeePurchasing: false,
    userId: 'u',
  } as const;
  const summary = (id: string, revision: number, changed = false) => ({
    ...project(id, id, 'draft', 1),
    studio: { orgId: ORG, revision, changed, canEdit: true },
  });
  const there = (id: string, revision: number) => ({
    id,
    revision,
    number: id,
    title: id,
    status: 'draft' as const,
    updatedAt: '2027-01-01T09:00:00.000Z',
  });

  it.each<[RowState, number, boolean, number | undefined]>([
    ['synced', 2, false, 2],
    ['changed', 2, true, 2],
    ['newer', 2, false, 3],
    ['conflict', 2, true, 3],
    ['conflict', 2, false, 1],
    ['gone', 2, false, undefined],
    ['changed', 0, true, undefined],
  ])('%s: hier Stand %i, geändert: %s, dort %s', (state, revision, changed, remote) => {
    const list = remote === undefined ? [] : [there('1', remote)];
    const rows = projectRows([summary('1', revision, changed)], [studio], new Map([[ORG, list]]));
    expect(rows).toMatchObject([{ state, place: 'Studio Nord', remoteRevision: remote }]);
  });

  it('zeigt jedes Projekt einmal und auch, was nur im Studio liegt', () => {
    const local = [project('1', 'Gerät', 'draft', 1), summary('2', 1)];
    const rows = projectRows(local, [studio], new Map([[ORG, [there('2', 1), there('3', 4)]]]));
    expect(rows.map(({ id, state }) => [id, state])).toEqual([
      ['1', 'device'],
      ['2', 'synced'],
      ['3', 'remote'],
    ]);
  });

  it('kommt ohne Verbindung und ohne Anmeldung aus', () => {
    const local = [summary('1', 1), summary('2', 1, true)];
    for (const studios of [[studio], []]) {
      const rows = projectRows(local, studios, new Map());
      expect(rows.map(({ state }) => state)).toEqual(['unknown', 'changed']);
    }
    expect(projectRows(local, [], new Map())[0]?.place).toBe('Studio');
  });
});
