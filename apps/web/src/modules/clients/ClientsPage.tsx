import { newId } from '@interior-studio/core';
import type { ProjectStore, ProjectSummary } from '@interior-studio/io';
import { PlusIcon } from 'lucide-react';
import { useCallback, useEffect, useState } from 'react';
import { useAccount } from '@/app/account';
import { Header } from '@/app/Header';
import { MainNav } from '@/app/MainNav';
import { PRODUCT_NAME } from '@/app/product';
import { clientHref, clientsHref, replaceRouteFrom, SIGN_IN_HREF } from '@/app/route';
import { DEVICE } from '@/app/studios';
import { API_ERRORS } from '@/app/texts';
import { Button } from '@/ui/button';
import { Input } from '@/ui/input';
import { NativeSelect, NativeSelectOption } from '@/ui/native-select';
import { Notice } from '@/ui/notice';
import { EMPTY_FIELDS, findClients, projectsOf } from './client-fields';
import { ClientDetail } from './ClientDetail';
import { ClientForm } from './ClientForm';
import { useClients, usePlaces, type Place } from './places';

const NEW = 'neu';

interface Props {
  store: ProjectStore;
  /** Kennung des Verzeichnisses, sonst dieses Gerät. */
  place: string | undefined;
  /** Kennung eines Kunden oder „neu“. */
  client: string | undefined;
}

export function ClientsPage({ store, place: placeId = DEVICE, client }: Props) {
  const account = useAccount();
  const places = usePlaces(store.clients);
  const place = places.find(({ id }) => id === placeId);
  const { records, failure, refresh } = useClients(place);
  const [projects, setProjects] = useState<ProjectSummary[]>([]);
  const [notice, setNotice] = useState<string>();

  const refreshProjects = useCallback(async () => setProjects(await store.list()), [store]);
  useEffect(() => {
    document.title = `Kunden – ${PRODUCT_NAME}`;
    const update = () => void refreshProjects().catch(() => undefined);
    update();
    window.addEventListener('focus', update);
    return () => window.removeEventListener('focus', update);
  }, [refreshProjects]);

  const refreshAll = async () => {
    await refreshProjects();
    return refresh();
  };
  const selected = records?.find(({ id }) => id === client);

  const content = () => {
    if (!place) {
      if (account.status === 'loading') return null;
      return (
        <div className="grid justify-items-start gap-4">
          <p role="alert">Dieses Kundenverzeichnis gehört zu einem Studio und ist nicht offen.</p>
          <div className="flex flex-wrap gap-3">
            {account.status === 'signed-out' && (
              <Button asChild>
                <a href={SIGN_IN_HREF}>Anmelden</a>
              </Button>
            )}
            <Button asChild variant="outline">
              <a href={clientsHref()}>Kunden auf diesem Gerät</a>
            </Button>
          </div>
        </div>
      );
    }
    if (client === undefined) return <ClientList {...{ place, places, records, projects }} />;
    if (client === NEW && place.canEdit) {
      return (
        <>
          <h2 className="text-xl font-semibold">Kunde anlegen</h2>
          <p className="text-muted-foreground">Kundenverzeichnis: {place.label}</p>
          <ClientForm
            fields={EMPTY_FIELDS}
            submitLabel="Kunde anlegen"
            onSubmit={async (fields) => {
              const id = newId();
              await place.register.create(id, fields);
              await refresh();
              replaceRouteFrom(clientHref(place.id, NEW), clientHref(place.id, id));
            }}
            extra={
              <Button asChild variant="ghost">
                <a href={clientsHref(place.id)}>Abbrechen</a>
              </Button>
            }
          />
        </>
      );
    }
    if (!records) return null;
    if (!selected) return <p role="alert">{API_ERRORS['not-found']}</p>;
    return (
      <ClientDetail
        key={selected.id}
        store={store}
        place={place}
        record={selected}
        projects={projectsOf(projects, place, selected.id)}
        refresh={refreshAll}
        onDeleted={(text) => {
          setNotice(text);
          replaceRouteFrom(clientHref(place.id, selected.id), clientsHref(place.id));
        }}
      />
    );
  };

  return (
    <div className="flex h-full flex-col">
      <Header>
        <h1 className="text-base font-semibold tracking-[0.14em]">{PRODUCT_NAME}</h1>
        <MainNav current="clients" />
        {place?.canEdit && client === undefined && (
          <Button asChild size="sm">
            <a href={clientHref(place.id, NEW)}>
              <PlusIcon /> Kunde anlegen
            </a>
          </Button>
        )}
      </Header>
      {notice !== undefined && (
        <Notice kind="info" onClose={() => setNotice(undefined)}>
          {notice}
        </Notice>
      )}
      {failure !== undefined && <Notice kind="error">{failure}</Notice>}
      <main className="min-h-0 flex-1 overflow-auto">
        <div className="mx-auto grid max-w-5xl gap-5 px-6 py-8">{content()}</div>
      </main>
    </div>
  );
}

interface ListProps {
  place: Place;
  places: Place[];
  records: ReturnType<typeof useClients>['records'];
  projects: ProjectSummary[];
}

function ClientList({ place, places, records, projects }: ListProps) {
  const [search, setSearch] = useState('');
  const [archived, setArchived] = useState(false);
  const visible = findClients(records ?? [], search).filter(
    (record) => record.archived === archived,
  );
  return (
    <>
      <div className="flex flex-wrap items-center gap-3">
        <h2 className="flex-1 text-xl font-semibold">Kunden</h2>
        {/* Ohne Konto gibt es nur einen Ort. Er steht trotzdem immer dabei. */}
        {places.length > 1 ? (
          <NativeSelect
            aria-label="Kundenverzeichnis"
            value={place.id}
            onChange={(event) => (window.location.hash = clientsHref(event.target.value))}
          >
            {places.map(({ id, label }) => (
              <NativeSelectOption key={id} value={id}>
                {label}
              </NativeSelectOption>
            ))}
          </NativeSelect>
        ) : (
          <span className="text-muted-foreground">{place.label}</span>
        )}
        {records !== undefined && records.length > 0 && (
          <>
            <Input
              type="search"
              aria-label="Kunden suchen"
              placeholder="Name, Firma, Ort oder Telefon"
              className="w-60"
              value={search}
              onChange={(event) => setSearch(event.target.value)}
            />
            <NativeSelect
              aria-label="Archivierte anzeigen"
              value={String(archived)}
              onChange={(event) => setArchived(event.target.value === 'true')}
            >
              <NativeSelectOption value="false">Ohne archivierte</NativeSelectOption>
              <NativeSelectOption value="true">Nur archivierte</NativeSelectOption>
            </NativeSelect>
          </>
        )}
      </div>
      {records?.length === 0 && (
        <p className="max-w-prose text-base text-muted-foreground">
          Noch keine Kunden in diesem Verzeichnis.
        </p>
      )}
      {records !== undefined && records.length > 0 && visible.length === 0 && (
        <p className="text-base text-muted-foreground">Kein Kunde passt zu Suche und Filter.</p>
      )}
      {place.orgId === undefined && (
        <p className="max-w-prose text-xs text-muted-foreground">
          Dieses Verzeichnis liegt nur auf diesem Gerät und hat noch keine eigene Sicherung. Die
          Kunden der Projekte stecken in den exportierten .istudio-Dateien.
        </p>
      )}
      {visible.length > 0 && (
        <table className="w-full text-left">
          <thead className="border-b text-xs text-muted-foreground">
            <tr>
              <th className="py-2 font-medium">Name</th>
              <th className="font-medium">Firma</th>
              <th className="font-medium">Ort</th>
              <th className="w-44 font-medium">Projekte auf diesem Gerät</th>
            </tr>
          </thead>
          <tbody className="divide-y">
            {visible.map(({ id, fields }) => (
              <tr key={id} className="hover:bg-muted/60">
                <td className="py-2 pr-4 wrap-anywhere">
                  <a
                    href={clientHref(place.id, id)}
                    className="rounded-sm text-base font-medium outline-none hover:underline focus-visible:ring-2 focus-visible:ring-ring"
                  >
                    {fields.name}
                  </a>
                </td>
                <td className="pr-4 text-muted-foreground wrap-anywhere">{fields.company}</td>
                <td className="pr-4 text-muted-foreground wrap-anywhere">{fields.address.city}</td>
                <td className="text-muted-foreground tabular-nums">
                  {projectsOf(projects, place, id).length}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </>
  );
}
