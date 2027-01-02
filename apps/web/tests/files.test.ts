import { globSync, readFileSync } from 'node:fs';
import { FILE_EXTENSIONS, FileError, type ProjectFile } from '@interior-studio/io';
import { expect, it } from 'vitest';
import {
  fileFailure,
  formatSize,
  groupFiles,
  hasPreview,
  savedName,
} from '../src/modules/projects/files';

const file = (name: string, version: number): ProjectFile => ({
  id: `${name}-${version}`,
  projectId: 'P',
  name,
  version,
  sha256: '',
  size: 1,
  addedAt: '2027-01-01T09:00:00.000Z',
});

const SAVE_RS = readFileSync(
  new URL('../../desktop/src-tauri/src/save.rs', import.meta.url),
  'utf8',
);

it('die Desktop-App speichert genau die Arten, die ein Projekt aufnimmt', () => {
  const list = /const FILES: &str = "([^"]+)"/.exec(SAVE_RS)?.[1]?.replace(/\\\s+/g, '');
  expect(list?.split(' ').sort()).toEqual([...FILE_EXTENSIONS].sort());
});

it('die Desktop-App kennt jede Endung, die die App ausgibt', () => {
  const folder = new URL('../src/', import.meta.url);
  const sources = globSync('**/*.{ts,tsx}', { cwd: folder })
    .map((name) => readFileSync(new URL(name, folder), 'utf8'))
    .filter((source) => source.includes('saveFile('));
  const written = new Set(
    sources.flatMap((source) => [...source.matchAll(/'\.([a-z]{3,7})'/g)].map(([, name]) => name!)),
  );
  expect(written).toContain('step');
  // Im Programm steht jede Endung in der Liste oder als eigener Fall.
  const kinds = SAVE_RS.slice(SAVE_RS.indexOf('fn file_kind'), SAVE_RS.indexOf('fn error_code'));
  const unknown = [...written].filter(
    (name) => !FILE_EXTENSIONS.includes(name) && !kinds.includes(`"${name}"`),
  );
  expect(unknown).toEqual([]);
});

it('fasst Fassungen zusammen, die neueste zuerst', () => {
  const groups = groupFiles([file('Plan 10.pdf', 1), file('Plan 2.pdf', 1), file('Plan 2.pdf', 2)]);
  expect(groups.map(({ name }) => name)).toEqual(['Plan 2.pdf', 'Plan 10.pdf']);
  expect(groups[0]?.latest.version).toBe(2);
  expect(groups[0]?.older.map(({ version }) => version)).toEqual([1]);
});

it('gibt früheren Fassungen ihre Nummer in den Namen', () => {
  expect(savedName(file('Plan.v1.pdf', 2), true)).toBe('Plan.v1.pdf');
  expect(savedName(file('Plan.v1.pdf', 1), false)).toBe('Plan.v1 (Fassung 1).pdf');
});

it('zeigt nur Bilder an, die jeder Browser kann', () => {
  expect(['a.JPG', 'a.jpeg', 'a.png', 'a.webp'].every(hasPreview)).toBe(true);
  expect(['a.heic', 'a.tif', 'a.pdf', 'a.svg', 'a'].some(hasPreview)).toBe(false);
});

it('nennt Größen und Gründe auf Deutsch', () => {
  expect(formatSize(1)).toBe('1 KB');
  expect(formatSize(1.5 * 2 ** 20)).toBe('1,5 MB');
  expect(fileFailure(new FileError('file-size'))).toContain('25 MB');
  expect(fileFailure(new DOMException('', 'QuotaExceededError'))).toContain('Speicherplatz');
});
