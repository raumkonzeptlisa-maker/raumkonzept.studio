import { clientFieldsSchema } from '@interior-studio/contracts';
import { newId, type Client, type ClientData } from '@interior-studio/core';
import type { ClientFields, ClientRecord } from '@interior-studio/io';
import { useState } from 'react';
import { clientHref } from '@/app/route';
import { attempt } from '@/app/texts';
import {
  clientHint,
  copyFor,
  differences,
  EMPTY_FIELDS,
  FIELD_LABELS,
  fieldsOf,
  findClients,
  isFrom,
  KIND_LABELS,
  sourceIdOf,
} from '@/modules/clients/client-fields';
import { ClientForm } from '@/modules/clients/ClientForm';
import {
  isConflict,
  registerFailure,
  useClients,
  usePlaces,
  type Place,
} from '@/modules/clients/places';
import { Button } from '@/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/ui/dialog';
import { Field } from '@/ui/field';
import { Input } from '@/ui/input';
import { NativeSelect, NativeSelectOption } from '@/ui/native-select';
import { projectOf, useOpenProject } from './project-context';

/** Mehr Treffer zeigt die Auswahl nicht auf einmal. */
const SHOWN = 8;

export function ClientPanel() {
  const { session, document, store } = useOpenProject();
  const places = usePlaces(store.clients);
  const [choosing, setChoosing] = useState(false);
  const { clientId } = projectOf(document);
  const client = clientId === undefined ? undefined : document.entities.clients[clientId];

  if (client && !choosing) {
    return <ProjectClient client={client} places={places} onChoose={() => setChoosing(true)} />;
  }
  if (!session.editable) {
    return <p className="p-4 text-muted-foreground">Diesem Projekt ist kein Kunde zugeordnet.</p>;
  }
  return (
    <ChooseClient
      places={places}
      onDone={() => setChoosing(false)}
      onCancel={client && (() => setChoosing(false))}
    />
  );
}

interface ProjectClientProps {
  client: Client;
  places: Place[];
  onChoose: () => void;
}

function ProjectClient({ client, places, onChoose }: ProjectClientProps) {
  const { session } = useOpenProject();
  const [error, setError] = useState<string>();
  const place = places.find((candidate) => isFrom(client, candidate));
  const { records, failure, refresh } = useClients(place);
  const sourceId = sourceIdOf(client);
  const record = records?.find(({ id }) => id === sourceId);
  const fields = fieldsOf(client);
  const disabled = !session.editable;

  const set = (data: ClientData) =>
    setError(attempt(() => session.execute({ type: 'setClient', id: client.id, client: data })));

  /** Übernimmt einen Kunden, der nur im Projekt steht, in ein eigenes Verzeichnis. */
  const adopt = async (target: Place) => {
    setError(undefined);
    const checked = clientFieldsSchema.safeParse(fields);
    if (!checked.success) {
      const names = checked.error.issues.map(({ path }) => String(path.at(-1)));
      const labels = names.map((name) => FIELD_LABELS[name as keyof typeof FIELD_LABELS] ?? name);
      setError(`Diese Angaben passen nicht ins Verzeichnis: ${[...new Set(labels)].join(', ')}.`);
      return;
    }
    // Mit derselben Kennung erkennen auch andere Projekte desselben Kunden den neuen Eintrag.
    const id = sourceId ?? newId();
    try {
      await target.register.create(id, checked.data);
    } catch (problem) {
      // Schon da, etwa aus einem zweiten Fenster. Dann genügt die Verknüpfung.
      if (!isConflict(problem)) return setError(registerFailure(problem));
    }
    set(copyFor(checked.data, target, id));
    await refresh();
  };

  const changed = record ? differences(fields, record.fields) : [];
  const foreign = !place || (records !== undefined && !record);
  const { street, zip, city, country } = fields.address;
  const lines: [string, string][] = [
    ['Art', KIND_LABELS[fields.kind]],
    ['Firma', fields.company],
    [
      'Anschrift',
      [street, [zip, city].filter(Boolean).join(' '), country].filter(Boolean).join(', '),
    ],
    ['E-Mail-Adresse', fields.email],
    ['Telefon', fields.phone],
    ['Notiz', fields.notes],
  ];

  return (
    <div className="grid content-start gap-4 p-4">
      <div>
        <p className="text-base font-medium wrap-anywhere">{fields.name}</p>
        <p className="text-xs text-muted-foreground">
          {foreign ? 'Nur in diesem Projekt gespeichert' : `Kundenverzeichnis: ${place.label}`}
          {record?.archived && ' · dort archiviert'}
        </p>
      </div>

      {record && changed.length > 0 && (
        <div role="status" className="grid justify-items-start gap-2 rounded-md border p-3">
          <p>
            Im Kundenverzeichnis steht etwas anderes:{' '}
            {changed.map((key) => FIELD_LABELS[key]).join(', ')}.
          </p>
          <Button
            size="sm"
            disabled={disabled}
            onClick={() => place && set(copyFor(record.fields, place, record.id))}
          >
            Aus dem Verzeichnis übernehmen
          </Button>
        </div>
      )}
      {foreign && (
        <div className="grid justify-items-start gap-2 rounded-md border p-3">
          <p>Dieser Kunde steht in keinem Verzeichnis, das hier gerade offen ist.</p>
          {places
            .filter(({ canEdit }) => canEdit)
            .map((target) => (
              <Button
                key={target.id}
                size="sm"
                variant="outline"
                disabled={disabled}
                onClick={() => void adopt(target)}
              >
                Ins Verzeichnis übernehmen: {target.label}
              </Button>
            ))}
        </div>
      )}
      {failure !== undefined && !records && (
        <p className="text-muted-foreground">
          Kein Vergleich mit dem Kundenverzeichnis möglich: {failure}
        </p>
      )}

      <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1">
        {lines
          .filter(([, value]) => value)
          .map(([label, value]) => (
            <div key={label} className="col-span-2 grid grid-cols-subgrid">
              <dt className="text-muted-foreground">{label}</dt>
              <dd className="whitespace-pre-wrap wrap-anywhere">{value}</dd>
            </div>
          ))}
      </dl>
      {error !== undefined && (
        <p role="alert" className="text-destructive">
          {error}
        </p>
      )}
      <div className="flex flex-wrap gap-2">
        {record && place && (
          <Button asChild size="sm" variant="outline">
            <a href={clientHref(place.id, record.id)}>Im Kundenverzeichnis öffnen</a>
          </Button>
        )}
        <Button size="sm" variant="outline" disabled={disabled} onClick={onChoose}>
          Anderen Kunden wählen
        </Button>
        <Button
          size="sm"
          variant="outline"
          disabled={disabled}
          onClick={() => setError(attempt(() => session.execute({ type: 'removeClient' })))}
        >
          Aus dem Projekt entfernen
        </Button>
      </div>
    </div>
  );
}

interface ChooseProps {
  places: Place[];
  onDone: () => void;
  onCancel: (() => void) | undefined;
}

function ChooseClient({ places, onDone, onCancel }: ChooseProps) {
  const { session } = useOpenProject();
  const [placeId, setPlaceId] = useState(places[0]?.id);
  const [search, setSearch] = useState('');
  const [creating, setCreating] = useState(false);
  const [error, setError] = useState<string>();
  const place = places.find(({ id }) => id === placeId) ?? places[0];
  const { records, failure } = useClients(place);

  const open = (records ?? []).filter(({ archived }) => !archived);
  const found = findClients(open, search);

  const choose = (target: Place, id: string, fields: ClientFields) => {
    const problem = attempt(() =>
      session.execute({ type: 'setClient', id: newId(), client: copyFor(fields, target, id) }),
    );
    setError(problem);
    if (problem === undefined) onDone();
  };

  if (!place) return null;
  return (
    <div className="grid content-start gap-4 p-4">
      {places.length > 1 ? (
        <Field label="Kundenverzeichnis">
          {(control) => (
            <NativeSelect
              {...control}
              value={place.id}
              onChange={(event) => setPlaceId(event.target.value)}
            >
              {places.map(({ id, label }) => (
                <NativeSelectOption key={id} value={id}>
                  {label}
                </NativeSelectOption>
              ))}
            </NativeSelect>
          )}
        </Field>
      ) : (
        <p className="text-xs text-muted-foreground">Kundenverzeichnis: {place.label}</p>
      )}
      {failure !== undefined && <p role="alert">{failure}</p>}
      {records !== undefined && open.length === 0 && (
        <p className="text-muted-foreground">Noch keine Kunden in diesem Verzeichnis.</p>
      )}
      {open.length > 0 && (
        <>
          <Field label="Kunde suchen">
            {(control) => (
              <Input
                {...control}
                type="search"
                autoComplete="off"
                value={search}
                onChange={(event) => setSearch(event.target.value)}
              />
            )}
          </Field>
          <ul className="grid gap-1" aria-label="Kunden zur Auswahl">
            {found.slice(0, SHOWN).map((record) => (
              <li key={record.id}>
                <ChoiceButton
                  record={record}
                  onClick={() => choose(place, record.id, record.fields)}
                />
              </li>
            ))}
          </ul>
          {found.length === 0 && <p className="text-muted-foreground">Kein Kunde passt.</p>}
          {found.length > SHOWN && (
            <p className="text-xs text-muted-foreground">
              {found.length - SHOWN} weitere. Die Suche grenzt sie ein.
            </p>
          )}
        </>
      )}
      {error !== undefined && (
        <p role="alert" className="text-destructive">
          {error}
        </p>
      )}
      <div className="flex flex-wrap gap-2">
        {place.canEdit && (
          <Button size="sm" variant="outline" onClick={() => setCreating(true)}>
            Neuen Kunden anlegen
          </Button>
        )}
        {onCancel && (
          <Button size="sm" variant="ghost" onClick={onCancel}>
            Abbrechen
          </Button>
        )}
      </div>
      <Dialog open={creating} onOpenChange={setCreating}>
        <DialogContent className="max-h-[90vh] max-w-2xl overflow-auto">
          <DialogHeader>
            <DialogTitle>Kunde anlegen</DialogTitle>
            <DialogDescription>
              Kommt ins Kundenverzeichnis ({place.label}) und in dieses Projekt.
            </DialogDescription>
          </DialogHeader>
          <ClientForm
            fields={EMPTY_FIELDS}
            submitLabel="Kunde anlegen"
            onSubmit={async (fields) => {
              const id = newId();
              await place.register.create(id, fields);
              setCreating(false);
              choose(place, id, fields);
            }}
          />
        </DialogContent>
      </Dialog>
    </div>
  );
}

function ChoiceButton({ record, onClick }: { record: ClientRecord; onClick: () => void }) {
  const hint = clientHint(record.fields);
  return (
    <Button
      variant="ghost"
      className="h-auto w-full justify-start py-1.5 text-left whitespace-normal"
      onClick={onClick}
    >
      <span className="wrap-anywhere">
        {record.fields.name}
        {hint && <span className="text-muted-foreground"> ({hint})</span>}
      </span>
    </Button>
  );
}
