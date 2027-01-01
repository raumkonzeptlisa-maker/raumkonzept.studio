import { expect, it } from 'vitest';
import { describeSaveFailure, messageOf } from '../src/app/texts';

it('erklärt Schreibfehler in verständlichen Sätzen', () => {
  expect(describeSaveFailure('denied')).toContain('darf nicht geschrieben werden');
  expect(describeSaveFailure('not-found')).toContain('nicht mehr erreichbar');
  expect(describeSaveFailure('full')).toContain('voll');
  expect(describeSaveFailure('Interrupted')).toContain('(Interrupted)');
});

it('zeigt Meldungen ohne technischen Vorsatz', () => {
  expect(messageOf(new Error('Kein Platz'))).toBe('Kein Platz');
  expect(messageOf('Text')).toBe('Text');
});
