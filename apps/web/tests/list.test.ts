import type { Project } from '@interior-studio/core';
import type { ProjectSummary } from '@interior-studio/io';
import { describe, expect, it } from 'vitest';
import {
  visibleProjects,
  type Sorting,
  type StatusFilter,
} from '../src/modules/dashboard/project-list';

const project = (number: string, title: string, status: Project['status'], day: number) =>
  ({
    id: number,
    number,
    title,
    status,
    updatedAt: `2027-01-0${day}T09:00:00.000Z`,
  }) satisfies ProjectSummary;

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
