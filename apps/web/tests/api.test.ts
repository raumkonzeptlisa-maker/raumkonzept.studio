import { ERROR_CODES, sessionSchema } from '@interior-studio/contracts';
import { expect, it } from 'vitest';
import { ApiError, readResponse } from '../src/app/api';
import { parseRoute } from '../src/app/route';

const codeOf = (action: () => unknown) => {
  try {
    action();
    return undefined;
  } catch (error) {
    return error instanceof ApiError ? error.code : error;
  }
};

it('liest Antworten und Ablehnungen des Servers', () => {
  const ok = { status: 200, text: '{"signedIn":true}' };
  expect(readResponse(ok, sessionSchema)).toEqual({ signedIn: true });
  expect(readResponse({ status: 204, text: '' })).toBeUndefined();
  for (const error of ERROR_CODES) {
    const response = { status: 400, text: JSON.stringify({ error }) };
    expect(codeOf(() => readResponse(response, sessionSchema))).toBe(error);
    expect(new ApiError(error).message).toMatch(/\.$/);
  }
});

it('hält eine fremde Antwort nicht für den eigenen Server', () => {
  for (const response of [
    { status: 200, text: '<!doctype html>' },
    { status: 200, text: '{"signedIn":"ja"}' },
    { status: 404, text: 'Not Found' },
    { status: 500, text: '' },
  ]) {
    expect(codeOf(() => readResponse(response, sessionSchema))).toBe('offline');
  }
});

it('erkennt alle Adressen der App', () => {
  expect(parseRoute('')).toEqual({ page: 'dashboard' });
  expect(parseRoute('#/projekt/a-1')).toEqual({ page: 'project', id: 'a-1' });
  expect(parseRoute('#/anmelden')).toEqual({ page: 'sign-in' });
  expect(parseRoute('#/konto')).toEqual({ page: 'account' });
  expect(parseRoute('#/studio/b-2')).toEqual({ page: 'org', id: 'b-2' });
  expect(parseRoute('#/einladung/x_Y-9')).toEqual({ page: 'invitation', token: 'x_Y-9' });
  expect(parseRoute('#/passwort')).toEqual({ page: 'request-reset' });
  expect(parseRoute('#/passwort/abc')).toEqual({ page: 'reset', token: 'abc' });
  expect(parseRoute('#/unbekannt/1')).toEqual({ page: 'dashboard' });
});
