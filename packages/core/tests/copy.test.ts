import { expect, it } from 'vitest';
import {
  copyDocument,
  newId,
  nextProjectNumber,
  nextRevision,
  openDocument,
  undo,
  validateDocument,
} from '../src/index';
import golden from '../../../tests/fixtures/projekt-v1.json';
import { addLevel, LATER, LEVEL, PROJECT, run, SOFA, start, uid } from './helpers';

it('kopiert ein Projekt mit neuen Kennungen und stimmigen Verweisen', () => {
  const opened = openDocument(structuredClone(golden));
  if (opened.status !== 'ok') throw new Error(opened.status);
  const original = opened.document;
  const before = structuredClone(original);
  const copy = copyDocument(original, { number: '2027-009', title: 'Kopie', at: LATER }, newId);

  expect(original).toEqual(before);
  expect(validateDocument(copy)).toEqual([]);
  expect(copy.revision).toBe(0);
  expect(copy.entities.projects[copy.projectId]).toMatchObject({
    number: '2027-009',
    title: 'Kopie',
    status: 'offer',
    createdAt: LATER,
  });
  const text = JSON.stringify(copy);
  for (const id of [PROJECT, LEVEL, SOFA, uid(10), uid(50)]) expect(text).not.toContain(id);
  expect(copy.catalogPins).toEqual(golden.catalogPins);
  expect(text).toContain('"futureField"');
});

it('zählt Projektnummern je Jahr weiter', () => {
  expect(nextProjectNumber([], 2027)).toBe('2027-001');
  expect(nextProjectNumber(['2026-044', '2027-002', '2027-009', 'X-2027-500'], 2027)).toBe(
    '2027-010',
  );
  expect(nextProjectNumber(['2027-999'], 2027)).toBe('2027-1000');
  expect(nextProjectNumber(['2027-1000', '2027-999'], 2027)).toBe('2027-1001');
});

it('Rückgängig nimmt die Nummer des Speicherstands nicht zurück', () => {
  const saved = nextRevision(run(start(), addLevel));
  expect(undo(saved).document).toMatchObject({ revision: 1, entities: { levels: {} } });
});
