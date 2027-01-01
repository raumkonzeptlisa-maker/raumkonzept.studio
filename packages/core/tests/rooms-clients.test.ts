import { describe, expect, it } from 'vitest';
import { undo, validateDocument, withoutClients, type Command, type History } from '../src/index';
import {
  addLevel,
  addRoom,
  CLIENT,
  CLIENT_DATA,
  LATER,
  LEVEL,
  PROJECT,
  ROOM,
  run,
  setClient,
  start,
  uid,
} from './helpers';

const projectOf = ({ document }: History) => document.entities.projects[PROJECT];
const status = (value: 'draft' | 'offer' | 'ordered' | 'archived'): Command => ({
  type: 'updateProject',
  changes: { status: value },
});

describe('Räume', () => {
  const ready = () => run(start(), addLevel, addRoom);

  it('gehören zu einem vorhandenen Geschoss', () => {
    expect(ready().document.entities.rooms[ROOM]).toMatchObject({ levelId: LEVEL, name: 'Küche' });
    expect(validateDocument(ready().document)).toEqual([]);
    expect(() => run(start(), addRoom)).toThrow('missing-reference');
    expect(() =>
      run(ready(), { type: 'updateRoom', id: ROOM, changes: { levelId: uid(99) } }),
    ).toThrow('missing-reference');
  });

  it('halten ihr Geschoss fest', () => {
    const removeLevel: Command = { type: 'removeLevel', id: LEVEL };
    expect(() => run(ready(), removeLevel)).toThrow('in-use');
    const empty = run(ready(), { type: 'removeRoom', id: ROOM }, removeLevel);
    expect(empty.document.entities).toMatchObject({ rooms: {}, levels: {} });
  });

  it('bekommen und verlieren Nummer und Notiz', () => {
    const set = run(ready(), {
      type: 'updateRoom',
      id: ROOM,
      changes: { number: '0.01', notes: 'Altbau' },
    });
    expect(set.document.entities.rooms[ROOM]).toMatchObject({ number: '0.01', notes: 'Altbau' });
    const cleared = run(set, {
      type: 'updateRoom',
      id: ROOM,
      changes: { number: null, notes: null },
    });
    expect(cleared.document.entities.rooms[ROOM]).not.toHaveProperty('number');
    expect(undo(cleared).document).toEqual(set.document);
  });

  it('brauchen einen Namen', () => {
    expect(() => run(ready(), { type: 'updateRoom', id: ROOM, changes: { name: '' } })).toThrow(
      'invalid',
    );
  });
});

describe('Kunde im Projekt', () => {
  it('wird gesetzt, in einem Schritt zurückgenommen und entfernt', () => {
    const before = start();
    const set = run(before, setClient);
    expect(projectOf(set)?.clientId).toBe(CLIENT);
    expect(set.document.entities.clients[CLIENT]).toMatchObject(CLIENT_DATA);
    expect(validateDocument(set.document)).toEqual([]);
    expect(undo(set).document).toEqual(before.document);

    const removed = run(set, { type: 'removeClient' });
    expect(projectOf(removed)).not.toHaveProperty('clientId');
    expect(JSON.stringify(removed.document)).not.toContain('Kim');
    expect(undo(removed).document).toEqual(set.document);
    expect(run(removed, { type: 'removeClient' })).toBe(removed);
  });

  it('übernimmt eine neue Fassung und entfernt, was darin fehlt', () => {
    const set = run(start(), setClient);
    const rest = { ...CLIENT_DATA };
    delete rest.email;
    const next = run(set, { ...setClient, client: { ...rest, name: 'Kim Neu' } } as Command);
    expect(next.document.entities.clients[CLIENT]).toMatchObject({ name: 'Kim Neu' });
    expect(next.document.entities.clients[CLIENT]).not.toHaveProperty('email');
    expect(run(set, setClient)).toBe(set);
  });

  it('lässt von einem ersetzten Kunden nichts zurück', () => {
    const other: Command = {
      type: 'setClient',
      id: uid(6),
      client: { name: 'Robin', address: { street: '', zip: '', city: '', country: '' } },
    };
    const next = run(start(), setClient, other);
    expect(Object.keys(next.document.entities.clients)).toEqual([uid(6)]);
    expect(JSON.stringify(next.document)).not.toContain('Kim');
  });

  it('fehlt in der Fassung ohne Kundendaten vollständig, der Rest bleibt', () => {
    const { document } = run(start(), addLevel, addRoom, setClient);
    const stripped = withoutClients(document);
    expect(validateDocument(stripped)).toEqual([]);
    const text = JSON.stringify(stripped);
    for (const secret of ['Kim', 'Musterweg', '12345', 'Musterstadt', 'kim@', '0123', 'Klingel']) {
      expect(text).not.toContain(secret);
    }
    const before = run(start(), addLevel, addRoom).document;
    expect({ ...stripped.entities, projects: {} }).toEqual({ ...before.entities, projects: {} });
    expect(stripped.entities.projects[PROJECT]).toEqual({
      ...before.entities.projects[PROJECT],
      updatedAt: LATER,
    });
    expect(document.entities.clients).toHaveProperty(CLIENT);
  });
});

describe('Archiv', () => {
  it('merkt sich den Status davor und vergisst ihn beim Zurückholen', () => {
    const archived = run(start(), status('offer'), status('archived'));
    expect(projectOf(archived)).toMatchObject({
      status: 'archived',
      statusBeforeArchive: 'offer',
    });
    expect(run(archived, status('archived'))).toBe(archived);
    expect(projectOf(undo(archived))).not.toHaveProperty('statusBeforeArchive');
    const back = run(archived, status('offer'));
    expect(projectOf(back)?.status).toBe('offer');
    expect(projectOf(back)).not.toHaveProperty('statusBeforeArchive');
  });
});
