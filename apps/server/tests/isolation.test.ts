import { newId } from '@interior-studio/core';
import { eq } from 'drizzle-orm';
import pg from 'pg';
import { NOT_BACKED_UP } from '../src/backup/tables';
import { afterAll, beforeAll, describe, expect, inject, it } from 'vitest';
import { Database } from '../src/db/database';
import {
  appointment,
  appUser,
  assistantSetting,
  assistantUse,
  auditLog,
  blob,
  client,
  clientShare,
  invitation,
  membership,
  organization,
  project,
  projectRevision,
  record,
  shareAnswer,
  task,
} from '../src/db/schema';

const urls = inject('urls');
const db = new Database(urls.istudio_app);
const app = new pg.Pool({ connectionString: urls.istudio_app, max: 1 });
const auth = new pg.Pool({ connectionString: urls.istudio_auth, max: 1 });
const owner = new pg.Pool({ connectionString: urls.istudio_owner, max: 1 });
afterAll(() => Promise.all([db.close(), app.end(), auth.end(), owner.end()]));

async function createStudio(name: string) {
  const [orgId, userId] = [newId(), newId()];
  await auth.query('INSERT INTO auth."user" (id, name, email) VALUES ($1, $2, $3)', [
    userId,
    `${name} Inhaber`,
    `${userId}@test.invalid`,
  ]);
  await db.within({ orgId }, async (tx) => {
    await tx.insert(organization).values({ id: orgId, name });
    await tx.insert(membership).values({ orgId, userId, role: 'owner' });
    await tx.insert(invitation).values({
      id: newId(),
      orgId,
      email: 'neu@test.invalid',
      role: 'designer',
      tokenHash: newId().replaceAll('-', '').repeat(2),
      expiresAt: new Date(Date.now() + 60_000),
    });
    await tx.insert(client).values({
      orgId,
      id: newId(),
      kind: 'private',
      name: `Kunde von ${name}`,
      company: '',
      street: '',
      zip: '',
      city: '',
      country: '',
      email: '',
      phone: '',
      notes: '',
    });
    const entry = { orgId, title: `Eintrag von ${name}`, notes: '' };
    await tx.insert(task).values({ ...entry, id: newId(), status: 'open' });
    await tx.insert(appointment).values({
      ...entry,
      id: newId(),
      location: '',
      allDay: true,
      startOn: '2027-01-01',
      endOn: '2027-01-01',
    });
    const projectId = newId();
    await tx.insert(blob).values({ orgId, sha256: 'a'.repeat(64), size: 1 });
    await tx.insert(project).values({
      orgId,
      id: projectId,
      revision: 1,
      number: '1',
      title: 'Projekt',
      status: 'draft',
      updatedAt: new Date(),
    });
    await tx
      .insert(projectRevision)
      .values({ orgId, projectId, revision: 1, document: 'a'.repeat(64), files: [] });
    await tx.insert(record).values({
      orgId,
      kind: 'sender',
      id: newId(),
      fields: {} as never,
      search: '',
      name: '',
      category: '',
    });
    const shareId = newId();
    await tx.insert(clientShare).values({
      orgId,
      id: shareId,
      projectId,
      tokenHash: newId().replaceAll('-', '').repeat(2),
      show: {} as never,
      files: [],
      expiresAt: new Date(Date.now() + 60_000),
    });
    await tx.insert(shareAnswer).values({
      orgId,
      id: newId(),
      shareId,
      subject: 'quote',
      decision: 'approved',
      name: 'Kunde',
      comment: '',
    });
    await tx.insert(assistantSetting).values({ orgId, limitCents: 100, changedAt: new Date() });
    await tx.insert(assistantUse).values({
      orgId,
      id: newId(),
      kind: 'image',
      provider: 'P',
      model: 'M',
      cost: 1,
      state: 'done',
    });
    await tx.insert(auditLog).values({
      id: newId(),
      orgId,
      entityType: 'organization',
      entityId: orgId,
      action: 'create',
    });
  });
  return { orgId, userId };
}

let a: { orgId: string; userId: string };
let b: { orgId: string; userId: string };
beforeAll(async () => {
  a = await createStudio('Studio A');
  b = await createStudio('Studio B');
});

describe('Studios sind getrennt, auch wenn der Code den Filter vergisst', () => {
  const tables = {
    organization,
    membership,
    invitation,
    client,
    task,
    appointment,
    blob,
    project,
    projectRevision,
    record,
    clientShare,
    shareAnswer,
    assistantSetting,
    assistantUse,
    auditLog,
  };

  it.each(Object.keys(tables) as (keyof typeof tables)[])('%s: nur eigene Zeilen', async (name) => {
    const rows = await db.within(a, (tx) => tx.select().from(tables[name]));
    expect(rows).toHaveLength(1);
    expect(JSON.stringify(rows)).toContain(a.orgId);
    expect(JSON.stringify(rows)).not.toContain(b.orgId);
  });

  it.each(Object.keys(tables) as (keyof typeof tables)[])(
    '%s: ohne Angabe nichts',
    async (name) => {
      expect(await db.within({}, (tx) => tx.select().from(tables[name]))).toEqual([]);
    },
  );

  it('ändert und löscht nichts Fremdes', async () => {
    await db.within(a, async (tx) => {
      const changed = await tx
        .update(organization)
        .set({ name: 'X' })
        .where(eq(organization.id, b.orgId))
        .returning();
      const removed = await tx.delete(membership).where(eq(membership.orgId, b.orgId)).returning();
      const clients = await tx
        .update(client)
        .set({ name: 'X' })
        .where(eq(client.orgId, b.orgId))
        .returning();
      const erased = await tx.delete(client).where(eq(client.orgId, b.orgId)).returning();
      expect([...changed, ...removed, ...clients, ...erased]).toEqual([]);
      const gone = await tx.delete(project).where(eq(project.orgId, b.orgId)).returning();
      const lost = await tx.delete(blob).where(eq(blob.orgId, b.orgId)).returning();
      expect([...gone, ...lost]).toEqual([]);
      for (const table of [task, appointment]) {
        const foreign = eq(table.orgId, b.orgId);
        const entries = await tx.update(table).set({ title: 'X' }).where(foreign).returning();
        const gone = await tx.delete(table).where(foreign).returning();
        expect([...entries, ...gone]).toEqual([]);
      }
    });
    const rows = await db.within(b, (tx) => tx.select().from(organization));
    expect(rows[0]?.name).toBe('Studio B');
  });

  it('legt nichts in einem fremden Studio an und verschiebt nichts dorthin', async () => {
    const violates = { cause: { message: expect.stringContaining('row-level security') } };
    await expect(
      db.within(a, (tx) =>
        tx.insert(membership).values({ orgId: b.orgId, userId: a.userId, role: 'owner' }),
      ),
    ).rejects.toMatchObject(violates);
    await expect(
      db.within(a, (tx) => tx.update(membership).set({ orgId: b.orgId })),
    ).rejects.toMatchObject(violates);
  });

  it('zeigt nur Namen und Adressen aus dem eigenen Studio', async () => {
    const people = await db.within(a, (tx) => tx.select().from(appUser));
    expect(people.map(({ id }) => id)).toEqual([a.userId]);
  });

  it('zeigt einer Person ohne gewähltes Studio nur die eigenen Studios', async () => {
    const rows = await db.within({ userId: a.userId }, (tx) => tx.select().from(organization));
    expect(rows.map(({ id }) => id)).toEqual([a.orgId]);
    const changed = await db.within({ userId: a.userId }, (tx) =>
      tx.update(organization).set({ name: 'X' }).returning(),
    );
    expect(changed).toEqual([]);
  });

  it('vergisst die Angaben nach der Transaktion, auch auf derselben Verbindung', async () => {
    await app.query('BEGIN');
    await app.query("SELECT set_config('app.org_id', $1, true)", [a.orgId]);
    expect((await app.query('SELECT * FROM organization')).rowCount).toBe(1);
    await app.query('COMMIT');
    expect((await app.query('SELECT * FROM organization')).rowCount).toBe(0);
  });
});

describe('Rechte der Datenbankkonten', () => {
  const denied = { code: '42501' };

  it('Fachmodule lesen keine Passwörter und Sitzungen', async () => {
    await expect(app.query('SELECT * FROM auth.account')).rejects.toMatchObject(denied);
    await expect(app.query('SELECT * FROM auth."user"')).rejects.toMatchObject(denied);
  });

  it('die Anmeldung liest keine Fachdaten', async () => {
    await expect(auth.query('SELECT * FROM membership')).rejects.toMatchObject(denied);
  });

  it('das Protokoll lässt sich nicht ändern oder löschen', async () => {
    await expect(app.query('UPDATE audit_log SET action = $1', ['x'])).rejects.toMatchObject(
      denied,
    );
    await expect(app.query('DELETE FROM audit_log')).rejects.toMatchObject(denied);
  });

  it('kein Konto darf die Sperre umgehen oder abschalten', async () => {
    const { rows } = await owner.query(
      "SELECT rolname, rolsuper, rolbypassrls FROM pg_roles WHERE rolname LIKE 'istudio%'",
    );
    expect(rows).toHaveLength(4);
    for (const row of rows) expect(row).toMatchObject({ rolsuper: false, rolbypassrls: false });
    await expect(
      app.query('ALTER TABLE membership DISABLE ROW LEVEL SECURITY'),
    ).rejects.toMatchObject(denied);
  });
});

it('jede Tabelle im Schema public hat die Sperre und eine Regel', async () => {
  const { rows } = await owner.query(`
    SELECT c.relname AS name, c.relrowsecurity AS enabled, c.relforcerowsecurity AS forced,
      EXISTS (SELECT 1 FROM pg_policy p WHERE p.polrelid = c.oid) AS policy,
      c.relname = 'organization' OR EXISTS (
        SELECT 1 FROM pg_attribute WHERE attrelid = c.oid AND attname = 'org_id' AND attnotnull
      ) AS scoped
    FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace
    WHERE n.nspname = 'public' AND c.relkind IN ('r', 'p')`);
  expect(rows.length).toBeGreaterThanOrEqual(5);
  for (const row of rows) {
    expect(row).toEqual({
      name: row.name,
      enabled: true,
      forced: true,
      policy: true,
      scoped: true,
    });
  }
});

it('das Konto für die Sicherung liest jede Tabelle ganz und ändert keine', async () => {
  const { rows } = await owner.query<Record<string, boolean | string>>(`
    SELECT n.nspname || '.' || c.relname AS name,
      has_table_privilege('istudio_backup', c.oid, 'SELECT') AS reads,
      has_table_privilege('istudio_backup', c.oid, 'INSERT, UPDATE, DELETE, TRUNCATE') AS writes,
      NOT c.relrowsecurity OR EXISTS (
        SELECT 1 FROM pg_policy p
        WHERE p.polrelid = c.oid AND p.polcmd = 'r'
          AND p.polroles = ARRAY['istudio_backup'::regrole::oid]
          AND pg_get_expr(p.polqual, p.polrelid) = 'true'
      ) AS everything
    FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace
    WHERE n.nspname IN ('public', 'auth') AND c.relkind IN ('r', 'p')`);
  for (const row of rows) {
    // Sitzungen und angeforderte Links bleiben der Sicherung verborgen.
    const reads = !NOT_BACKED_UP.includes(String(row.name));
    expect(row).toEqual({ name: row.name, reads, writes: false, everything: true });
  }
});
