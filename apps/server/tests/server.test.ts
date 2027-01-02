import { spawn } from 'node:child_process';
import path from 'node:path';
import { newId } from '@interior-studio/core';
import { afterAll, beforeAll, describe, expect, inject, it, vi } from 'vitest';
import { readConfig } from '../src/config';
import { newEmail, startServer } from './harness';

let server: Awaited<ReturnType<typeof startServer>>;
beforeAll(async () => {
  server = await startServer();
});
afterAll(() => server.stop());

/** Ohne Anmeldung erreichbar. Wer hier etwas ergänzt, öffnet es für alle. */
const PUBLIC = [
  'GET /api/health',
  'GET /api/session',
  'POST /api/auth/request-password-reset',
  'POST /api/auth/reset-password',
  'POST /api/auth/second-factor/verify',
  'POST /api/auth/second-factor/verify-backup',
  'POST /api/auth/sign-in',
  'POST /api/invitations/accept',
  'POST /api/invitations/preview',
  'POST /api/shared/answer',
  'POST /api/shared/file',
  'POST /api/shared/open',
];

describe('Alle Adressen des Servers', () => {
  const all = () => server.routes.filter(({ method }) => !['HEAD', 'OPTIONS'].includes(method));

  it('verlangen eine Anmeldung, außer den ausdrücklich öffentlichen', async () => {
    const open = [];
    for (const { method, url } of all()) {
      const response = await server
        .newClient()
        .send(method as 'GET', url.replace('/api/', '').replaceAll(/:\w+/g, newId()));
      if (response.status === 401 && response.text === '{"error":"not-signed-in"}') continue;
      open.push(`${method} ${url}`);
    }
    expect(all().length).toBeGreaterThan(PUBLIC.length);
    expect(open.sort()).toEqual(PUBLIC);
  });

  it('lehnen auch öffentlich jede Eingabe in falscher Form ab', async () => {
    for (const entry of PUBLIC.filter((route) => route.startsWith('POST'))) {
      const url = entry.replace('POST /api/', '');
      const response = await server.newClient().send('POST', url, { unbekannt: true });
      expect([url, response.status, response.text]).toEqual([
        url,
        400,
        '{"error":"invalid-input"}',
      ]);
    }
  });
});

it('ist bereit und kennt keine anderen Adressen', async () => {
  const client = server.newClient();
  expect((await client.send('GET', 'health')).body).toEqual({ ok: true });
  expect((await client.send('GET', 'gibt-es-nicht')).body).toEqual({ error: 'not-found' });
});

it('schreibt bei einem Datenbankfehler keine Adressen und Schlüssel ins Protokoll', async () => {
  const log = vi.spyOn(console, 'error').mockImplementation(() => undefined);
  const email = newEmail();
  const { app } = server;
  const { Database } = await import('../src/db/database');
  const { sql } = await import('drizzle-orm');
  vi.spyOn(app.get(Database), 'ping').mockImplementationOnce(() =>
    app
      .get(Database)
      .within({}, (tx) => tx.execute(sql`SELECT * FROM gibt_es_nicht WHERE email = ${email}`))
      .then(() => undefined),
  );
  const response = await server.newClient().send('GET', 'health');
  expect([response.status, response.text]).toEqual([500, '{"error":"internal"}']);
  const logged = JSON.stringify(log.mock.calls);
  expect(logged).toContain('gibt_es_nicht');
  expect(logged).not.toContain(email);
  log.mockRestore();
});

describe('Einstellungen', () => {
  it('nennt fehlende und ungültige Werte, aber nie ihren Inhalt', () => {
    const secret = 'zu-kurzes-geheimnis';
    const read = () => readConfig({ ...server.env, AUTH_SECRET: secret });
    expect(read).toThrow('AUTH_SECRET');
    expect(read).not.toThrow(secret);
  });

  it('verlangt außerhalb des eigenen Rechners https', () => {
    const read = (PUBLIC_URL: string) => () => readConfig({ ...server.env, PUBLIC_URL });
    expect(read('http://studio.example')).toThrow('braucht https');
    expect(read('https://studio.example')().PUBLIC_URL).toBe('https://studio.example');
  });
});

describe('Befehle auf dem Server', () => {
  const run = (...args: string[]) =>
    new Promise<{ code: number | null; output: string }>((resolve, reject) => {
      const child = spawn(process.execPath, ['--import', 'tsx', 'src/cli.ts', ...args], {
        cwd: path.join(import.meta.dirname, '..'),
        env: { ...process.env, ...server.env, DATABASE_OWNER_URL: inject('urls').istudio_owner },
      });
      let output = '';
      child.stdout.on('data', (chunk) => (output += chunk));
      child.stderr.on('data', (chunk) => (output += chunk));
      child.on('error', reject).on('close', (code) => resolve({ code, output }));
    });

  it('legt das erste Studio an', async () => {
    const email = newEmail();
    const { code, output } = await run('studio-anlegen', 'Erstes Studio', email);
    expect(code).toBe(0);
    const token = /einladung\/(\S+)/.exec(output)?.[1];
    const preview = await server.newClient().send('POST', 'invitations/preview', { token });
    expect(preview.body).toEqual({
      orgName: 'Erstes Studio',
      email,
      role: 'owner',
      hasAccount: false,
    });
  }, 60_000);

  it('rettet eine Person ohne zweiten Faktor und beendet ihre Sitzungen', async () => {
    const { owner } = await server.createStudio();
    expect((await run('zweiten-faktor-entfernen', owner.email)).code).toBe(0);
    expect((await owner.send('GET', 'me')).status).toBe(401);
    expect((await server.signIn(server.newClient(), owner.email)).body).toEqual({
      secondFactor: false,
    });
  }, 60_000);

  it('migriert auch eine aktuelle Datenbank ohne Schaden und erklärt falsche Aufrufe', async () => {
    const [again, wrong] = await Promise.all([run('migrieren'), run('unbekannt')]);
    expect(again).toMatchObject({ code: 0 });
    expect(wrong.code).toBe(1);
    expect(wrong.output).toContain('studio-anlegen');
  }, 60_000);
});
