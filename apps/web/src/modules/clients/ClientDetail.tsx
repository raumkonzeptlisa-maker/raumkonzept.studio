import { safeFileName, type ClientRecord, type ProjectStore } from '@interior-studio/io';
import type { ClientFields, ProjectSummary } from '@interior-studio/io';
import { ChevronLeftIcon } from 'lucide-react';
import { useState } from 'react';
import { formatDateTime } from '@/app/format';
import { clientsHref, projectHref } from '@/app/route';
import { describeAttachments } from '@/app/texts';
import { studioPlanning } from '@/modules/planning/places';
import { sync } from '@/modules/studio/actions';
import { studioProjects } from '@/modules/studio/remote';
import { useStudios } from '@/app/studios';
import { removeClientFromProject } from '@/modules/projects/project-actions';
import { saveFile } from '@/platform/files';
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '@/ui/alert-dialog';
import { Button } from '@/ui/button';
import { Notice } from '@/ui/notice';
import { clientReport, differences, FIELD_LABELS, shownValue } from './client-fields';
import { ClientForm } from './ClientForm';
import { isConflict, registerFailure, type Place } from './places';

interface Props {
  store: ProjectStore;
  place: Place;
  record: ClientRecord;
  projects: ProjectSummary[];
  /** Liest Verzeichnis und Projekte neu und liefert die Kunden. */
  refresh: () => Promise<ClientRecord[] | undefined>;
  onDeleted: (text: string) => void;
}

export function ClientDetail({ store, place, record, projects, refresh, onDeleted }: Props) {
  // Die Fassung, auf der das Formular beruht. Solange jemand tippt, tauscht sie niemand aus.
  const [base, setBase] = useState(record);
  const [edited, setEdited] = useState(false);
  const [notice, setNotice] = useState<{ kind: 'info' | 'error'; text: string }>();
  /** Was vom Kunden im Studio bleibt, sobald die Rückfrage offen ist. */
  const [asking, setAsking] = useState<Remaining>();
  if (!edited && base.version !== record.version) setBase(record);

  const studios = useStudios();
  const { id } = record;
  const name = record.fields.name;

  const save = async (fields: ClientFields) => {
    setNotice(undefined);
    try {
      await place.register.update(id, base.version, fields);
    } catch (error) {
      if (!isConflict(error)) throw error;
      const latest = (await refresh())?.find((entry) => entry.id === id);
      if (!latest) throw error;
      // Der neue Stand erscheint im Formular. Die eigene Eingabe geht dabei nicht verloren.
      const own = differences(fields, base.fields);
      const unsaved = differences(fields, latest.fields)
        .filter((key) => own.includes(key))
        .map((key) => `${FIELD_LABELS[key]} „${shownValue(fields, key)}“`);
      setBase(latest);
      setEdited(false);
      setNotice({
        kind: 'error',
        text: `${registerFailure(error)} Hier steht jetzt der neue Stand. Nicht gespeichert wurde: ${unsaved.join(', ') || 'nichts'}.`,
      });
      return;
    }
    setEdited(false);
    await refresh();
    setNotice({
      kind: 'info',
      text: 'Gespeichert. Projekte mit diesem Kunden weisen auf die Änderung hin.',
    });
  };

  const perform = async (action: () => Promise<string>) => {
    setNotice(undefined);
    try {
      setNotice({ kind: 'info', text: await action() });
    } catch (error) {
      setNotice({ kind: 'error', text: registerFailure(error) });
    }
    await refresh();
  };
  const setArchived = (archived: boolean) =>
    void perform(async () => {
      await place.register.setArchived(id, record.version, archived);
      return archived ? `„${name}“ wurde archiviert.` : `„${name}“ wurde wiederhergestellt.`;
    });

  const ask = async () => {
    setNotice(undefined);
    try {
      setAsking(await remainingInStudio(place, id, new Set(projects.map((entry) => entry.id))));
    } catch (error) {
      setNotice({ kind: 'error', text: registerFailure(error) });
    }
  };

  return (
    <>
      <div className="grid justify-items-start gap-1">
        <Button asChild variant="ghost" size="sm" className="-ml-2">
          <a href={clientsHref(place.id)}>
            <ChevronLeftIcon /> Alle Kunden
          </a>
        </Button>
        <h2 className="text-xl font-semibold wrap-anywhere">{name}</h2>
        <p className="text-muted-foreground">
          Kundenverzeichnis: {place.label}
          {record.archived && ' · Archiviert'} · Geändert {formatDateTime(record.updatedAt)}
        </p>
      </div>
      {notice && (
        <Notice kind={notice.kind} onClose={() => setNotice(undefined)}>
          {notice.text}
        </Notice>
      )}
      <ClientForm
        key={base.version}
        fields={base.fields}
        submitLabel="Speichern"
        readOnly={!place.canEdit}
        onEdit={() => setEdited(true)}
        onSubmit={save}
      />

      <section className="grid gap-2" aria-labelledby="client-projects">
        <h3 id="client-projects" className="text-base font-semibold">
          Projekte auf diesem Gerät
        </h3>
        {projects.length === 0 ? (
          <p className="text-muted-foreground">
            Keine. Im Projekt lässt sich der Kunde im Panel „Kunde“ zuordnen.
          </p>
        ) : (
          <ul className="grid gap-1">
            {projects.map((project) => (
              <li key={project.id}>
                <a href={projectHref(project.id)} className="underline underline-offset-4">
                  {project.number} {project.title}
                </a>
              </li>
            ))}
          </ul>
        )}
      </section>

      <div className="flex flex-wrap gap-3">
        <Button
          variant="outline"
          onClick={() =>
            void saveFile(
              safeFileName(name, '.json'),
              new Blob([clientReport(record, place, projects)]),
            ).catch((error: unknown) => setNotice({ kind: 'error', text: registerFailure(error) }))
          }
        >
          Daten als Datei ausgeben
        </Button>
        {place.canEdit && (
          <Button variant="outline" onClick={() => setArchived(!record.archived)}>
            {record.archived ? 'Wiederherstellen' : 'Archivieren'}
          </Button>
        )}
        {place.canDelete && record.archived && (
          <Button variant="destructive" onClick={() => void ask()}>
            Endgültig löschen …
          </Button>
        )}
      </div>
      {asking && (
        <DeleteDialog
          name={name}
          projects={projects}
          remaining={asking}
          onClose={() => setAsking(undefined)}
          onConfirm={(alsoCopies) =>
            perform(async () => {
              // Zuerst die Kopien: Scheitert eine, ist der Kunde noch da und alles wiederholbar.
              if (alsoCopies) {
                for (const project of projects) {
                  await removeClientFromProject(store, project.id, id);
                }
              }
              await place.register.remove(id, record.version);
              // Erst mit dem neuen Stand vergisst das Studio auch die früheren mit dieser Kopie.
              for (const project of alsoCopies ? projects : []) {
                const home = studios.find(({ orgId }) => orgId === project.studio?.orgId);
                if (home) await sync(store, project.id, home).catch(() => undefined);
              }
              const text = `„${name}“ wurde endgültig gelöscht.`;
              onDeleted(text);
              return text;
            })
          }
        />
      )}
    </>
  );
}

interface Remaining {
  entries: string;
  /** Projekte im Studio mit einer Kopie des Kunden, die nicht auf diesem Gerät liegen. */
  projects: { id: string; number: string; title: string }[];
}

/** Was im Studio noch auf diesen Kunden verweist. */
async function remainingInStudio(
  { orgId }: Place,
  clientId: string,
  onDevice: ReadonlySet<string>,
): Promise<Remaining> {
  if (orgId === undefined) return { entries: '', projects: [] };
  const { tasks, appointments } = studioPlanning(orgId);
  const own = ({ fields }: { fields: { clientId: string } }) => fields.clientId === clientId;
  const [allTasks, allAppointments, all] = await Promise.all([
    tasks.list(),
    appointments.list(),
    studioProjects(orgId),
  ]);
  return {
    entries: describeAttachments({
      tasks: allTasks.filter(own),
      appointments: allAppointments.filter(own),
    }),
    projects: all.filter(
      ({ id, client }) =>
        client?.orgId === orgId && client.orgClientId === clientId && !onDevice.has(id),
    ),
  };
}

interface DeleteProps {
  name: string;
  projects: ProjectSummary[];
  remaining: Remaining;
  onClose: () => void;
  onConfirm: (alsoCopies: boolean) => Promise<void>;
}

function DeleteDialog({ name, projects, remaining, onClose, onConfirm }: DeleteProps) {
  const [alsoCopies, setAlsoCopies] = useState(false);
  return (
    <AlertDialog open onOpenChange={(open) => !open && onClose()}>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>„{name}“ endgültig löschen?</AlertDialogTitle>
          <AlertDialogDescription>
            Das lässt sich nicht rückgängig machen. Kopien in exportierten Dateien und in Projekten
            auf anderen Geräten kann die App nicht erreichen. Was in Aufgaben, Terminen, Notizen und
            Dateien steht, prüft sie nicht.
          </AlertDialogDescription>
        </AlertDialogHeader>
        {remaining.projects.length > 0 && (
          <p>
            Diese Projekte im Studio enthalten noch eine Kopie der Kundendaten und liegen nicht auf
            diesem Gerät: {remaining.projects.map((p) => `${p.number} ${p.title}`).join(', ')}. Wer
            sie öffnet, kann den Kunden dort entfernen.
          </p>
        )}
        {remaining.entries !== '' && (
          <p>
            Im Studio bleiben ohne diesen Kunden bestehen: {remaining.entries}. Darin kann noch
            Persönliches stehen.
          </p>
        )}
        {projects.length > 0 && (
          <div className="grid gap-2">
            <p>Diese Projekte auf diesem Gerät enthalten noch eine Kopie der Kundendaten:</p>
            <ul className="max-h-40 list-disc overflow-auto pl-5">
              {projects.map(({ id, number, title }) => (
                <li key={id}>
                  {number} {title}
                </li>
              ))}
            </ul>
            <label className="flex items-center gap-2">
              <input
                type="checkbox"
                className="size-6 accent-primary"
                checked={alsoCopies}
                onChange={(event) => setAlsoCopies(event.target.checked)}
              />
              Kopie auch aus diesen Projekten entfernen
            </label>
          </div>
        )}
        <AlertDialogFooter>
          <AlertDialogCancel>Abbrechen</AlertDialogCancel>
          <AlertDialogAction variant="destructive" onClick={() => void onConfirm(alsoCopies)}>
            Endgültig löschen
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}
