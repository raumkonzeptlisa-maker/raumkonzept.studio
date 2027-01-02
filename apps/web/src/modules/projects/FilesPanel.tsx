import { FILE_EXTENSIONS, FILE_LIMITS, totalSize, type ProjectFile } from '@interior-studio/io';
import { DownloadIcon, EyeIcon, PlusIcon, Trash2Icon } from 'lucide-react';
import { useCallback, useEffect, useRef, useState } from 'react';
import { formatDateTime } from '@/app/format';
import { useLoaded } from '@/app/use-loaded';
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
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/ui/dialog';
import { fileFailure, formatSize, groupFiles, hasPreview, savedName } from './files';
import { useOpenProject } from './project-context';

const ACCEPT = FILE_EXTENSIONS.map((extension) => `.${extension}`).join(',');

export function FilesPanel() {
  const { store, document, session, studio, changed } = useOpenProject();
  const editable = studio?.canEdit ?? true;
  const { projectId } = document;
  // Mit jedem neuen Stand aus dem Studio beginnt eine neue Sitzung. Dann können es andere sein.
  const load = useCallback(() => {
    void session;
    return store.files.list(projectId);
  }, [store, projectId, session]);
  const { data: files, failure, refresh } = useLoaded<ProjectFile[]>(projectId, load);
  const input = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const [dragging, setDragging] = useState(false);
  const [results, setResults] = useState<{ failed: string[]; text?: string }>({ failed: [] });
  const [preview, setPreview] = useState<{ file: ProjectFile; url: string }>();
  const [removing, setRemoving] = useState<ProjectFile>();

  useEffect(() => {
    if (!preview) return undefined;
    return () => URL.revokeObjectURL(preview.url);
  }, [preview]);

  const add = async (chosen: File[]) => {
    if (chosen.length === 0 || busy || !editable) return;
    setBusy(true);
    setResults({ failed: [] });
    const failed: string[] = [];
    let added = 0;
    for (const file of chosen) {
      try {
        const space = await navigator.storage?.estimate?.();
        if (space?.quota && space.quota - (space.usage ?? 0) < file.size) {
          throw new DOMException('', 'QuotaExceededError');
        }
        await store.files.add(projectId, file.name, file);
        added += 1;
      } catch (error) {
        failed.push(`${file.name}: ${fileFailure(error)}`);
      }
    }
    await refresh();
    if (added > 0) changed();
    const text = added === 1 ? '1 Datei hinzugefügt.' : `${added} Dateien hinzugefügt.`;
    setResults({ failed, ...(added > 0 && { text }) });
    setBusy(false);
  };

  const perform = async (file: ProjectFile, action: () => Promise<unknown>) => {
    setResults({ failed: [] });
    try {
      await action();
    } catch (error) {
      setResults({ failed: [`${file.name}: ${fileFailure(error)}`] });
    }
  };
  const save = (file: ProjectFile, latest: boolean) =>
    void perform(file, async () => saveFile(savedName(file, latest), await store.files.read(file)));
  const show = (file: ProjectFile) =>
    void perform(file, async () =>
      setPreview({ file, url: URL.createObjectURL(await store.files.read(file)) }),
    );

  const actions = (file: ProjectFile, latest: boolean) => {
    const name = latest ? file.name : `${file.name}, Fassung ${file.version}`;
    return (
      <div className="flex shrink-0">
        {hasPreview(file.name) && (
          <Button
            variant="ghost"
            size="icon-sm"
            aria-label={`${name} ansehen`}
            onClick={() => show(file)}
          >
            <EyeIcon />
          </Button>
        )}
        <Button
          variant="ghost"
          size="icon-sm"
          aria-label={`${name} sichern`}
          onClick={() => save(file, latest)}
        >
          <DownloadIcon />
        </Button>
        {editable && (
          <Button
            variant="ghost"
            size="icon-sm"
            aria-label={`${name} löschen`}
            onClick={() => setRemoving(file)}
          >
            <Trash2Icon />
          </Button>
        )}
      </div>
    );
  };
  const facts = ({ version, size, addedAt }: ProjectFile) =>
    `Fassung ${version} · ${formatSize(size)} · ${formatDateTime(addedAt)}`;

  return (
    <div
      data-testid="files"
      className={`grid min-h-full content-start gap-3 p-4 ${dragging ? 'bg-accent' : ''}`}
      onDragOver={(event) => {
        if (!editable || !event.dataTransfer.types.includes('Files')) return;
        event.preventDefault();
        event.stopPropagation();
        event.dataTransfer.dropEffect = 'copy';
        setDragging(true);
      }}
      onDragLeave={(event) => {
        if (!event.currentTarget.contains(event.relatedTarget as Node | null)) setDragging(false);
      }}
      onDrop={(event) => {
        event.preventDefault();
        setDragging(false);
        void add([...event.dataTransfer.files]);
      }}
    >
      {failure !== undefined && <p role="alert">{failure}</p>}
      {files?.length === 0 && (
        <p className="text-muted-foreground">
          Noch keine Dateien.
          {editable && ' Fotos, Pläne und Angebote auswählen oder hierher ziehen.'}
        </p>
      )}
      {files !== undefined && files.length > 0 && (
        <ul aria-label="Dateien" className="grid divide-y rounded-md border">
          {groupFiles(files).map(({ name, latest, older }) => (
            <li key={name} className="grid gap-1 px-3 py-2">
              <div className="flex items-start gap-3">
                <div className="min-w-0 flex-1">
                  <p className="font-medium wrap-anywhere">{name}</p>
                  <p className="text-xs text-muted-foreground">{facts(latest)}</p>
                </div>
                {actions(latest, true)}
              </div>
              {older.length > 0 && (
                <details>
                  <summary className="min-h-6 cursor-pointer text-xs text-muted-foreground">
                    Frühere Fassungen ({older.length})
                  </summary>
                  <ul aria-label={`Frühere Fassungen von ${name}`}>
                    {older.map((file) => (
                      <li key={file.id} className="flex items-center gap-3">
                        <span className="flex-1 text-xs text-muted-foreground">{facts(file)}</span>
                        {actions(file, false)}
                      </li>
                    ))}
                  </ul>
                </details>
              )}
            </li>
          ))}
        </ul>
      )}
      {results.text !== undefined && (
        <p role="status" className="text-muted-foreground">
          {results.text}
        </p>
      )}
      {results.failed.length > 0 && (
        <ul role="alert" className="grid gap-1 text-destructive wrap-anywhere">
          {results.failed.map((text) => (
            <li key={text}>{text}</li>
          ))}
        </ul>
      )}
      <Button
        variant="outline"
        size="sm"
        className="justify-self-start"
        disabled={busy || !editable}
        onClick={() => input.current?.click()}
      >
        <PlusIcon /> {busy ? 'Dateien werden hinzugefügt …' : 'Dateien hinzufügen'}
      </Button>
      <input
        ref={input}
        type="file"
        multiple
        hidden
        accept={ACCEPT}
        data-testid="add-files"
        onChange={(event) => {
          const chosen = [...(event.target.files ?? [])];
          // Zurücksetzen, damit dieselbe Datei noch einmal gewählt werden kann.
          event.target.value = '';
          void add(chosen);
        }}
      />
      <p className="text-xs text-muted-foreground">
        {formatSize(totalSize(files ?? []))} von {formatSize(FILE_LIMITS.project)}.{' '}
        {studio
          ? 'Dateien kommen mit dem nächsten Abgleich ins Studio.'
          : 'Dateien liegen nur auf diesem Gerät. Gesichert sind sie erst mit einem Export des Projekts.'}
      </p>

      <Dialog open={preview !== undefined} onOpenChange={() => setPreview(undefined)}>
        <DialogContent className="max-h-[95vh] overflow-auto sm:max-w-4xl">
          <DialogHeader>
            <DialogTitle className="pr-6 wrap-anywhere">{preview?.file.name}</DialogTitle>
            <DialogDescription>{preview && facts(preview.file)}</DialogDescription>
          </DialogHeader>
          {preview && (
            <img
              src={preview.url}
              alt={preview.file.name}
              className="mx-auto max-h-[75vh] max-w-full object-contain"
              onError={() => {
                setResults({
                  failed: [`${preview.file.name}: Das Bild lässt sich nicht anzeigen.`],
                });
                setPreview(undefined);
              }}
            />
          )}
        </DialogContent>
      </Dialog>
      <AlertDialog open={removing !== undefined} onOpenChange={() => setRemoving(undefined)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>„{removing?.name}“ löschen?</AlertDialogTitle>
            <AlertDialogDescription>
              Fassung {removing?.version} wird endgültig gelöscht. Auch „Rückgängig“ im Projekt holt
              Dateien nicht zurück.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Abbrechen</AlertDialogCancel>
            <AlertDialogAction
              variant="destructive"
              onClick={() =>
                removing &&
                void perform(removing, async () => {
                  await store.files.remove(removing.id);
                  await refresh();
                  changed();
                })
              }
            >
              Endgültig löschen
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
