import type { Me } from '@interior-studio/contracts';
import pg from 'pg';
import { afterAll, beforeAll, describe, expect, inject, it } from 'vitest';
import { newEmail, ORIGIN, PASSWORD, startServer } from './harness';
import { totp } from './totp';

let server: Awaited<ReturnType<typeof startServer>>;
const authDb = new pg.Pool({ connectionString: inject('urls').istudio_auth, max: 1 });
beforeAll(async () => {
  server = await startServer();
});
afterAll(async () => {
  await server.stop();
  await authDb.end();
});

const OTHER_PASSWORD = `${PASSWORD}-neu`;

describe('Anmelden und abmelden', () => {
  it('meldet an und ab, und die alte Sitzung gilt danach nicht mehr', async () => {
    const studio = await server.createStudio();
    const person = await studio.add('designer');
    const me: Me = (await person.send('GET', 'me')).body;
    expect(me.user).toMatchObject({ email: person.email, secondFactor: false });
    const stolen = server.newClient();
    for (const [name, value] of person.cookies) stolen.cookies.set(name, value);
    expect((await stolen.send('GET', 'me')).status).toBe(200);

    expect((await person.send('POST', 'auth/sign-out')).status).toBe(204);
    expect((await person.send('GET', 'me')).status).toBe(401);
    expect((await stolen.send('GET', 'me')).status).toBe(401);
  });

  it('schützt das Cookie und gibt den Sitzungsschlüssel nie im Inhalt aus', async () => {
    const studio = await server.createStudio();
    const { email } = await studio.add('designer');
    const response = await server.signIn(server.newClient(), email);
    expect(response.body).toEqual({ secondFactor: false });
    const cookie = [response.headers['set-cookie']].flat().join('\n');
    expect(cookie).toMatch(/HttpOnly/i);
    expect(cookie).toMatch(/SameSite=Strict/i);
    expect(response.headers['cache-control']).toBe('no-store');
    expect(response.headers['content-security-policy']).toContain("default-src 'none'");
  });

  it('antwortet bei falschem Passwort und unbekannter Adresse gleich', async () => {
    const studio = await server.createStudio();
    const { email } = await studio.add('designer');
    const wrong = await server.signIn(server.newClient(), email, 'falsch-falsch-falsch');
    const unknown = await server.signIn(server.newClient(), newEmail());
    expect(wrong.status).toBe(401);
    expect(wrong.body).toEqual({ error: 'invalid-credentials' });
    expect([unknown.status, unknown.text]).toEqual([wrong.status, wrong.text]);
  });

  it('bremst wiederholte Versuche und lässt andere Rechner weiter anmelden', async () => {
    const studio = await server.createStudio();
    const { email } = await studio.add('designer');
    const attacker = server.newClient();
    const results = [];
    for (let attempt = 0; attempt < 21; attempt++) {
      // Eine selbst angegebene Adresse darf die Bremse nicht umgehen.
      const headers = {
        'x-forwarded-for': `1.2.3.${attempt}`,
        'x-istudio-client-ip': `1.2.3.${attempt}`,
      };
      const body = { email, password: 'falsch-falsch-falsch' };
      results.push((await attacker.send('POST', 'auth/sign-in', body, headers)).status);
    }
    expect(results).toEqual([...Array<number>(20).fill(401), 429]);
    expect((await server.signIn(server.newClient(), email)).status).toBe(200);
  });

  it('unterscheidet Personen hinter dem eigenen Webserver', async () => {
    const studio = await server.createStudio();
    const { email } = await studio.add('designer');
    const proxy = server.newClient('127.0.0.1');
    const attempt = async (from: string, password: string) =>
      (await proxy.send('POST', 'auth/sign-in', { email, password }, { 'x-forwarded-for': from }))
        .status;
    const results = [];
    // Der Webserver hängt die wirkliche Adresse hinten an. Was davor steht, ist frei erfunden.
    for (let i = 0; i < 21; i++)
      results.push(await attempt(`9.9.9.${i}, 203.0.113.7`, 'falsch-falsch-falsch'));
    expect(results).toEqual([...Array<number>(20).fill(401), 429]);
    expect(await attempt('203.0.113.8', 'falsch-falsch-falsch')).toBe(401);
  });

  it('lehnt Anfragen fremder Seiten ab', async () => {
    const studio = await server.createStudio();
    for (const origin of ['https://fremd.example', '', 'null']) {
      const response = await studio.owner.send('POST', 'auth/sign-out', {}, { origin });
      expect(response.status).toBe(403);
    }
    expect((await studio.owner.send('GET', 'me')).status).toBe(200);
  });

  it('öffnet keine weiteren Adressen der Anmeldebibliothek', async () => {
    const client = server.newClient();
    const body = { email: newEmail(), password: PASSWORD, name: 'X' };
    for (const path of ['sign-up/email', 'sign-in/email', 'update-user', 'delete-user']) {
      expect((await client.send('POST', `auth/${path}`, body)).status).toBe(404);
    }
    expect((await client.send('GET', 'auth/get-session')).status).toBe(404);
  });
});

describe('Zweiter Faktor', () => {
  it('verlangt nach dem Passwort den Code', async () => {
    const { owner } = await server.createStudio();
    const client = server.newClient();
    expect((await server.signIn(client, owner.email)).body).toEqual({ secondFactor: true });
    expect((await client.send('GET', 'me')).status).toBe(401);
    const wrong = await client.send('POST', 'auth/second-factor/verify', { code: '000000' });
    expect(wrong.body).toEqual({ error: 'invalid-code' });
    expect((await client.send('GET', 'me')).status).toBe(401);
    const code = totp(owner.setup?.totpUri ?? '');
    expect((await client.send('POST', 'auth/second-factor/verify', { code })).status).toBe(204);
    expect((await client.send('GET', 'me')).status).toBe(200);
  });

  it('nimmt jeden Ersatzcode genau einmal', async () => {
    const { owner } = await server.createStudio();
    const code = owner.setup?.backupCodes[0] ?? '';
    const use = async () => {
      const client = server.newClient();
      await server.signIn(client, owner.email);
      return (await client.send('POST', 'auth/second-factor/verify-backup', { code })).status;
    };
    expect([await use(), await use()]).toEqual([204, 401]);
  });

  it('ersetzt beim Erneuern alle alten Ersatzcodes', async () => {
    const { owner } = await server.createStudio();
    const renewed = await owner.send('POST', 'auth/second-factor/backup-codes', {
      password: PASSWORD,
    });
    const codes = (renewed.body as { backupCodes: string[] }).backupCodes;
    const use = async (code = '') => {
      const client = server.newClient();
      await server.signIn(client, owner.email);
      return (await client.send('POST', 'auth/second-factor/verify-backup', { code })).status;
    };
    expect([await use(owner.setup?.backupCodes[0]), await use(codes[0])]).toEqual([401, 204]);
  });

  it('bricht nach mehreren falschen Codes die Anmeldung ab', async () => {
    const { owner } = await server.createStudio();
    const client = server.newClient();
    await server.signIn(client, owner.email);
    const errors = [];
    for (let attempt = 0; attempt < 6; attempt++) {
      const response = await client.send('POST', 'auth/second-factor/verify', { code: '000000' });
      errors.push((response.body as { error: string }).error);
    }
    expect(errors).toEqual([...Array<string>(5).fill('invalid-code'), 'sign-in-expired']);
    const code = totp(owner.setup?.totpUri ?? '');
    expect((await client.send('POST', 'auth/second-factor/verify', { code })).status).toBe(401);
  });

  it('lässt sich nur mit Passwort einrichten und abschalten', async () => {
    const { owner } = await server.createStudio();
    for (const action of ['enable', 'disable', 'backup-codes']) {
      const body = { password: 'falsch-falsch-falsch' };
      const response = await owner.send('POST', `auth/second-factor/${action}`, body);
      expect(response.body).toEqual({ error: 'invalid-credentials' });
    }
  });

  it('gilt erst, wenn ein Code ihn bestätigt hat', async () => {
    const studio = await server.createStudio();
    const person = await studio.add('designer');
    await person.send('POST', 'auth/second-factor/enable', { password: PASSWORD });
    const response = await server.signIn(server.newClient(), person.email);
    expect(response.body).toEqual({ secondFactor: false });
  });
});

describe('Passwort', () => {
  it('lässt sich per E-Mail zurücksetzen, einmal, und beendet alle Sitzungen', async () => {
    const studio = await server.createStudio();
    const person = await studio.add('designer');
    const guest = server.newClient();
    await guest.send('POST', 'auth/request-password-reset', { email: person.email });
    const token = await expect
      .poll(() => server.mails(person.email).some((mail) => mail.includes('/#/passwort/')))
      .toBe(true)
      .then(() => server.mailedToken(person.email));
    const reset = () =>
      guest.send('POST', 'auth/reset-password', { token, newPassword: OTHER_PASSWORD });
    expect((await reset()).status).toBe(204);
    expect((await reset()).body).toEqual({ error: 'reset-invalid' });
    expect((await person.send('GET', 'me')).status).toBe(401);
    expect((await server.signIn(server.newClient(), person.email)).status).toBe(401);
    expect((await server.signIn(server.newClient(), person.email, OTHER_PASSWORD)).status).toBe(
      200,
    );
  });

  it('umgeht beim Zurücksetzen nicht den zweiten Faktor', async () => {
    const { owner } = await server.createStudio();
    const guest = server.newClient();
    await guest.send('POST', 'auth/request-password-reset', { email: owner.email });
    const token = await server.mailedToken(owner.email);
    await guest.send('POST', 'auth/reset-password', { token, newPassword: OTHER_PASSWORD });
    expect((await server.signIn(guest, owner.email, OTHER_PASSWORD)).body).toEqual({
      secondFactor: true,
    });
  });

  it('verrät beim Zurücksetzen nicht, ob es das Konto gibt', async () => {
    const { owner } = await server.createStudio();
    const ask = (email: string) =>
      server.newClient().send('POST', 'auth/request-password-reset', { email });
    const [known, unknown] = [await ask(owner.email), await ask(newEmail())];
    expect([unknown.status, unknown.text]).toEqual([known.status, known.text]);
  });

  it('beendet beim Ändern alle anderen Sitzungen', async () => {
    const studio = await server.createStudio();
    const person = await studio.add('designer');
    const second = server.newClient();
    await server.signIn(second, person.email);
    const body = { currentPassword: PASSWORD, newPassword: OTHER_PASSWORD };
    expect((await person.send('POST', 'auth/change-password', body)).status).toBe(204);
    expect((await person.send('GET', 'me')).status).toBe(200);
    expect((await second.send('GET', 'me')).status).toBe(401);
  });

  it('braucht 12 Zeichen und beim Ändern das alte Passwort', async () => {
    const studio = await server.createStudio();
    const person = await studio.add('designer');
    const change = (currentPassword: string, newPassword: string) =>
      person.send('POST', 'auth/change-password', { currentPassword, newPassword });
    expect((await change(PASSWORD, 'zu-kurz-123')).status).toBe(400);
    expect((await change('falsch-falsch-falsch', OTHER_PASSWORD)).body).toEqual({
      error: 'invalid-credentials',
    });
  });

  it('steht in der Datenbank nur als Fingerabdruck, der zweite Faktor nur verschlüsselt', async () => {
    const { owner } = await server.createStudio();
    const { rows } = await authDb.query<{ password: string; secret: string; codes: string }>(
      `SELECT a.password, t.secret, t.backup_codes AS codes FROM auth.account a
       JOIN auth.two_factor t ON t.user_id = a.user_id WHERE a.user_id = $1`,
      [owner.id],
    );
    const stored = JSON.stringify(rows);
    expect(rows).toHaveLength(1);
    expect(stored).not.toContain(PASSWORD);
    expect(stored).not.toContain(new URL(owner.setup?.totpUri ?? '').searchParams.get('secret'));
    expect(stored).not.toContain(owner.setup?.backupCodes[0]);
  });
});

it('beendet auf Wunsch alle anderen Sitzungen', async () => {
  const studio = await server.createStudio();
  const person = await studio.add('designer');
  const second = server.newClient();
  await server.signIn(second, person.email);
  expect((await person.send('POST', 'auth/sign-out-others')).status).toBe(204);
  expect((await second.send('GET', 'me')).status).toBe(401);
  expect((await person.send('GET', 'me')).status).toBe(200);
});

it('schickt Links nur auf die eigene Adresse', async () => {
  const { owner } = await server.createStudio();
  await server.newClient().send('POST', 'auth/request-password-reset', { email: owner.email });
  await server.mailedToken(owner.email);
  expect(server.mails(owner.email).at(-1)).toContain(`${ORIGIN}/#/passwort/`);
});
