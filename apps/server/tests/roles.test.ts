import { ROLES, type Me, type Members, type Role } from '@interior-studio/contracts';
import { newId } from '@interior-studio/core';
import pg from 'pg';
import { afterAll, beforeAll, describe, expect, inject, it } from 'vitest';
import { newEmail, PASSWORD, startServer } from './harness';

let server: Awaited<ReturnType<typeof startServer>>;
type Studio = Awaited<ReturnType<typeof server.createStudio>>;
type Person = Awaited<ReturnType<Studio['add']>>;
const db = new pg.Pool({ connectionString: inject('urls').istudio_app, max: 1 });
beforeAll(async () => {
  server = await startServer();
});
afterAll(async () => {
  await server.stop();
  await db.end();
});

async function auditOf(orgId: string) {
  await db.query('BEGIN');
  await db.query("SELECT set_config('app.org_id', $1, true)", [orgId]);
  const { rows } = await db.query(
    'SELECT user_id, entity_type, entity_id, action, changes FROM audit_log ORDER BY created_at, id',
  );
  await db.query('COMMIT');
  return rows;
}

/** Jede Zelle der Rechtetabelle aus Abschnitt 3 des Plans, über den echten Server geprüft. */
describe('Rechtetabelle', () => {
  let studio: Studio;
  let people: Record<Role, Person>;
  let target: { designer: Person; owner: Person };
  beforeAll(async () => {
    studio = await server.createStudio('Tabelle');
    people = {
      owner: studio.owner,
      admin: await studio.add('admin'),
      designer: await studio.add('designer'),
      contributor: await studio.add('contributor'),
    };
    target = { designer: await studio.add('designer'), owner: await studio.add('owner') };
  });

  const [yes, no] = [204, 403];
  const cells: [string, (person: Person) => Promise<{ status: number }>, number[]][] = [
    [
      'Studiodaten und Mitglieder sehen',
      (person) => person.send('GET', `orgs/${studio.orgId}/members`),
      [200, 200, 200, 200],
    ],
    [
      'Studiodaten ändern',
      (person) => person.send('PATCH', `orgs/${studio.orgId}`, { name: 'Tabelle' }),
      [yes, yes, no, no],
    ],
    [
      'Einladen',
      (person) =>
        person.send('POST', `orgs/${studio.orgId}/invitations`, {
          email: newEmail(),
          role: 'designer',
        }),
      [yes, yes, no, no],
    ],
    [
      'Inhaber einladen',
      (person) =>
        person.send('POST', `orgs/${studio.orgId}/invitations`, {
          email: newEmail(),
          role: 'owner',
        }),
      [yes, no, no, no],
    ],
    [
      'Einladung zurückziehen',
      async (person) => {
        const { email } = await studio.invite('designer');
        const list: Members = (await studio.owner.send('GET', `orgs/${studio.orgId}/members`)).body;
        const id = list.invitations.find((entry) => entry.email === email)?.id ?? '';
        return person.send('DELETE', `orgs/${studio.orgId}/invitations/${id}`);
      },
      [yes, yes, no, no],
    ],
    [
      'Einladung eines Inhabers zurückziehen oder überschreiben',
      async (person) => {
        const { email } = await studio.invite('owner');
        return person.send('POST', `orgs/${studio.orgId}/invitations`, { email, role: 'designer' });
      },
      [yes, no, no, no],
    ],
    [
      'Rolle ändern',
      (person) =>
        person.send('PATCH', `orgs/${studio.orgId}/members/${target.designer.id}`, {
          role: 'designer',
        }),
      [yes, yes, no, no],
    ],
    [
      'Rolle eines Inhabers ändern',
      (person) =>
        person.send('PATCH', `orgs/${studio.orgId}/members/${target.owner.id}`, { role: 'owner' }),
      [yes, no, no, no],
    ],
    [
      'Inhaberschaft vergeben',
      async (person) => {
        const { id } = await studio.add('contributor');
        return person.send('PATCH', `orgs/${studio.orgId}/members/${id}`, { role: 'owner' });
      },
      [yes, no, no, no],
    ],
    [
      'Mitglied entfernen',
      async (person) => {
        const { id } = await studio.add('contributor');
        return person.send('DELETE', `orgs/${studio.orgId}/members/${id}`);
      },
      [yes, yes, no, no],
    ],
    [
      'Recht auf Einkaufspreise vergeben',
      (person) =>
        person.send('PATCH', `orgs/${studio.orgId}/members/${target.designer.id}`, {
          canSeePurchasing: true,
        }),
      [yes, no, no, no],
    ],
  ];

  describe.each(cells)('%s', (_name, action, expected) => {
    it.each(ROLES.map((role, index) => [role, expected[index]] as const))(
      '%s: %i',
      async (role, status) => {
        expect((await action(people[role])).status).toBe(status);
      },
    );
  });

  it.each([
    ['owner', 204],
    ['admin', 403],
    ['designer', 403],
    ['contributor', 403],
  ] as const)('Studio löschen, %s: %i', async (role, status) => {
    const other = await server.createStudio('Weg damit');
    const person = role === 'owner' ? other.owner : await other.add(role);
    const response = await person.send('DELETE', `orgs/${other.orgId}`, {
      confirmName: 'Weg damit',
    });
    expect(response.status).toBe(status);
    const me: Me = (await person.send('GET', 'me')).body;
    expect(me.memberships).toHaveLength(status === 204 ? 0 : 1);
  });

  it('zeigt Einladungen nur, wer einladen darf', async () => {
    const counts = [];
    for (const role of ROLES) {
      const list: Members = (await people[role].send('GET', `orgs/${studio.orgId}/members`)).body;
      counts.push(list.invitations.length > 0);
    }
    expect(counts).toEqual([true, true, false, false]);
  });
});

describe('Studios untereinander', () => {
  it('behandelt ein fremdes Studio wie eines, das es nicht gibt', async () => {
    const [mine, other] = [await server.createStudio('A'), await server.createStudio('B')];
    const victim = other.owner.id;
    const attempts = (orgId: string) =>
      [
        ['GET', `orgs/${orgId}/members`, {}],
        ['PATCH', `orgs/${orgId}`, { name: 'X' }],
        ['DELETE', `orgs/${orgId}`, { confirmName: 'B' }],
        ['POST', `orgs/${orgId}/invitations`, { email: newEmail(), role: 'owner' }],
        ['DELETE', `orgs/${orgId}/invitations/${newId()}`, {}],
        ['PATCH', `orgs/${orgId}/members/${victim}`, { role: 'designer' }],
        ['DELETE', `orgs/${orgId}/members/${victim}`, {}],
      ] as const;
    for (const orgId of [other.orgId, newId()]) {
      for (const [method, url, body] of attempts(orgId)) {
        const response = await mine.owner.send(method, url, body);
        expect([method, url, response.status]).toEqual([method, url, 404]);
      }
    }
    // Auch über das eigene Studio kommt niemand an fremde Mitglieder.
    const own = await mine.owner.send('DELETE', `orgs/${mine.orgId}/members/${victim}`);
    expect(own.status).toBe(404);
    const me: Me = (await other.owner.send('GET', 'me')).body;
    expect(me.memberships).toMatchObject([{ orgName: 'B', role: 'owner' }]);
  });
});

describe('Sofortige Wirkung', () => {
  it('entzieht einem entfernten Mitglied sofort den Zugriff, nicht erst bei neuer Anmeldung', async () => {
    const studio = await server.createStudio();
    const person = await studio.add('designer');
    const look = () => person.send('GET', `orgs/${studio.orgId}/members`);
    expect((await look()).status).toBe(200);
    await studio.owner.send('DELETE', `orgs/${studio.orgId}/members/${person.id}`);
    expect((await look()).status).toBe(404);
  });

  it('verlangt von Inhaber und Verwaltung den zweiten Faktor, von anderen nicht', async () => {
    const studio = await server.createStudio();
    for (const [role, status] of [
      ['admin', 403],
      ['owner', 403],
      ['designer', 200],
    ] as const) {
      const person = await studio.add(role, false);
      const response = await person.send('GET', `orgs/${studio.orgId}/members`);
      expect([role, response.status]).toEqual([role, status]);
    }
    await studio.owner.send('POST', 'auth/second-factor/disable', { password: PASSWORD });
    const response = await studio.owner.send('GET', `orgs/${studio.orgId}/members`);
    expect(response.body).toEqual({ error: 'second-factor-required' });
  });
});

describe('Letzter Inhaber', () => {
  it('kann die Rolle nicht abgeben und nicht entfernt werden', async () => {
    const studio = await server.createStudio();
    const url = `orgs/${studio.orgId}/members/${studio.owner.id}`;
    expect((await studio.owner.send('PATCH', url, { role: 'admin' })).body).toEqual({
      error: 'last-owner',
    });
    expect((await studio.owner.send('DELETE', url)).body).toEqual({ error: 'last-owner' });
  });

  it('bleibt auch, wenn zwei Inhaber sich gleichzeitig herabstufen', async () => {
    for (let round = 0; round < 5; round++) {
      const studio = await server.createStudio();
      const second = await studio.add('owner');
      const demote = (person: { send: Person['send'] }, id: string) =>
        person.send('PATCH', `orgs/${studio.orgId}/members/${id}`, { role: 'designer' });
      const results = await Promise.all([
        demote(studio.owner, second.id),
        demote(second, studio.owner.id),
      ]);
      expect(results.filter(({ status }) => status === 204)).toHaveLength(1);
    }
  }, 60_000);

  it('kann die Inhaberschaft übergeben und dann selbst zurücktreten', async () => {
    const studio = await server.createStudio();
    const next = await studio.add('designer');
    const url = (id: string) => `orgs/${studio.orgId}/members/${id}`;
    await studio.owner.send('PATCH', url(next.id), { role: 'owner' });
    expect(
      (await studio.owner.send('PATCH', url(studio.owner.id), { role: 'designer' })).status,
    ).toBe(204);
  });
});

describe('Einladungen', () => {
  it('zeigt Studio, Adresse und Rolle und gilt genau einmal', async () => {
    const studio = await server.createStudio('Studio Nord');
    const { email, token } = await studio.invite('designer');
    const guest = server.newClient();
    expect((await guest.send('POST', 'invitations/preview', { token })).body).toEqual({
      orgName: 'Studio Nord',
      email,
      role: 'designer',
      hasAccount: false,
    });
    const body = { token, account: { name: 'Neu', password: PASSWORD } };
    expect((await guest.send('POST', 'invitations/accept', body)).status).toBe(204);
    expect((await guest.send('POST', 'invitations/accept', body)).body).toEqual({
      error: 'invitation-invalid',
    });
  });

  it('verlangt von bestehenden Konten die Anmeldung mit genau dieser Adresse', async () => {
    const [first, second] = [await server.createStudio('Eins'), await server.createStudio('Zwei')];
    const person = await first.add('designer');
    await second.owner.send('POST', `orgs/${second.orgId}/invitations`, {
      email: person.email.toUpperCase(),
      role: 'contributor',
    });
    const token = await server.mailedToken(person.email);
    const body = { token, account: { name: 'Falsch', password: PASSWORD } };
    for (const client of [server.newClient(), first.owner]) {
      const response = await client.send('POST', 'invitations/accept', body);
      expect(response.body).toEqual({ error: 'sign-in-required' });
    }
    expect((await person.send('POST', 'invitations/accept', { token })).status).toBe(204);
    const me: Me = (await person.send('GET', 'me')).body;
    expect(me.memberships.map(({ orgName, role }) => [orgName, role])).toEqual([
      ['Eins', 'designer'],
      ['Zwei', 'contributor'],
    ]);
  });

  it('wird ungültig durch Zurückziehen, Ablauf oder eine neue Einladung', async () => {
    const studio = await server.createStudio();
    const check = async (token: string) =>
      (await server.newClient().send('POST', 'invitations/preview', { token })).status;
    const list = async () =>
      (await studio.owner.send('GET', `orgs/${studio.orgId}/members`)).body as Members;

    const revoked = await studio.invite('designer');
    const id = (await list()).invitations[0]?.id ?? '';
    await studio.owner.send('DELETE', `orgs/${studio.orgId}/invitations/${id}`);
    expect(await check(revoked.token)).toBe(404);

    const replaced = await studio.invite('designer');
    await studio.owner.send('POST', `orgs/${studio.orgId}/invitations`, {
      email: replaced.email,
      role: 'contributor',
    });
    expect(server.mails(replaced.email)).toHaveLength(2);
    expect(await check(replaced.token)).toBe(404);
    expect(await check(await server.mailedToken(replaced.email))).toBe(200);

    const expired = await studio.invite('designer');
    await db.query('BEGIN');
    await db.query("SELECT set_config('app.org_id', $1, true)", [studio.orgId]);
    await db.query("UPDATE invitation SET expires_at = now() - interval '1 second'");
    await db.query('COMMIT');
    expect(await check(expired.token)).toBe(404);
    expect((await list()).invitations).toEqual([]);
  });

  it('lädt niemanden ein, der schon dabei ist', async () => {
    const studio = await server.createStudio();
    const { email } = await studio.add('designer');
    const response = await studio.owner.send('POST', `orgs/${studio.orgId}/invitations`, {
      email,
      role: 'admin',
    });
    expect(response.body).toEqual({ error: 'already-member' });
  });
});

it('protokolliert jede Änderung an Mitgliedern und Rechten', async () => {
  const studio = await server.createStudio();
  const person = await studio.add('designer');
  const url = `orgs/${studio.orgId}/members/${person.id}`;
  await studio.owner.send('PATCH', url, { role: 'admin' });
  await studio.owner.send('PATCH', url, { canSeePurchasing: true });
  await studio.owner.send('DELETE', url);
  const entries = await auditOf(studio.orgId);
  expect(entries.map(({ entity_type, action }) => `${entity_type} ${action}`)).toEqual([
    'organization create',
    'membership join',
    'invitation create',
    'membership join',
    'membership update',
    'membership update',
    'membership remove',
  ]);
  expect(entries[4]).toMatchObject({
    user_id: studio.owner.id,
    entity_id: person.id,
    changes: { role: ['designer', 'admin'], canSeePurchasing: [false, false] },
  });
  expect(entries[5]).toMatchObject({ changes: { canSeePurchasing: [false, true] } });
});

it('löscht ein Studio nur mit richtigem Namen', async () => {
  const studio = await server.createStudio('Richtig');
  const response = await studio.owner.send('DELETE', `orgs/${studio.orgId}`, {
    confirmName: 'Falsch',
  });
  expect(response.body).toEqual({ error: 'name-mismatch' });
});
