import type { Client, ClientData } from '@interior-studio/core';
import type { ClientFields, ClientRecord, ProjectSummary } from '@interior-studio/io';
import type { Place } from './places';

type Key = Exclude<keyof ClientFields, 'address'> | keyof ClientFields['address'];

export const FIELD_LABELS: Record<Key, string> = {
  kind: 'Art',
  name: 'Name',
  company: 'Firma',
  street: 'Straße und Hausnummer',
  zip: 'Postleitzahl',
  city: 'Ort',
  country: 'Land',
  email: 'E-Mail-Adresse',
  phone: 'Telefon',
  notes: 'Notiz',
};
export const KIND_LABELS: Record<ClientFields['kind'], string> = {
  private: 'Privat',
  business: 'Geschäftlich',
};
const KEYS = Object.keys(FIELD_LABELS) as Key[];

export const EMPTY_FIELDS: ClientFields = {
  kind: 'private',
  name: '',
  company: '',
  address: { street: '', zip: '', city: '', country: '' },
  email: '',
  phone: '',
  notes: '',
};

const flat = ({ address, ...fields }: ClientFields): Record<Key, string> => ({
  ...fields,
  ...address,
});

/** Wie ein Wert in der Oberfläche heißt. */
export function shownValue(fields: ClientFields, key: Key): string {
  return key === 'kind' ? KIND_LABELS[fields.kind] : flat(fields)[key];
}

/** Die Felder, in denen sich zwei Fassungen unterscheiden. */
export function differences(a: ClientFields, b: ClientFields): Key[] {
  const [left, right] = [flat(a), flat(b)];
  return KEYS.filter((key) => left[key] !== right[key]);
}

/** Die Kopie im Projekt in derselben Form wie ein Eintrag im Verzeichnis. */
export function fieldsOf(client: Client): ClientFields {
  const { kind = 'private', name, company = '', email = '', phone = '', notes = '' } = client;
  const { street, zip, city, country } = client.address;
  return { kind, name, company, address: { street, zip, city, country }, email, phone, notes };
}

/** Die Kopie für das Projekt samt Herkunft. Leere Angaben fehlen darin. */
export function copyFor(fields: ClientFields, place: Place, id: string): ClientData {
  const { kind, name, address, company, email, phone, notes } = fields;
  return {
    kind,
    name,
    address,
    ...(company && { company }),
    ...(email && { email }),
    ...(phone && { phone }),
    ...(notes && { notes }),
    ...(place.orgId === undefined
      ? { deviceClientId: id }
      : { orgId: place.orgId, orgClientId: id }),
  };
}

type Source = Pick<Client, 'orgId' | 'orgClientId' | 'deviceClientId'>;

export const sourceIdOf = (client: Source): string | undefined =>
  client.orgClientId ?? client.deviceClientId;

/** Stammt dieser Kunde eines Projekts aus diesem Verzeichnis? */
export const isFrom = (client: Source, place: Place): boolean =>
  sourceIdOf(client) !== undefined && client.orgId === place.orgId;

export const projectsOf = (
  projects: readonly ProjectSummary[],
  place: Place,
  id: string,
): ProjectSummary[] =>
  projects.filter(
    ({ client }) => client !== undefined && isFrom(client, place) && sourceIdOf(client) === id,
  );

const collator = new Intl.Collator('de', { numeric: true, sensitivity: 'base' });
const plain = (text: string) => text.toLocaleLowerCase('de');

/** Alle Wörter der Suche müssen vorkommen, in welchem Feld auch immer. */
export function findClients(records: readonly ClientRecord[], search: string): ClientRecord[] {
  const words = plain(search).split(/\s+/).filter(Boolean);
  return records
    .filter(({ fields }) => {
      const { name, company, email, phone, address } = fields;
      const content = plain([name, company, email, phone, address.street, address.city].join(' '));
      return words.every((word) => content.includes(word));
    })
    .sort((a, b) => collator.compare(a.fields.name, b.fields.name));
}

/** „Beispiel GmbH, Musterstadt“: unterscheidet Kunden mit gleichem Namen. */
export const clientHint = ({ company, address }: ClientFields): string =>
  [company, address.city].filter(Boolean).join(', ');

/** Alles, was über einen Kunden gespeichert ist, etwa für eine Auskunft. */
export function clientReport(
  record: ClientRecord,
  place: Place,
  projects: readonly ProjectSummary[],
): string {
  const { fields } = record;
  return JSON.stringify(
    {
      Kundenverzeichnis: place.label,
      ...Object.fromEntries(KEYS.map((key) => [FIELD_LABELS[key], shownValue(fields, key)])),
      Archiviert: record.archived ? 'ja' : 'nein',
      Angelegt: record.createdAt,
      Geändert: record.updatedAt,
      'Projekte auf diesem Gerät': projects.map(({ number, title }) => `${number} ${title}`),
    },
    null,
    2,
  );
}
