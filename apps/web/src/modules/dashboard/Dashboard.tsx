import type { Project, ProjectDocument } from '@interior-studio/core';
import {
  FILE_EXTENSION,
  type Attachments,
  type ProjectStore,
  type ProjectSummary,
} from '@interior-studio/io';
import { FolderOpenIcon, PlusIcon, SofaIcon } from 'lucide-react';
import { useCallback, useEffect, useRef, useState } from 'react';
import { ShareDialog, useShareTargets } from '@/modules/studio/ShareDialog';
import { download, sync } from '@/modules/studio/actions';
import { deleteStudioProject } from '@/modules/studio/remote';
import { formatDateTime } from '@/app/format';
import { openProject } from '@/app/route';
import { Header } from '@/app/Header';
import { MainNav } from '@/app/MainNav';
import { PRODUCT_NAME } from '@/app/product';
import {
  describeAttachments,
  describeFailure,
  restoredStatus,
  STATUS_LABELS,
  STATUSES,
} from '@/app/texts';
import {
  createSampleFlat,
  duplicateProject,
  exportProject,
  saveCopy,
  setStatus,
} from '@/modules/projects/project-actions';
import { readProjectFile } from '@/platform/files';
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
import { Input } from '@/ui/input';
import { NativeSelect, NativeSelectOption } from '@/ui/native-select';
import { Notice } from '@/ui/notice';
import { NewProjectDialog } from './NewProjectDialog';
import { visibleProjects, type Sorting, type SortKey, type StatusFilter } from './project-list';
import { ProjectTable, type RowAction } from './ProjectTable';
import { StorageHint } from './StorageHint';
import type { ProjectRow } from './rows';
import { useProjects } from './use-projects';

type Question =
  | { kind: 'new' }
  /** `attached` nennt, was mit dem gespeicherten Projekt verschwindet. */
  | { kind: 'delete'; project: ProjectRow; attached: string }
  | { kind: 'delete-studio' | 'share'; project: ProjectRow }
  | {
      kind: 'import';
      document: ProjectDocument;
      attachments: Attachments;
      existing: ProjectSummary;
      attached: string;
      remark: string;
    };

export function Dashboard({ store }: { store: ProjectStore }) {
  const { projects, studios, unreachable, failure, refresh } = useProjects(store);
  const canShare = useShareTargets().length > 0;
  const [search, setSearch] = useState('');
  const [status, setStatusFilter] = useState<StatusFilter>('active');
  const [sorting, setSorting] = useState<Sorting>({ key: 'updatedAt', descending: true });
  const [question, setQuestion] = useState<Question>();
  const [notice, setNotice] = useState<{ kind: 'info' | 'error'; text: string }>();
  const fileInput = useRef<HTMLInputElement>(null);

  /** Führt eine Aktion aus, zeigt ihr Ergebnis und liest die Liste neu. */
  const perform = useCallback(
    async (action: () => Promise<string | undefined | void>) => {
      setNotice(undefined);
      try {
        const text = await action();
        if (text) setNotice({ kind: 'info', text });
      } catch (error) {
        setNotice({ kind: 'error', text: error instanceof Error ? error.message : String(error) });
      }
      await refresh().catch(() => undefined);
    },
    [refresh],
  );

  useEffect(() => {
    document.title = PRODUCT_NAME;
  }, []);

  const importFile = (file: File) =>
    perform(async () => {
      const result = await readProjectFile(file);
      if (result.status !== 'ok') throw new Error(`${file.name}: ${describeFailure(result)}`);
      const { document, attachments, ignored } = result;
      const remark =
        ignored.length > 0
          ? ` Nicht übernommen, weil diese Programmversion sie nicht kennt: ${ignored.join(', ')}.`
          : '';
      const known = await store.list();
      const existing = known.find((project) => project.id === document.projectId);
      if (existing) {
        const attached = describeAttachments(await store.attachments(existing.id));
        setQuestion({ kind: 'import', document, attachments, existing, attached, remark });
        return undefined;
      }
      await store.create(document, attachments);
      const number = document.entities.projects[document.projectId]?.number;
      const double = known.some((project) => project.number === number)
        ? ` Die Projektnummer ${number} ist jetzt doppelt vergeben.`
        : '';
      return `${file.name} wurde importiert.${double}${remark}`;
    });

  /** Bringt die Änderung gleich ins Studio. Ohne Verbindung folgt sie beim nächsten Abgleich. */
  const changeStatus = async ({ id, home }: ProjectRow, next: Project['status']) => {
    await setStatus(store, id, next);
    if (home) await sync(store, id, home).catch(() => undefined);
  };

  const onAction = (action: RowAction, project: ProjectRow) => {
    const { id, title } = project;
    switch (action) {
      case 'duplicate':
        return void perform(
          async () => `„${title}“ wurde als ${await duplicateProject(store, id)} dupliziert.`,
        );
      case 'export':
        return void perform(async () => (await exportProject(store, id)).hint);
      case 'export-without-client':
        return void perform(
          async () => (await exportProject(store, id, { withoutClient: true })).hint,
        );
      case 'archive':
        return void perform(async () => {
          await changeStatus(project, 'archived');
          return `„${title}“ wurde archiviert.`;
        });
      case 'restore':
        return void perform(async () => {
          const status = restoredStatus(project);
          await changeStatus(project, status);
          return `„${title}“ wurde wiederhergestellt, Status: ${STATUS_LABELS[status]}.`;
        });
      case 'share':
      case 'delete-studio':
        return setQuestion({ kind: action, project });
      case 'download':
        return void perform(async () => {
          const found = await download(store, id, studios);
          if (!found) throw new Error(`„${title}“ gibt es im Studio nicht mehr.`);
          return `„${title}“ liegt jetzt auch auf diesem Gerät.`;
        });
      case 'delete':
        return void perform(async () => {
          // Auch ein beschädigtes Projekt muss sich löschen lassen.
          const attached = await store.attachments(id).then(describeAttachments, () => '');
          setQuestion({ kind: 'delete', project, attached });
        });
    }
  };

  const onSort = (key: SortKey) =>
    setSorting((current) => ({
      key,
      descending: current.key === key ? !current.descending : key === 'updatedAt',
    }));

  const close = () => setQuestion(undefined);
  const visible = visibleProjects(projects ?? [], { search, status, sorting });

  return (
    <div className="flex h-full flex-col">
      <Header>
        <h1 className="text-base font-semibold tracking-[0.14em]">{PRODUCT_NAME}</h1>
        <MainNav current="projects" />
        <Button variant="outline" size="sm" onClick={() => fileInput.current?.click()}>
          <FolderOpenIcon /> Importieren
        </Button>
        <input
          ref={fileInput}
          type="file"
          accept={FILE_EXTENSION}
          hidden
          data-testid="import-file"
          onChange={(event) => {
            const file = event.target.files?.[0];
            // Zurücksetzen, damit dieselbe Datei noch einmal gewählt werden kann.
            event.target.value = '';
            if (file) void importFile(file);
          }}
        />
        {/* Erst mit der Liste steht fest, welche Nummern schon vergeben sind. */}
        <Button
          size="sm"
          disabled={projects === undefined}
          onClick={() => setQuestion({ kind: 'new' })}
        >
          <PlusIcon /> Projekt anlegen
        </Button>
      </Header>

      {notice && (
        <Notice kind={notice.kind} onClose={() => setNotice(undefined)}>
          {notice.text}
        </Notice>
      )}

      {failure !== undefined && <Notice kind="error">{failure}</Notice>}
      {unreachable.length > 0 && (
        <Notice kind="info">
          Gerade nicht erreichbar: {unreachable.join(', ')}. Projekte auf diesem Gerät lassen sich
          weiter bearbeiten.
        </Notice>
      )}

      <main className="min-h-0 flex-1 overflow-auto">
        <div className="mx-auto grid max-w-6xl gap-5 px-6 py-8">
          <div className="flex flex-wrap items-center gap-3">
            <h2 className="flex-1 text-xl font-semibold">Projekte</h2>
            {projects !== undefined && (
              <Button
                variant="ghost"
                size="sm"
                title="Legt ein eingerichtetes Beispiel als eigenes Projekt an. Es lässt sich ändern und wieder löschen."
                onClick={() => void perform(async () => openProject(await createSampleFlat(store)))}
              >
                <SofaIcon /> Musterwohnung anlegen
              </Button>
            )}
            {projects !== undefined && projects.length > 0 && (
              <>
                <Input
                  type="search"
                  aria-label="Projekte suchen"
                  placeholder="Nummer, Titel, Kunde oder Status"
                  className="w-72"
                  value={search}
                  onChange={(event) => setSearch(event.target.value)}
                />
                <NativeSelect
                  aria-label="Nach Status filtern"
                  value={status}
                  onChange={(event) => setStatusFilter(event.target.value as StatusFilter)}
                >
                  <NativeSelectOption value="active">Ohne archivierte</NativeSelectOption>
                  <NativeSelectOption value="all">Alle</NativeSelectOption>
                  {STATUSES.map((value) => (
                    <NativeSelectOption key={value} value={value}>
                      {STATUS_LABELS[value]}
                    </NativeSelectOption>
                  ))}
                </NativeSelect>
              </>
            )}
          </div>

          {projects?.length === 0 && (
            <p className="max-w-prose text-base text-muted-foreground">
              Noch keine Projekte. Ein neues Projekt anlegen oder eine .istudio-Datei importieren.
            </p>
          )}
          {projects !== undefined && projects.length > 0 && visible.length === 0 && (
            <p className="text-base text-muted-foreground">
              Kein Projekt passt zu Suche und Filter.
            </p>
          )}
          {visible.length > 0 && (
            <ProjectTable
              projects={visible}
              sorting={sorting}
              onSort={onSort}
              onAction={onAction}
              canShare={canShare}
            />
          )}
        </div>
      </main>
      <StorageHint inStudio={studios.length > 0} />

      {question?.kind === 'new' && (
        <NewProjectDialog store={store} projects={projects ?? []} onClose={close} />
      )}
      {question?.kind === 'share' && (
        <ShareDialog
          store={store}
          project={question.project}
          onClose={(text) => {
            close();
            void perform(async () => text);
          }}
        />
      )}
      {question?.kind === 'delete-studio' && (
        <Confirm
          title={`„${question.project.title}“ für alle löschen?`}
          text={`Projekt ${question.project.number} wird in ${question.project.place} endgültig gelöscht, mit allen Dateien, Aufgaben, Terminen, der Kalkulation, allen Angeboten und früheren Ständen, und von diesem Gerät entfernt. Kopien auf anderen Geräten und in exportierten Dateien kann die App nicht erreichen. Das lässt sich nicht rückgängig machen.`}
          onClose={close}
        >
          <AlertDialogAction
            variant="destructive"
            onClick={() =>
              void perform(async () => {
                const { id, title, studio, remoteRevision } = question.project;
                if (!studio || remoteRevision === undefined) return undefined;
                await deleteStudioProject(studio.orgId, id, remoteRevision);
                await store.remove(id);
                return `„${title}“ wurde im Studio gelöscht.`;
              })
            }
          >
            Endgültig löschen
          </AlertDialogAction>
        </Confirm>
      )}
      {question?.kind === 'delete' && (
        <Confirm
          title={`„${question.project.title}“ ${question.project.studio ? 'von diesem Gerät entfernen' : 'löschen'}?`}
          text={removalText(question)}
          onClose={close}
        >
          <AlertDialogAction
            variant="destructive"
            onClick={() =>
              void perform(async () => {
                const { id, title, studio } = question.project;
                await store.remove(id);
                return `„${title}“ wurde ${studio ? 'von diesem Gerät entfernt' : 'gelöscht'}.`;
              })
            }
          >
            {question.project.studio ? 'Entfernen' : 'Endgültig löschen'}
          </AlertDialogAction>
        </Confirm>
      )}
      {question?.kind === 'import' && (
        <Confirm
          title="Dieses Projekt gibt es schon"
          text={`Gespeichert ist „${question.existing.title}“, geändert ${formatDateTime(question.existing.updatedAt)}. Die Datei enthält „${projectTitle(question.document)}“, geändert ${formatDateTime(projectUpdatedAt(question.document))}. ${question.existing.studio ? 'Das gespeicherte Projekt liegt im Studio und wird deshalb nicht ersetzt.' : `Ersetzen überschreibt den gespeicherten Stand endgültig${question.attached && `, auch ${question.attached}`}.`}`}
          onClose={close}
        >
          {!question.existing.studio && (
            <AlertDialogAction
              variant="outline"
              onClick={() =>
                void perform(async () => {
                  await store.replace(question.document, question.attachments);
                  return `Der gespeicherte Stand wurde ersetzt.${question.remark}`;
                })
              }
            >
              Ersetzen
            </AlertDialogAction>
          )}
          <AlertDialogAction
            onClick={() =>
              void perform(async () => {
                const number = await saveCopy(store, question.document, question.attachments);
                return `Die Datei wurde als Kopie ${number} importiert.${question.remark}`;
              })
            }
          >
            Als Kopie importieren
          </AlertDialogAction>
        </Confirm>
      )}
    </div>
  );
}

function removalText({ project, attached }: { project: ProjectRow; attached: string }): string {
  const { number, place, studio, state } = project;
  if (studio) {
    const unsaved = studio.changed
      ? ' Auf diesem Gerät liegen Änderungen, die im Studio fehlen. Sie gehen verloren.'
      : '';
    return state === 'gone'
      ? `Projekt ${number} gibt es im Studio nicht mehr. Dies ist vielleicht die letzte Kopie. Das lässt sich nicht rückgängig machen.`
      : `Projekt ${number} bleibt in ${place} und lässt sich von dort wieder laden.${unsaved}`;
  }
  return `Projekt ${number} wird endgültig von diesem Gerät gelöscht${attached && `, dazu ${attached}`}. Das lässt sich nicht rückgängig machen.`;
}

const projectTitle = (document: ProjectDocument) =>
  document.entities.projects[document.projectId]?.title ?? '';
const projectUpdatedAt = (document: ProjectDocument) =>
  document.entities.projects[document.projectId]?.updatedAt ?? '';

interface ConfirmProps {
  title: string;
  text: string;
  onClose: () => void;
  children: React.ReactNode;
}

function Confirm({ title, text, onClose, children }: ConfirmProps) {
  return (
    <AlertDialog open onOpenChange={(open) => !open && onClose()}>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>{title}</AlertDialogTitle>
          <AlertDialogDescription>{text}</AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel>Abbrechen</AlertDialogCancel>
          {children}
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}
