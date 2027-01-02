import type { ProjectDocument } from '@interior-studio/core';
import { strToU8, unzipSync, zipSync, type Zippable } from 'fflate';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import golden from '../../../tests/fixtures/projekt-v1.json';
import {
  containerFileName,
  FILE_LIMITS,
  readContainer,
  sha256Hex,
  writeContainer,
  type Attachments,
} from '../src/index';
import { attach } from './helpers';

/** Die Datei aus Phase 1 kennt noch keine Räume. Ergänzt wird nur die leere Liste. */
const opened = {
  ...golden,
  entities: {
    ...golden.entities,
    rooms: {},
    walls: {},
    openings: {},
    dimensions: {},
    definitions: {},
    views: {},
    materials: {},
    lights: {},
    products: {},
    boards: {},
    presentations: {},
    underlays: {},
  },
};

const document = golden as unknown as ProjectDocument;
const info = { appVersion: '0.1.0', savedAt: '2027-01-01T10:00:00.000Z' };
const write = async (attachments?: Attachments) =>
  new Uint8Array(await (await writeContainer(document, info, attachments)).arrayBuffer());
const read = (bytes: Uint8Array) => readContainer(new Blob([bytes as Uint8Array<ArrayBuffer>]));

/** Baut eine gültige Datei nach und verändert sie gezielt. */
async function tampered(change: (files: Zippable, manifest: Record<string, unknown>) => void) {
  const files: Zippable = unzipSync(await write());
  const manifest = JSON.parse(new TextDecoder().decode(files['manifest.json'] as Uint8Array));
  change(files, manifest);
  if (files['manifest.json']) files['manifest.json'] = strToU8(JSON.stringify(manifest));
  return read(zipSync(files));
}

describe('.istudio', () => {
  it('gibt das Projekt unverändert zurück, auch unbekannte Felder', async () => {
    const result = await read(await write());
    expect(result).toMatchObject({ status: 'ok', ignored: [] });
    expect(result.status === 'ok' && result.document).toEqual(opened);
  });

  it('ist ein ZIP mit lesbarem JSON und passendem Manifest', async () => {
    const files = unzipSync(await write());
    expect(Object.keys(files).sort()).toEqual(['document.json', 'manifest.json']);
    const text = new TextDecoder().decode(files['document.json']);
    expect(text).toContain('\n  "projectId"');
    expect(JSON.parse(new TextDecoder().decode(files['manifest.json']))).toMatchObject({
      format: 'istudio',
      formatVersion: 1,
      schemaVersion: 1,
      projectId: golden.projectId,
      revision: 7,
      appVersion: '0.1.0',
      documentHash: `sha256:${await sha256Hex(strToU8(text) as Uint8Array<ArrayBuffer>)}`,
    });
  });

  it.each([
    ['../boese.txt'],
    ['a/../../boese.txt'],
    ['/etc/boese'],
    ['C:/boese'],
    ['..\\boese.txt'],
  ])('weist den Pfad „%s“ ab', async (path) => {
    expect(await tampered((files) => (files[path] = strToU8('x')))).toEqual({
      status: 'unsafe-path',
    });
  });

  it('weist ein Dokument mit falscher Prüfsumme ab', async () => {
    const result = await tampered((files) => (files['document.json'] = strToU8('{}')));
    expect(result).toEqual({ status: 'damaged' });
  });

  it('weist ab, wenn das Dokument fehlt oder zu einem anderen Projekt gehört', async () => {
    expect(await tampered((files) => delete files['document.json'])).toEqual({ status: 'damaged' });
    expect(await tampered((_, manifest) => (manifest.projectId = 'x'))).toEqual({
      status: 'damaged',
    });
  });

  it('weist ein neueres Dateiformat und ein neueres Schema ab', async () => {
    expect(await tampered((_, manifest) => (manifest.formatVersion = 2))).toEqual({
      status: 'too-new',
      version: 2,
    });
    const content = strToU8(JSON.stringify({ ...golden, schemaVersion: 999 }));
    const hash = `sha256:${await sha256Hex(content as Uint8Array<ArrayBuffer>)}`;
    const result = await tampered((files, manifest) => {
      files['document.json'] = content;
      manifest.documentHash = hash;
    });
    expect(result).toEqual({ status: 'too-new', version: 999 });
  });

  it('nennt die Fehler eines beschädigten Dokuments', async () => {
    const content = strToU8(JSON.stringify({ ...golden, settings: null }));
    const hash = `sha256:${await sha256Hex(content as Uint8Array<ArrayBuffer>)}`;
    const result = await tampered((files, manifest) => {
      files['document.json'] = content;
      manifest.documentHash = hash;
    });
    expect(result).toMatchObject({ status: 'invalid', problems: [{ path: 'settings' }] });
  });

  it('nennt Bestandteile, die es nicht übernimmt', async () => {
    const result = await tampered((files) => (files['blobs/ab/abc.glb'] = strToU8('x')));
    expect(result).toMatchObject({ status: 'ok', ignored: ['blobs/ab/abc.glb'] });
  });

  it('packt eine ZIP-Bombe nicht aus', async () => {
    const bomb = zipSync({ 'document.json': new Uint8Array(129 * 2 ** 20) }, { level: 1 });
    expect(bomb.length).toBeLessThan(2 ** 20);
    const begin = performance.now();
    expect(await read(bomb)).toEqual({ status: 'too-large' });
    expect(performance.now() - begin).toBeLessThan(500);
    // Die Zeit braucht das Bauen der Testdatei, nicht das Ablehnen.
  }, 60_000);

  it('weist fremde und abgeschnittene Dateien ohne Absturz ab', async () => {
    const bytes = await write();
    for (const raw of [new Uint8Array(), strToU8('kein ZIP'), bytes.slice(0, bytes.length / 2)]) {
      expect(await read(raw)).toEqual({ status: 'not-istudio' });
    }
    expect(await read(zipSync({ 'bild.png': strToU8('x') }))).toEqual({
      status: 'not-istudio',
    });
  });

  it('übersteht jede einzelne verfälschte Stelle ohne Absturz und ohne falsches Ergebnis', async () => {
    const bytes = await write();
    for (let i = 0; i < bytes.length; i += 3) {
      const copy = bytes.slice();
      copy[i]! ^= 0xff;
      const result = await read(copy);
      if (result.status === 'ok') expect(result.document).toEqual(opened);
    }
  });

  it.each([
    ['2027-001', 'Küche', '2027-001 Küche.istudio'],
    ['1/2', 'A: "B"?', '1-2 A- -B--.istudio'],
    ['1', 'Ende...', '1 Ende.istudio'],
    ['1', 'x'.repeat(200), `1 ${'x'.repeat(98)}.istudio`],
  ])('bildet aus „%s“ und „%s“ einen gültigen Dateinamen', (number, title, expected) => {
    expect(containerFileName(number, title)).toBe(expected);
  });
});

describe('.istudio mit Aufgaben, Terminen und Dateien', () => {
  const project = golden.projectId;
  const sample = async () =>
    attach(project, [
      ['Foto.jpg', strToU8('Foto')],
      ['Kopie von Foto.jpg', strToU8('Foto')],
      ['leer.txt', new Uint8Array()],
      ['Küche.pdf', crypto.getRandomValues(new Uint8Array(50_000))],
    ]);

  /** Ändert die Liste und rechnet die Prüfsumme neu, wie es eine böswillige Datei täte. */
  async function forged(
    change: (
      planning: { version: number } & Omit<Attachments, 'contents'>,
      files: Zippable,
    ) => void,
  ) {
    const files: Zippable = unzipSync(await write(await sample()));
    const parse = (name: string) => JSON.parse(new TextDecoder().decode(files[name] as Uint8Array));
    const [planning, manifest] = [parse('planning.json'), parse('manifest.json')];
    change(planning, files);
    const content = strToU8(JSON.stringify(planning)) as Uint8Array<ArrayBuffer>;
    files['planning.json'] = content;
    manifest.planningHash = `sha256:${await sha256Hex(content)}`;
    files['manifest.json'] = strToU8(JSON.stringify(manifest));
    return read(zipSync(files, { level: 0 }));
  }

  it('gibt alles bytegleich zurück und legt gleiche Inhalte nur einmal ab', async () => {
    const before = await sample();
    const bytes = await write(before);
    const result = await read(bytes);
    if (result.status !== 'ok') throw new Error(result.status);
    const { contents, ...lists } = result.attachments;
    expect(lists).toEqual({
      records: [],
      tasks: before.tasks,
      appointments: before.appointments,
      files: before.files,
    });
    expect(result.ignored).toEqual([]);
    expect(contents.size).toBe(3);
    for (const { sha256, size } of before.files) {
      const content = new Uint8Array(await contents.get(sha256)!.arrayBuffer());
      expect(content.length).toBe(size);
      expect(await sha256Hex(content)).toBe(sha256);
    }
  });

  it.skipIf(process.platform === 'win32')(
    'ist auch für andere Programme ein gültiges ZIP',
    async () => {
      const folder = mkdtempSync(path.join(tmpdir(), 'istudio-'));
      try {
        const file = path.join(folder, 'x.istudio');
        writeFileSync(file, await write(await sample()));
        expect(execFileSync('unzip', ['-t', file], { encoding: 'utf8' })).toContain('No errors');
      } finally {
        rmSync(folder, { recursive: true });
      }
    },
  );

  it.each([
    [
      'ein fremdes Projekt',
      (p) => (p.tasks[0]!.fields.projectId = '01a2d385-9ccb-74e8-b7c8-d6b2605cd24d'),
    ],
    ['eine doppelte Kennung', (p) => p.tasks.push(p.tasks[0]!)],
    ['ein Programm', (p) => (p.files[0]!.name = 'Foto.exe')],
    ['einen falschen Fingerabdruck', (_, files) => (files[blob(files)] = strToU8('Fot0'))],
    ['eine falsche Größe', (p) => (p.files[0]!.size = 3)],
    ['einen fehlenden Inhalt', (_, files) => delete files[blob(files)]],
    ['ein unbekanntes Feld', (p) => Object.assign(p.tasks[0]!.fields, { x: 1 })],
  ] satisfies [string, Parameters<typeof forged>[0]][])('weist %s ab', async (_name, change) => {
    expect(await forged(change)).toEqual({ status: 'damaged' });
  });

  it('weist eine neuere Fassung und zu große Mengen ab', async () => {
    expect(await forged((p) => (p.version = 3))).toEqual({ status: 'too-new', version: 3 });
    const many = await forged((p) => {
      const { file, project: limit } = FILE_LIMITS;
      p.files = Array.from({ length: limit / file + 1 }, (_, index) => ({
        ...p.files[0]!,
        id: p.files[0]!.id.replace(/..$/, String(index).padStart(2, '0')),
        sha256: String(index).padStart(64, '0'),
        size: file,
      }));
    });
    expect(many).toEqual({ status: 'too-large' });
  });

  it('bricht beim Schreiben ab, wenn ein Inhalt fehlt oder nicht stimmt', async () => {
    const before = await sample();
    await expect(write({ ...before, contents: new Map() })).rejects.toThrow('fehlt');
    const wrong = new Map([...before.contents.keys()].map((hash) => [hash, new Blob(['x'])]));
    await expect(write({ ...before, contents: wrong })).rejects.toThrow('Selbsttest');
  });

  const blob = (files: Zippable) =>
    Object.keys(files).find(
      (name) => name.startsWith('blobs/') && (files[name] as Uint8Array).length === 4,
    )!;
});
