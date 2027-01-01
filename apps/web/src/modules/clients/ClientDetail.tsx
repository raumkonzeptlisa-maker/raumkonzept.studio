import { safeFileName, type ClientRecord, type ProjectStore } from '@interior-studio/io';
import type { ClientFields, ProjectSummary } from '@interior-studio/io';
import { ChevronLeftIcon } from 'lucide-react';
import { useState } from 'react';
import { formatDateTime } from '@/app/format';
import { clientsHref, projectHref } from '@/app/route';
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
  const [asking, setAsking] = useState(false);
  if (!edited && base.version !== record.version) setBase(record);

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
              new TextEncoder().encode(clientReport(record, place, projects)),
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
          <Button variant="destructive" onClick={() => setAsking(true)}>
            Endgültig löschen …
          </Button>
        )}
      </div>
      {asking && (
        <DeleteDialog
          name={name}
          projects={projects}
          onClose={() => setAsking(false)}
          onConfirm={(alsoCopies) =>
            perform(async () => {
              // Zuerst die Kopien: Scheitert eine, ist der Kunde noch da und alles wiederholbar.
              if (alsoCopies) {
                for (const project of projects) {
                  await removeClientFromProject(store, project.id, id);
                }
              }
              await place.register.remove(id, record.version);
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

interface DeleteProps {
  name: string;
  projects: ProjectSummary[];
  onClose: () => void;
  onConfirm: (alsoCopies: boolean) => Promise<void>;
}

function DeleteDialog({ name, projects, onClose, onConfirm }: DeleteProps) {
  const [alsoCopies, setAlsoCopies] = useState(false);
  return (
    <AlertDialog open onOpenChange={(open) => !open && onClose()}>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>„{name}“ endgültig löschen?</AlertDialogTitle>
          <AlertDialogDescription>
            Das lässt sich nicht rückgängig machen. Kopien in exportierten Dateien und in Projekten
            auf anderen Geräten kann die App nicht erreichen.
          </AlertDialogDescription>
        </AlertDialogHeader>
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
