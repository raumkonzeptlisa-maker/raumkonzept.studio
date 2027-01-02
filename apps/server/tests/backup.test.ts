import { spawn } from 'node:child_process';
import { createHash, randomBytes } from 'node:crypto';
import { cpSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { createDocument, newId } from '@interior-studio/core';
import pg from 'pg';
import { afterAll, beforeAll, describe, expect, inject, it } from 'vitest';
import { type BackupSettings, createBackup } from '../src/backup/backup';
import { checkBackup, restoreBackup } from '../src/backup/restore';
import { NOT_BACKED_UP } from '../src/backup/tables';
import { createDatabase, migrateDatabase, MIGRATIONS } from '../src/db/setup';
import { FolderStorage } from '../src/storage';
import type { AiProvider } from '../src/modules/assistant/provider';
import { startServer } from './harness';
import { totp } from './totp';

const AI: AiProvider = {
  name: 'Testanbieter',
  model: 'test-1',
  price: { input: 1, output: 1 },
  imageTokens: 1,
  ask: () =>
    Promise.resolve({
      output: { style: '', summary: '', colors: [], materials: [], search: [] },
      usage: { inputTokens: 1, outputTokens: 1 },
    }),
};

const folders: string[] = [];
const newFolder = () => {
  const folder = mkdtempSync(path.join(tmpdir(), 'istudio-sicherung-'));
  folders.push(folder);
  return folder;
};
const databases: string[] = [];
async function newDatabase() {
  const name = `sicherung_${randomBytes(6).toString('hex')}`;
  await createDatabase(inject('adminUrl'), name);
  databases.push(name);
  const urls = Object.entries(inject('urls')).map(([account, url]) => {
    const changed = new URL(url);
    changed.pathname = name;
    return [account, changed.href];
  });
  return { name, urls: Object.fromEntries(urls) as ReturnType<typeof inject<'urls'>> };
}
/** Liest mit Verwaltungsrechten, was wirklich in der Datenbank steht. */
async function query(database: string, sql: string) {
  const url = new URL(inject('adminUrl'));
  url.pathname = database;
  const client = new pg.Client({ connectionString: url.href });
  await client.connect();
  try {
    return (await client.query(sql)).rows;
  } finally {
    await client.end();
  }
}
async function everything(database: string): Promise<Record<string, string[]>> {
  const tables = await query(
    database,
    `SELECT schemaname || '."' || tablename || '"' AS name FROM pg_tables
     WHERE schemaname IN ('public', 'auth') ORDER BY 1`,
  );
  const result: Record<string, string[]> = {};
  for (const { name } of tables) {
    const rows = await query(database, `SELECT t::text AS line FROM ${name} t ORDER BY 1`);
    result[name.replaceAll('"', '')] = rows.map(({ line }) => line);
  }
  return result;
}

const AT = '2027-01-01T09:00:00.000Z';
const hashOf = (content: string | Buffer) => createHash('sha256').update(content).digest('hex');
type Server = Awaited<ReturnType<typeof startServer>>;
type Studio = Awaited<ReturnType<Server['createStudio']>>;

async function share({ orgId, owner }: Studio, title: string, file: string) {
  const document = createDocument({ id: newId(), number: '2027-001', title, at: AT });
  const json = JSON.stringify(document);
  for (const content of [json, file]) {
    const answer = await owner.send(
      'PUT',
      `orgs/${orgId}/contents/${hashOf(content)}`,
      Buffer.from(content),
      { 'content-type': 'application/octet-stream' },
    );
    expect(answer.status).toBeLessThan(300);
  }
  const url = `orgs/${orgId}/projects/${document.projectId}`;
  const files = [
    {
      id: newId(),
      name: 'Notiz.txt',
      projectId: document.projectId,
      version: 1,
      size: Buffer.byteLength(file),
      sha256: hashOf(file),
      addedAt: AT,
    },
  ];
  const answer = await owner.send('POST', `${url}/revisions`, {
    base: 0,
    document: hashOf(json),
    files,
  });
  expect(answer.status, answer.text).toBeLessThan(300);
  return { url, id: document.projectId, file: hashOf(file), document: hashOf(json) };
}

const SECRETS = ['Kim Sicherung', 'Musterweg 7', 'Geheimer Altbau', 'Inhalt der Notiz'];
let server: Server;
let studio: Studio;
let project: Awaited<ReturnType<typeof share>>;
let source: Awaited<ReturnType<typeof newDatabase>>;
let files: string;

beforeAll(async () => {
  source = await newDatabase();
  await migrateDatabase(source.urls.istudio_owner);
  files = newFolder();
  server = await startServer({ urls: source.urls, FILES_FOLDER: files, ai: AI });
  studio = await server.createStudio('Studio Sicherung');
  await studio.add('designer');
  await studio.invite('contributor');
  const client = await studio.owner.send('POST', `orgs/${studio.orgId}/clients`, {
    id: newId(),
    fields: {
      kind: 'private',
      name: 'Kim Sicherung',
      company: '',
      address: { street: 'Musterweg 7', zip: '', city: 'Musterstadt', country: '' },
      email: '',
      phone: '',
      notes: '',
    },
  });
  expect(client.status, client.text).toBeLessThan(300);
  const supplied = await studio.owner.send('PUT', `orgs/${studio.orgId}/records/purchase`, {
    records: [
      { id: newId(), version: 0, fields: { supplier: 'Ä "x"', price: 1.25, variants: {} } },
    ],
  });
  expect(supplied.status, supplied.text).toBeLessThan(300);
  const task = await studio.owner.send('POST', `orgs/${studio.orgId}/tasks`, {
    id: newId(),
    fields: {
      status: 'open',
      dueOn: '',
      assigneeId: '',
      clientId: '',
      projectId: '',
      notes: '',
      title: 'Umlaute äöü, "Zitat", \\ und\nZeile 🛋️',
    },
  });
  expect(task.status, task.text).toBeLessThan(300);
  const appointment = await studio.owner.send('POST', `orgs/${studio.orgId}/appointments`, {
    id: newId(),
    fields: {
      title: 'Aufmaß',
      allDay: false,
      start: '2027-03-28T00:30:00.000Z',
      end: '2027-03-28T02:30:00.000Z',
      location: '',
      notes: '',
      projectId: '',
      clientId: '',
    },
  });
  expect(appointment.status, appointment.text).toBeLessThan(300);
  project = await share(studio, 'Geheimer Altbau', 'Inhalt der Notiz');
  const page = { id: newId(), kind: 'text', title: '', text: '', approval: true };
  const shared = await studio.owner.send('POST', `${project.url}/shares`, {
    show: { title: 'Entwurf', intro: '', sender: null, pages: [page] },
    days: 30,
  });
  expect(shared.status, shared.text).toBe(200);
  const answered = await server.newClient().send('POST', 'shared/answer', {
    token: (shared.body as { link: string }).link.split('/').at(-1),
    subject: page.id,
    decision: 'approved',
    name: 'Kim Sicherung',
    comment: '',
  });
  expect(answered.status, answered.text).toBe(204);
  const assistant = `orgs/${studio.orgId}/assistant`;
  const consent = { enabled: true, limitCents: 100, provider: AI.name };
  expect((await studio.owner.send('PUT', assistant, consent)).status).toBe(204);
  const image = Buffer.alloc(300).toString('base64');
  const asked = await studio.owner.send('POST', `${assistant}/questions`, { kind: 'image', image });
  expect(asked.status, asked.text).toBe(200);
});
afterAll(async () => {
  await server.stop();
  for (const name of databases) {
    await query('postgres', `DROP DATABASE "${name}" WITH (FORCE)`);
  }
  for (const folder of folders) rmSync(folder, { recursive: true, force: true });
});

const settingsFor = (more: Partial<BackupSettings> = {}): BackupSettings => ({
  DATABASE_BACKUP_URL: source.urls.istudio_backup,
  FILES_FOLDER: files,
  BACKUP_FOLDER: newFolder(),
  BACKUP_KEY: randomBytes(32).toString('hex'),
  BACKUP_KEEP_DAYS: 30,
  AUTH_SECRET: server.env.AUTH_SECRET,
  ...more,
});
async function emptyTarget({ BACKUP_KEY, AUTH_SECRET }: BackupSettings) {
  const database = await newDatabase();
  return {
    database,
    settings: {
      DATABASE_OWNER_URL: database.urls.istudio_owner,
      FILES_FOLDER: path.join(newFolder(), 'dateien'),
      BACKUP_KEY,
      AUTH_SECRET,
    },
  };
}
const filesIn = (folder: string) =>
  readdirSync(folder, { recursive: true, withFileTypes: true })
    .filter((entry) => entry.isFile())
    .map((entry) => path.join(entry.parentPath, entry.name));

describe('Sichern und Wiederherstellen', () => {
  it('stellt jede Tabelle und jeden Inhalt her, und der Server arbeitet damit weiter', async () => {
    const settings = settingsFor();
    const before = await everything(source.name);
    const backup = await createBackup(settings);
    expect(backup).toMatchObject({ damaged: 0, removed: 0, contents: 2, copied: 2 });

    const target = await emptyTarget(settings);
    expect(await restoreBackup(backup.file, target.settings)).toMatchObject({
      rows: backup.rows,
      contents: 2,
      damaged: 0,
      sameAuthSecret: true,
    });
    const after = await everything(target.database.name);
    expect(Object.keys(after)).toEqual(Object.keys(before));
    for (const [table, rows] of Object.entries(before)) {
      // Ohne Daten bewiese der Vergleich nichts.
      if (table !== 'auth.verification') expect(rows.length, table).toBeGreaterThan(0);
      expect(after[table], table).toEqual(NOT_BACKED_UP.includes(table) ? [] : rows);
    }

    const second = await startServer({
      urls: target.database.urls,
      AUTH_SECRET: settings.AUTH_SECRET,
      FILES_FOLDER: target.settings.FILES_FOLDER,
    });
    try {
      const browser = second.newClient();
      expect((await second.signIn(browser, studio.owner.email)).body).toEqual({
        secondFactor: true,
      });
      const code = totp(studio.owner.setup?.totpUri ?? '');
      await browser.send('POST', 'auth/second-factor/verify', { code });
      const state = await browser.send('GET', project.url);
      expect(state.status, state.text).toBe(200);
      expect(state.body).toMatchObject({ revision: 1 });
      const content = await browser.send('GET', `orgs/${studio.orgId}/contents/${project.file}`);
      expect(content.bytes.toString()).toBe('Inhalt der Notiz');
      // Ein Gerät mit einem neueren Stand überschreibt nichts, es bekommt eine Rückfrage.
      const newer = await browser.send('POST', `${project.url}/revisions`, {
        base: 5,
        document: (state.body as { document: string }).document,
        files: [],
      });
      expect(newer.status).toBe(409);
    } finally {
      await second.stop();
    }
  }, 60_000);

  it('die wiederhergestellte Datenbank trennt die Studios wie zuvor', async () => {
    const settings = settingsFor();
    const backup = await createBackup(settings);
    const target = await emptyTarget(settings);
    await restoreBackup(backup.file, target.settings);
    const locks = `SELECT c.relname, c.relrowsecurity, c.relforcerowsecurity
      FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace
      WHERE n.nspname IN ('public', 'auth') AND c.relkind = 'r' ORDER BY n.nspname, 1`;
    expect(await query(target.database.name, locks)).toEqual(await query(source.name, locks));
  }, 60_000);

  it('spielt nur in eine leere Datenbank und einen leeren Ordner ein', async () => {
    const settings = settingsFor();
    const { file } = await createBackup(settings);
    const target = await emptyTarget(settings);
    const before = await everything(source.name);
    await expect(
      restoreBackup(file, { ...target.settings, DATABASE_OWNER_URL: source.urls.istudio_owner }),
    ).rejects.toThrow('Die Datenbank ist nicht leer.');
    await expect(restoreBackup(file, { ...target.settings, FILES_FOLDER: files })).rejects.toThrow(
      'nicht leer',
    );
    expect(await everything(source.name)).toEqual(before);
  });

  it('eine Sicherung aus einer älteren Programmversion wird beim Einspielen angehoben', async () => {
    const settings = settingsFor();
    const { file } = await createBackup(settings);
    const newer = newFolder();
    cpSync(MIGRATIONS, newer, { recursive: true });
    const journalFile = path.join(newer, 'meta/_journal.json');
    const journal = JSON.parse(readFileSync(journalFile, 'utf8'));
    const last = journal.entries.at(-1);
    journal.entries.push({ ...last, idx: last.idx + 1, when: last.when + 1000, tag: 'spaeter' });
    writeFileSync(journalFile, JSON.stringify(journal));
    writeFileSync(
      path.join(newer, 'spaeter.sql'),
      "ALTER TABLE client ADD COLUMN herkunft text NOT NULL DEFAULT 'alt';",
    );
    const target = await emptyTarget(settings);
    await restoreBackup(file, target.settings, newer);
    expect(await query(target.database.name, 'SELECT DISTINCT herkunft FROM client')).toEqual([
      { herkunft: 'alt' },
    ]);

    // Umgekehrt: Das Programm kennt den Aufbau der Sicherung noch nicht.
    const ahead = await newDatabase();
    await migrateDatabase(ahead.urls.istudio_owner, { folder: newer });
    const future = settingsFor({ DATABASE_BACKUP_URL: ahead.urls.istudio_backup });
    const fromFuture = await createBackup(future);
    const late = await emptyTarget(future);
    await expect(restoreBackup(fromFuture.file, late.settings)).rejects.toThrow(
      'neueren Programmversion',
    );
  }, 60_000);
});

describe('Sichern im laufenden Betrieb', () => {
  it('bleibt in sich stimmig, wenn währenddessen geändert und gelöscht wird', async () => {
    const doomed = await share(studio, 'Wird gelöscht', 'Verschwindet gleich');
    let step = 0;
    /** Verändert den Bestand genau zwischen Lesestand und Kopie. */
    class Busy extends FolderStorage {
      override async read(orgId: string, sha256: string) {
        if (step++ === 0) {
          await share(studio, 'Kam dazwischen', 'Neuer Inhalt');
          const state = await studio.owner.send('GET', doomed.url);
          expect(state.status).toBe(200);
          await query(
            source.name,
            `DELETE FROM project WHERE id = '${doomed.id}';
             DELETE FROM blob WHERE sha256 = '${doomed.file}'`,
          );
          await new FolderStorage(files).remove(studio.orgId, doomed.file);
        }
        return super.read(orgId, sha256);
      }
    }
    const settings = settingsFor();
    const backup = await createBackup(settings, new Date(), new Busy(files));
    expect(backup.damaged).toBe(0);
    const target = await emptyTarget(settings);
    expect(await restoreBackup(backup.file, target.settings)).toMatchObject({ damaged: 0 });
    expect(await everything(target.database.name)).toMatchObject({
      'public.project': (await everything(source.name))['public.project'],
    });
  }, 60_000);

  it('ein fehlender Inhalt verhindert die Sicherung des Übrigen nicht, wird aber gemeldet', async () => {
    const broken = await share(studio, 'Beschädigt', 'Geht verloren');
    const folder = newFolder();
    cpSync(files, folder, { recursive: true });
    await new FolderStorage(folder).remove(studio.orgId, broken.file);
    const settings = settingsFor({ FILES_FOLDER: folder });
    const backup = await createBackup(settings);
    expect(backup.damaged).toBe(1);
    expect(await checkBackup(backup.file, settings)).toMatchObject({ damaged: 1 });
  });

  it('zwei Sicherungen zur selben Zeit gibt es nicht', async () => {
    const settings = settingsFor();
    const results = await Promise.allSettled([createBackup(settings), createBackup(settings)]);
    // Startet die zweite erst nach der ersten, gelingen beide. Halb fertig ist nie etwas.
    for (const result of results) {
      if (result.status === 'rejected') expect(String(result.reason)).toContain('schon eine');
    }
    expect(filesIn(settings.BACKUP_FOLDER).filter((file) => file.endsWith('.teil'))).toEqual([]);
  });
});

describe('Verschlüsselung', () => {
  let settings: BackupSettings;
  let file: string;
  beforeAll(async () => {
    settings = settingsFor();
    ({ file } = await createBackup(settings));
  });

  it('verrät weder Kundendaten noch Fingerabdrücke', () => {
    const all = filesIn(settings.BACKUP_FOLDER);
    expect(all.length).toBeGreaterThan(3);
    for (const name of all) {
      const text = `${name}\n${readFileSync(name).toString('latin1')}`;
      for (const secret of [...SECRETS, project.file, studio.orgId]) {
        expect(text.includes(Buffer.from(secret).toString('latin1')), name).toBe(false);
      }
    }
  });

  it('bemerkt falschen Schlüssel, Veränderung, Abbruch und Vertauschen vor dem Einspielen', async () => {
    const wrongKey = { ...settings, BACKUP_KEY: randomBytes(32).toString('hex') };
    await expect(checkBackup(file, wrongKey)).rejects.toThrow('Schlüssel');
    const original = readFileSync(file);
    const folder = newFolder();
    cpSync(settings.BACKUP_FOLDER, folder, { recursive: true });
    const copy = path.join(folder, path.basename(file));
    const flipped = Buffer.from(original);
    flipped[flipped.length >> 1]! ^= 1;
    const variants: Record<string, Buffer> = {
      verändert: flipped,
      abgeschnitten: original.subarray(0, -40),
      'fast leer': original.subarray(0, 30),
      leer: Buffer.alloc(0),
      'etwas anderes': randomBytes(5000),
    };
    for (const [name, content] of Object.entries(variants)) {
      writeFileSync(copy, content);
      await expect(checkBackup(copy, settings), name).rejects.toThrow('beschädigt');
    }
    const renamed = path.join(folder, '2030-01-01T00-00-00.000Z.sicherung');
    writeFileSync(renamed, original);
    await expect(checkBackup(renamed, settings)).rejects.toThrow('beschädigt');

    writeFileSync(copy, flipped);
    const target = await emptyTarget(settings);
    await expect(restoreBackup(copy, target.settings)).rejects.toThrow('beschädigt');
    const tables = await everything(target.database.name);
    expect(Object.values(tables).flat()).toEqual([]);
  }, 60_000);

  it('meldet vertauschte Inhalte und ein anderes AUTH_SECRET', async () => {
    const folder = newFolder();
    cpSync(settings.BACKUP_FOLDER, folder, { recursive: true });
    const [first, second] = filesIn(path.join(folder, 'inhalte'));
    writeFileSync(first!, readFileSync(second!));
    const copy = path.join(folder, path.basename(file));
    expect(await checkBackup(copy, settings)).toMatchObject({ damaged: 1, sameAuthSecret: true });
    const other = { ...settings, AUTH_SECRET: randomBytes(32).toString('hex') };
    expect(await checkBackup(file, other)).toMatchObject({ damaged: 0, sameAuthSecret: false });
  });
});

it('behält 30 Tage, mindestens drei Sicherungen, und räumt nur Überflüssiges auf', async () => {
  const settings = settingsFor();
  const day = (number: number) => new Date(Date.UTC(2027, 0, number, 3));
  const old = await share(studio, 'Nur in der ersten', 'Steht nur in der ersten Sicherung');
  const first = await createBackup(settings, day(1));
  await query(
    source.name,
    `DELETE FROM project WHERE id = '${old.id}'; DELETE FROM blob WHERE sha256 IN ('${old.file}', '${old.document}')`,
  );
  const second = await createBackup(settings, day(2));
  expect(second.copied).toBe(0);
  // Alle älter als 30 Tage, aber erst drei Stück.
  expect((await createBackup(settings, day(100))).removed).toBe(0);
  expect(await checkBackup(first.file, settings)).toMatchObject({ damaged: 0 });
  const contents = () => filesIn(path.join(settings.BACKUP_FOLDER, 'inhalte')).length;
  const before = contents();
  const last = await createBackup(settings, day(101));
  expect(last.removed).toBe(1);
  // Zeichnung und Datei des gelöschten Projekts sind nun auch aus der Sicherung verschwunden.
  expect(contents()).toBe(before - 2);
  for (const { file } of [second, last]) {
    expect(await checkBackup(file, settings)).toMatchObject({ damaged: 0 });
  }
}, 60_000);

it('die Befehle sichern, prüfen und stellen wieder her, ohne Geheimnisse auszugeben', async () => {
  const settings = settingsFor();
  const run = (env: object, ...args: string[]) =>
    new Promise<{ code: number | null; output: string }>((resolve, reject) => {
      const child = spawn(process.execPath, ['--import', 'tsx', 'src/cli.ts', ...args], {
        cwd: path.join(import.meta.dirname, '..'),
        env: { PATH: process.env.PATH, ...env },
      });
      let output = '';
      child.stdout.on('data', (chunk) => (output += chunk));
      child.stderr.on('data', (chunk) => (output += chunk));
      child.on('error', reject).on('close', (code) => resolve({ code, output }));
    });
  const env = { ...settings, BACKUP_KEEP_DAYS: '30' };
  const backup = await run(env, 'sichern');
  expect(backup.output).toContain('Gesichert: ');
  const file = /^Gesichert: (.+)$/m.exec(backup.output)![1]!;
  const check = await run(env, 'sicherung-pruefen', file);
  expect(check.output).toMatch(/^Stand vom \S+: \d+ Datensätze, \d+ Inhalte\./);
  const target = await emptyTarget(settings);
  const restored = await run(target.settings, 'wiederherstellen', file);
  expect([backup.code, check.code, restored.code]).toEqual([0, 0, 0]);
  const failed = await run({ ...env, BACKUP_KEY: 'zu kurz' }, 'sichern');
  expect(failed.code).toBe(1);
  expect(failed.output).toContain('BACKUP_KEY: braucht 64 Hexziffern');
  for (const { output } of [backup, check, restored, failed]) {
    for (const secret of [...SECRETS, settings.BACKUP_KEY, settings.AUTH_SECRET, 'zu kurz']) {
      expect(output).not.toContain(secret);
    }
  }
}, 60_000);
