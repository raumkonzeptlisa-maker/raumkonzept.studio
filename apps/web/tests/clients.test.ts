import type { Client } from '@interior-studio/core';
import type { ClientRecord, ClientRegister } from '@interior-studio/io';
import { expect, it } from 'vitest';
import { parseRoute } from '../src/app/route';
import {
  clientReport,
  copyFor,
  differences,
  EMPTY_FIELDS,
  fieldsOf,
  findClients,
  projectsOf,
} from '../src/modules/clients/client-fields';
import type { Place } from '../src/modules/clients/places';

const FIELDS = {
  ...EMPTY_FIELDS,
  name: 'Kim Beispiel',
  address: { street: 'Musterweg 7', zip: '12345', city: 'Köln', country: '' },
  phone: '0123',
};
const register = {} as ClientRegister;
const rights = { register, canEdit: true, canDelete: true };
const device: Place = { id: 'geraet', label: 'Auf diesem Gerät', ...rights };
const studio: Place = { id: 'S', orgId: 'S', label: 'Studio Süd', ...rights };
const record = (id: string, fields = FIELDS): ClientRecord => ({
  id,
  version: 1,
  archived: false,
  createdAt: '2027-01-01T09:00:00.000Z',
  updatedAt: '2027-01-01T09:00:00.000Z',
  fields,
});

it('die Kopie im Projekt weicht direkt nach der Übernahme nicht ab', () => {
  for (const place of [device, studio]) {
    const copy = copyFor(FIELDS, place, 'K');
    expect(copy).not.toHaveProperty('email');
    expect(differences(fieldsOf(copy as Client), FIELDS)).toEqual([]);
  }
  const address = { ...FIELDS.address, city: 'Bonn' };
  expect(differences({ ...FIELDS, address, phone: '9' }, FIELDS).sort()).toEqual(['city', 'phone']);
});

it('verwechselt Gerät und Studio nicht, auch bei gleicher Kennung', () => {
  const project = (number: string, place?: Place) => ({
    id: number,
    number,
    title: '',
    status: 'draft' as const,
    updatedAt: '',
    ...(place && { client: copyFor(FIELDS, place, 'K') }),
  });
  const projects = [project('1', device), project('2', studio), project('3')];
  expect(projectsOf(projects, device, 'K').map(({ id }) => id)).toEqual(['1']);
  expect(projectsOf(projects, studio, 'K').map(({ id }) => id)).toEqual(['2']);
  expect(projectsOf(projects, device, 'X')).toEqual([]);
});

it('findet Kunden über mehrere Felder und sortiert deutsch', () => {
  const clients = [
    record('1'),
    record('2', { ...FIELDS, name: 'Änne', company: 'Nord AG' }),
    record('3', { ...FIELDS, name: 'Zoe' }),
  ];
  expect(findClients(clients, '').map(({ id }) => id)).toEqual(['2', '1', '3']);
  expect(findClients(clients, 'KÖLN nord').map(({ id }) => id)).toEqual(['2']);
  expect(findClients(clients, 'gibtsnicht')).toEqual([]);
});

it('die Auskunft enthält alle Angaben', () => {
  const report = JSON.parse(clientReport(record('K', { ...FIELDS, notes: 'Hund' }), device, []));
  expect(Object.values(report)).toEqual(
    expect.arrayContaining(['Kim Beispiel', 'Musterweg 7', '12345', 'Köln', '0123', 'Hund']),
  );
});

it('liest die Adressen der Kundenseite', () => {
  expect(parseRoute('#/kunden')).toMatchObject({ page: 'clients' });
  expect(parseRoute('#/kunden/geraet/neu')).toEqual({
    page: 'clients',
    place: 'geraet',
    client: 'neu',
  });
  expect(parseRoute('#/projekt/a/b')).toEqual({ page: 'dashboard' });
  expect(parseRoute('#/projekt/a')).toEqual({ page: 'project', id: 'a' });
});
