import type { ProjectDocument } from '@interior-studio/core';
import { strToU8, unzipSync, zipSync, type Zippable } from 'fflate';
import { describe, expect, it } from 'vitest';
import golden from '../../../tests/fixtures/projekt-v1.json';
import { containerFileName, readContainer, sha256Hex, writeContainer } from '../src/index';

/** Die Datei aus Phase 1 kennt noch keine Räume. Ergänzt wird nur die leere Liste. */
const opened = { ...golden, entities: { ...golden.entities, rooms: {} } };

const document = golden as unknown as ProjectDocument;
const info = { appVersion: '0.1.0', savedAt: '2027-01-01T10:00:00.000Z' };
const write = () => writeContainer(document, info);

/** Baut eine gültige Datei nach und verändert sie gezielt. */
async function tampered(change: (files: Zippable, manifest: Record<string, unknown>) => void) {
  const files: Zippable = unzipSync(await write());
  const manifest = JSON.parse(new TextDecoder().decode(files['manifest.json'] as Uint8Array));
  change(files, manifest);
  if (files['manifest.json']) files['manifest.json'] = strToU8(JSON.stringify(manifest));
  return readContainer(zipSync(files));
}

describe('.istudio', () => {
  it('gibt das Projekt unverändert zurück, auch unbekannte Felder', async () => {
    const result = await readContainer(await write());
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
    expect(await readContainer(bomb)).toEqual({ status: 'too-large' });
    expect(performance.now() - begin).toBeLessThan(500);
    // Die Zeit braucht das Bauen der Testdatei, nicht das Ablehnen.
  }, 60_000);

  it('weist fremde und abgeschnittene Dateien ohne Absturz ab', async () => {
    const bytes = await write();
    for (const raw of [new Uint8Array(), strToU8('kein ZIP'), bytes.slice(0, bytes.length / 2)]) {
      expect(await readContainer(raw)).toEqual({ status: 'not-istudio' });
    }
    expect(await readContainer(zipSync({ 'bild.png': strToU8('x') }))).toEqual({
      status: 'not-istudio',
    });
  });

  it('übersteht jede einzelne verfälschte Stelle ohne Absturz und ohne falsches Ergebnis', async () => {
    const bytes = await write();
    for (let i = 0; i < bytes.length; i += 3) {
      const copy = bytes.slice();
      copy[i]! ^= 0xff;
      const result = await readContainer(copy);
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
