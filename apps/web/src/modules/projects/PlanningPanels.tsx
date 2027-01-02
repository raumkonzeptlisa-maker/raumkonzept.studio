import { PlusIcon } from 'lucide-react';
import { useState } from 'react';
import { agenda, localDay, type Item } from '@/modules/planning/agenda';
import { EntryDialog } from '@/modules/planning/EntryDialog';
import { EntryList } from '@/modules/planning/EntryList';
import { usePlanning, usePlanningPlaces } from '@/modules/planning/places';
import { Button } from '@/ui/button';
import { useOpenProject } from './project-context';

export const TasksPanel = () => (
  <EntriesPanel kind="task" label="Aufgaben" add="Aufgabe anlegen" empty="Noch keine Aufgaben." />
);
export const AppointmentsPanel = () => (
  <EntriesPanel
    kind="appointment"
    label="Termine"
    add="Termin anlegen"
    empty="Noch keine Termine."
  />
);

interface Props {
  kind: Item['kind'];
  label: string;
  add: string;
  empty: string;
}

/** Aufgaben oder Termine dieses Projekts, auf diesem Gerät oder im Studio. */
function EntriesPanel({ kind, label, add, empty }: Props) {
  const { store, document, studio } = useOpenProject();
  const { projectId } = document;
  const places = usePlanningPlaces(store);
  const place = studio ? places.find(({ id }) => id === studio.orgId) : places[0];
  const { data: planning, failure, refresh } = usePlanning(place);
  const [open, setOpen] = useState<{ item?: Item }>();
  const [notice, setNotice] = useState<{ kind: 'info' | 'error'; text: string }>();

  if (!place || !planning) {
    if (place && failure === undefined) return null;
    return (
      <p className="p-4 text-muted-foreground">
        {failure !== undefined && `${failure} `}
        {studio && `${label} dieses Projekts liegen im Studio und brauchen eine Verbindung.`}
      </p>
    );
  }
  const today = localDay(new Date());
  const entries =
    kind === 'task'
      ? planning.tasks.map((entry) => ({ kind: 'task' as const, entry }))
      : planning.appointments.map((entry) => ({ kind: 'appointment' as const, entry }));
  const own = entries.filter(({ entry }) => entry.fields.projectId === projectId);
  const list = (closed: boolean) => {
    const items = agenda(own, today, closed).flatMap((section) => section.items);
    if (items.length === 0) return null;
    return (
      <EntryList
        {...{ items, place, planning, today, refresh }}
        label={closed ? `${label}, erledigt und vergangen` : label}
        showLink={false}
        onOpen={(item) => setOpen({ item })}
        onNotice={setNotice}
      />
    );
  };
  const past = list(true);

  return (
    <div className="grid content-start gap-3 p-4">
      {own.length === 0 && <p className="text-muted-foreground">{empty}</p>}
      {list(false)}
      {past && (
        <details>
          <summary className="min-h-6 cursor-pointer text-muted-foreground">
            Erledigt und vergangen
          </summary>
          <div className="pt-2">{past}</div>
        </details>
      )}
      {notice && (
        <p
          role={notice.kind === 'error' ? 'alert' : 'status'}
          className={notice.kind === 'error' ? 'text-destructive' : 'text-muted-foreground'}
        >
          {notice.text}
        </p>
      )}
      {(kind === 'task' || place.canEditAppointments) && (
        <Button
          variant="outline"
          size="sm"
          className="justify-self-start"
          onClick={() => setOpen({})}
        >
          <PlusIcon /> {add}
        </Button>
      )}
      {open && (
        <EntryDialog
          {...{ place, planning, kind, projectId, refresh }}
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
