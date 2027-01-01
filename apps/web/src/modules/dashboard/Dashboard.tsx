import type { ProjectDocument } from '@interior-studio/core';
import { FILE_EXTENSION, type ProjectStore, type ProjectSummary } from '@interior-studio/io';
import { FolderOpenIcon, PlusIcon } from 'lucide-react';
import { useCallback, useEffect, useRef, useState } from 'react';
import { formatDateTime } from '@/app/format';
import { Header } from '@/app/Header';
import { MainNav } from '@/app/MainNav';
import { PRODUCT_NAME } from '@/app/product';
import {
  describeFailure,
  restoredStatus,
  STATUS_LABELS,
  STATUSES,
  WITHOUT_CLIENT_HINT,
} from '@/app/texts';
import {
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

type Question =
  | { kind: 'new' }
  | { kind: 'delete'; project: ProjectSummary }
  | { kind: 'import'; document: ProjectDocument; existing: ProjectSummary; remark: string };

export function Dashboard({ store }: { store: ProjectStore }) {
  const [projects, setProjects] = useState<ProjectSummary[]>();
  const [search, setSearch] = useState('');
  const [status, setStatusFilter] = useState<StatusFilter>('active');
  const [sorting, setSorting] = useState<Sorting>({ key: 'updatedAt', descending: true });
  const [question, setQuestion] = useState<Question>();
  const [notice, setNotice] = useState<{ kind: 'info' | 'error'; text: string }>();
  const fileInput = useRef<HTMLInputElement>(null);

  const refresh = useCallback(async () => setProjects(await store.list()), [store]);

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
    const update = () => {
      refresh().catch((error: unknown) => setNotice({ kind: 'error', text: String(error) }));
    };
    update();
    // Ein anderes Fenster kann Projekte geändert haben.
    window.addEventListener('focus', update);
    return () => window.removeEventListener('focus', update);
  }, [refresh]);

  const importFile = (file: File) =>
    perform(async () => {
      const result = await readProjectFile(file);
      if (result.status !== 'ok') throw new Error(`${file.name}: ${describeFailure(result)}`);
      const { document, ignored } = result;
      const remark =
        ignored.length > 0
          ? ` Nicht übernommen, weil diese Programmversion sie nicht kennt: ${ignored.join(', ')}.`
          : '';
      const known = await store.list();
      const existing = known.find((project) => project.id === document.projectId);
      if (existing) {
        setQuestion({ kind: 'import', document, existing, remark });
        return undefined;
      }
      await store.create(document);
      const number = document.entities.projects[document.projectId]?.number;
      const double = known.some((project) => project.number === number)
        ? ` Die Projektnummer ${number} ist jetzt doppelt vergeben.`
        : '';
      return `${file.name} wurde importiert.${double}${remark}`;
    });

  const onAction = (action: RowAction, project: ProjectSummary) => {
    const { id, title } = project;
    switch (action) {
      case 'duplicate':
        return void perform(
          async () => `„${title}“ wurde als ${await duplicateProject(store, id)} dupliziert.`,
        );
      case 'export':
        return void perform(async () => void (await exportProject(store, id)));
      case 'export-without-client':
        return void perform(async () => {
          const written = await exportProject(store, id, { withoutClient: true });
          return written
            ? `„${title}“ wurde ohne Kundendaten exportiert. ${WITHOUT_CLIENT_HINT}`
            : undefined;
        });
      case 'archive':
        return void perform(async () => {
          await setStatus(store, id, 'archived');
          return `„${title}“ wurde archiviert.`;
        });
      case 'restore':
        return void perform(async () => {
          const status = restoredStatus(project);
          await setStatus(store, id, status);
          return `„${title}“ wurde wiederhergestellt, Status: ${STATUS_LABELS[status]}.`;
        });
      case 'delete':
        return setQuestion({ kind: 'delete', project });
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

      <main className="min-h-0 flex-1 overflow-auto">
        <div className="mx-auto grid max-w-5xl gap-5 px-6 py-8">
          <div className="flex flex-wrap items-center gap-3">
            <h2 className="flex-1 text-xl font-semibold">Projekte</h2>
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
            />
          )}
        </div>
      </main>
      <StorageHint />

      {question?.kind === 'new' && (
        <NewProjectDialog store={store} projects={projects ?? []} onClose={close} />
      )}
      {question?.kind === 'delete' && (
        <Confirm
          title={`„${question.project.title}“ löschen?`}
          text={`Projekt ${question.project.number} wird endgültig von diesem Gerät gelöscht. Das lässt sich nicht rückgängig machen.`}
          onClose={close}
        >
          <AlertDialogAction
            variant="destructive"
            onClick={() =>
              void perform(async () => {
                await store.remove(question.project.id);
                return `„${question.project.title}“ wurde gelöscht.`;
              })
            }
          >
            Endgültig löschen
          </AlertDialogAction>
        </Confirm>
      )}
      {question?.kind === 'import' && (
        <Confirm
          title="Dieses Projekt gibt es schon"
          text={`Gespeichert ist „${question.existing.title}“, geändert ${formatDateTime(question.existing.updatedAt)}. Die Datei enthält „${projectTitle(question.document)}“, geändert ${formatDateTime(projectUpdatedAt(question.document))}. Ersetzen überschreibt den gespeicherten Stand endgültig.`}
          onClose={close}
        >
          <AlertDialogAction
            variant="outline"
            onClick={() =>
              void perform(async () => {
                await store.replace(question.document);
                return `Der gespeicherte Stand wurde ersetzt.${question.remark}`;
              })
            }
          >
            Ersetzen
          </AlertDialogAction>
          <AlertDialogAction
            onClick={() =>
              void perform(async () => {
                const number = await saveCopy(store, question.document);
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
