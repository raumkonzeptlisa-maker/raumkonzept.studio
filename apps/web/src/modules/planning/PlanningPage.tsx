import type { ProjectStore } from '@interior-studio/io';
import { PlusIcon } from 'lucide-react';
import { useEffect, useId, useState } from 'react';
import { useAccount } from '@/app/account';
import { Header } from '@/app/Header';
import { MainNav } from '@/app/MainNav';
import { PRODUCT_NAME } from '@/app/product';
import { planningHref, SIGN_IN_HREF } from '@/app/route';
import { DEVICE } from '@/app/studios';
import { Button } from '@/ui/button';
import { NativeSelect, NativeSelectOption } from '@/ui/native-select';
import { Notice } from '@/ui/notice';
import { agenda, localDay, type Item, type Section } from './agenda';
import { EntryDialog } from './EntryDialog';
import { EntryList } from './EntryList';
import { usePlanning, usePlanningPlaces, type Planning } from './places';

interface Props {
  store: ProjectStore;
  /** Kennung eines Studios, sonst dieses Gerät. */
  place: string | undefined;
}

/** Einträge archivierter Projekte ruhen, bis das Projekt zurückkommt. */
function itemsOf({ tasks, appointments, links }: Planning): Item[] {
  const resting = new Set(links.filter(({ archived }) => archived).map(({ id }) => id));
  return [
    ...tasks.map((entry) => ({ kind: 'task' as const, entry })),
    ...appointments.map((entry) => ({ kind: 'appointment' as const, entry })),
  ].filter(({ entry }) => !resting.has(entry.fields.projectId));
}

export function PlanningPage({ store, place: placeId = DEVICE }: Props) {
  const account = useAccount();
  const places = usePlanningPlaces(store);
  const place = places.find(({ id }) => id === placeId);
  const { data: planning, failure, refresh } = usePlanning(place);
  const [closed, setClosed] = useState(false);
  const [mine, setMine] = useState(false);
  const [open, setOpen] = useState<{ kind: Item['kind']; item?: Item }>();
  const [notice, setNotice] = useState<{ kind: 'info' | 'error'; text: string }>();
  useEffect(() => {
    document.title = `Planung – ${PRODUCT_NAME}`;
  }, []);

  const today = localDay(new Date());
  const all = planning ? itemsOf(planning) : [];
  const own = all.filter(
    ({ kind, entry }) => kind === 'appointment' || entry.fields.assigneeId === place?.userId,
  );
  const sections = agenda(mine && place?.orgId !== undefined ? own : all, today, closed);

  return (
    <div className="flex h-full flex-col">
      <Header>
        <h1 className="text-base font-semibold tracking-[0.14em]">{PRODUCT_NAME}</h1>
        <MainNav current="planning" />
        {planning && (
          <>
            {place?.canEditAppointments && (
              <Button size="sm" variant="outline" onClick={() => setOpen({ kind: 'appointment' })}>
                <PlusIcon /> Termin anlegen
              </Button>
            )}
            <Button size="sm" onClick={() => setOpen({ kind: 'task' })}>
              <PlusIcon /> Aufgabe anlegen
            </Button>
          </>
        )}
      </Header>
      {notice && (
        <Notice kind={notice.kind} onClose={() => setNotice(undefined)}>
          {notice.text}
        </Notice>
      )}
      {failure !== undefined && <Notice kind="error">{failure}</Notice>}
      <main className="min-h-0 flex-1 overflow-auto">
        <div className="mx-auto grid max-w-5xl gap-5 px-6 py-8">
          {!place && account.status !== 'loading' && (
            <div className="grid justify-items-start gap-4">
              <p role="alert">Diese Planung gehört zu einem Studio und ist nicht offen.</p>
              <div className="flex flex-wrap gap-3">
                {account.status === 'signed-out' && (
                  <Button asChild>
                    <a href={SIGN_IN_HREF}>Anmelden</a>
                  </Button>
                )}
                <Button asChild variant="outline">
                  <a href={planningHref()}>Planung auf diesem Gerät</a>
                </Button>
              </div>
            </div>
          )}
          {place && (
            <div className="flex flex-wrap items-center gap-3">
              <h2 className="flex-1 text-xl font-semibold">Planung</h2>
              {/* Ohne Konto gibt es nur einen Ort. Er steht trotzdem immer dabei. */}
              {places.length > 1 ? (
                <NativeSelect
                  aria-label="Ort der Planung"
                  value={place.id}
                  onChange={(event) => (window.location.hash = planningHref(event.target.value))}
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
              {place.orgId !== undefined && (
                <NativeSelect
                  aria-label="Nach Zuständigkeit filtern"
                  value={String(mine)}
                  onChange={(event) => setMine(event.target.value === 'true')}
                >
                  <NativeSelectOption value="false">Alle Aufgaben</NativeSelectOption>
                  <NativeSelectOption value="true">Meine Aufgaben</NativeSelectOption>
                </NativeSelect>
              )}
              <NativeSelect
                aria-label="Nach Stand filtern"
                value={String(closed)}
                onChange={(event) => setClosed(event.target.value === 'true')}
              >
                <NativeSelectOption value="false">Offen und anstehend</NativeSelectOption>
                <NativeSelectOption value="true">Erledigt und vergangen</NativeSelectOption>
              </NativeSelect>
            </div>
          )}
          {planning && sections.length === 0 && (
            <p className="max-w-prose text-base text-muted-foreground">
              {all.length === 0
                ? 'Noch keine Aufgaben und Termine.'
                : 'Hier steht gerade nichts an.'}
            </p>
          )}
          {place &&
            planning &&
            sections.map((section) => (
              <AgendaSection key={section.title} section={section}>
                <EntryList
                  {...{ place, planning, today, refresh }}
                  items={section.items}
                  label={section.title}
                  showLink
                  onOpen={(item) => setOpen({ kind: item.kind, item })}
                  onNotice={setNotice}
                />
              </AgendaSection>
            ))}
        </div>
      </main>
      {open && place && planning && (
        <EntryDialog
          {...{ place, planning, refresh }}
          kind={open.kind}
          item={open.item}
          onClose={(text) => {
            setOpen(undefined);
            setNotice(text === undefined ? undefined : { kind: 'info', text });
          }}
        />
      )}
    </div>
  );
}

function AgendaSection({ section, children }: { section: Section; children: React.ReactNode }) {
  const id = useId();
  return (
    <section aria-labelledby={id} className="grid gap-2">
      <h3 id={id} className="text-base font-semibold">
        {section.title}
      </h3>
      {children}
    </section>
  );
}
