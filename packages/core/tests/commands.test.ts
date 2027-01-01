import { describe, expect, it } from 'vitest';
import { CommandError, redo, undo, validateDocument, type Command } from '../src/index';
import {
  addLevel,
  AT,
  HASH,
  LATER,
  LEVEL,
  placeSofa,
  PRODUCT,
  PROJECT,
  run,
  SOFA,
  start,
  uid,
} from './helpers';

const ready = () => run(start(), addLevel, placeSofa);

describe('Befehle', () => {
  it('ein neues Dokument ist gültig', () => {
    expect(validateDocument(start().document)).toEqual([]);
  });

  it('ändert nur genannte Projektfelder und setzt den Zeitpunkt', () => {
    const { document } = run(start(), { type: 'updateProject', changes: { title: 'Neu' } });
    expect(document.entities.projects[PROJECT]).toMatchObject({
      title: 'Neu',
      number: '2027-001',
      createdAt: AT,
      updatedAt: LATER,
    });
  });

  it('entfernt freiwillige Felder mit null', () => {
    const set = run(start(), { type: 'updateProject', changes: { notes: 'Hallo' } });
    const cleared = run(set, { type: 'updateProject', changes: { notes: null } });
    expect(cleared.document.entities.projects[PROJECT]).not.toHaveProperty('notes');
  });

  it('platziert ein Produkt mit fester Revision und hält sie im Katalogausschnitt fest', () => {
    const { document } = ready();
    expect(document.entities.placements[SOFA]).toMatchObject({
      ref: { id: PRODUCT, rev: 1 },
      transform: { position: [1000, 500, 0], rotation: 0 },
    });
    expect(document.catalogPins).toEqual([{ kind: 'product', id: PRODUCT, rev: 1, hash: HASH }]);
    expect(validateDocument(document)).toEqual([]);
  });

  it('hält dieselbe Revision auch bei zwei Möbeln nur einmal fest', () => {
    const { document } = run(ready(), { ...placeSofa, id: uid(4) } as Command);
    expect(Object.keys(document.entities.placements)).toHaveLength(2);
    expect(document.catalogPins).toHaveLength(1);
  });

  it('dreht ein Möbel, ohne es zu verschieben', () => {
    const { document } = run(ready(), {
      type: 'updatePlacement',
      id: SOFA,
      changes: { rotation: 90 },
    });
    expect(document.entities.placements[SOFA]?.transform).toEqual({
      position: [1000, 500, 0],
      rotation: 90,
    });
  });

  it.each<[string, Command, string]>([
    ['doppelte Kennung', addLevel, 'exists'],
    ['unbekanntes Objekt', { type: 'removePlacement', id: uid(99) }, 'not-found'],
    ['geerbter Name statt Kennung', { type: 'removePlacement', id: 'toString' }, 'not-found'],
    ['benutztes Geschoss löschen', { type: 'removeLevel', id: LEVEL }, 'in-use'],
    [
      'Geschoss fehlt',
      { ...placeSofa, id: uid(5), levelId: uid(98) } as Command,
      'missing-reference',
    ],
    ['leerer Titel', { type: 'updateProject', changes: { title: '' } }, 'invalid'],
    ['Höhe 0', { type: 'updateLevel', id: LEVEL, changes: { height: 0 } }, 'invalid'],
    ['Maß NaN', { type: 'updateLevel', id: LEVEL, changes: { elevation: NaN } }, 'invalid'],
    ['ungültige Kennung', { ...addLevel, id: 'eg' } as Command, 'invalid'],
    [
      'ungültige Prüfsumme',
      { ...placeSofa, id: uid(6), product: { id: uid(101), rev: 1 }, hash: 'x' } as Command,
      'invalid',
    ],
    [
      'gleiche Revision, anderer Inhalt',
      { ...placeSofa, id: uid(7), hash: `sha256:${'b'.repeat(64)}` } as Command,
      'hash-conflict',
    ],
  ])('lehnt ab: %s', (_name, command, code) => {
    const before = ready();
    const copy = structuredClone(before.document);
    let error: unknown;
    try {
      run(before, command);
    } catch (caught) {
      error = caught;
    }
    expect(error).toBeInstanceOf(CommandError);
    expect((error as CommandError).code).toBe(code);
    expect(before.document).toEqual(copy);
  });
});

describe('Rückgängig und Wiederholen', () => {
  it('nimmt Schritte zurück und stellt sie wieder her', () => {
    const empty = start();
    const full = run(empty, addLevel, placeSofa);
    const back = undo(undo(full));
    expect(back.document).toEqual(empty.document);
    expect(redo(redo(back)).document).toEqual(full.document);
  });

  it('bleibt am Anfang und am Ende des Verlaufs stehen', () => {
    const history = start();
    expect(undo(history)).toBe(history);
    expect(redo(history)).toBe(history);
  });

  it('verwirft zurückgenommene Schritte nach einer neuen Änderung', () => {
    const back = undo(run(start(), addLevel));
    const changed = run(back, { type: 'updateProject', changes: { title: 'Anders' } });
    expect(redo(changed)).toBe(changed);
  });

  it('erzeugt ohne echte Änderung keinen Schritt und behält das Wiederholen', () => {
    const back = undo(run(start(), addLevel, placeSofa));
    const same = run(
      back,
      { type: 'updateProject', changes: { title: 'Test', notes: null } },
      { type: 'updateLevel', id: LEVEL, changes: { height: 2500 } },
    );
    expect(same).toBe(back);
  });

  it('erkennt ein Verschieben an dieselbe Stelle als keine Änderung', () => {
    const history = ready();
    const command: Command = {
      type: 'updatePlacement',
      id: SOFA,
      changes: { position: [1000, 500, 0], config: {} },
    };
    expect(run(history, command)).toBe(history);
  });
});
