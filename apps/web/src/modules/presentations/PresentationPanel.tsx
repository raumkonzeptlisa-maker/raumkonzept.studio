import {
  newId,
  type Presentation,
  type PresentationItem,
  type ProjectDocument,
} from '@interior-studio/core';
import { safeFileName, showPages, writePdf } from '@interior-studio/io';
import {
  ArrowDownIcon,
  ArrowUpIcon,
  FileDownIcon,
  ImageIcon,
  PlayIcon,
  PlusIcon,
  Trash2Icon,
} from 'lucide-react';
import { useCallback, useMemo, useState } from 'react';
import { attempt, messageOf } from '@/app/texts';
import { useLoaded } from '@/app/use-loaded';
import { boardsOf } from '@/modules/boards/board-state';
import { useProjectImages } from '@/modules/boards/use-images';
import { useProjectPlace } from '@/modules/library/project-library';
import { commitDrafts, useDraft } from '@/modules/projects/drafts';
import { fileFailure, groupFiles, hasPreview } from '@/modules/projects/files';
import { projectOf, useOpenProject } from '@/modules/projects/project-context';
import { saveFile } from '@/platform/files';
import { Button } from '@/ui/button';
import { Field } from '@/ui/field';
import { Input } from '@/ui/input';
import { NativeSelect, NativeSelectOption } from '@/ui/native-select';
import { Textarea } from '@/ui/textarea';
import { buildShow, type BuiltShow } from './build-show';
import { ShareSection } from './ShareSection';
import { ShowDialog } from './ShowDialog';

const presentationsOf = (document: ProjectDocument): Presentation[] =>
  Object.values(document.entities.presentations).sort((a, b) =>
    a.title.localeCompare(b.title, 'de', { numeric: true }),
  );
const KIND_LABELS: Record<PresentationItem['kind'], string> = {
  image: 'Bild',
  board: 'Moodboard',
  text: 'Text',
  products: 'Artikelliste',
};

/** Stellt Bilder, Moodboards, Texte und Artikel zu einer Präsentation zusammen. */
export function PresentationPanel() {
  const { document, session } = useOpenProject();
  const [chosen, setChosen] = useState<string>();
  const all = presentationsOf(document);
  const current = all.find(({ id }) => id === chosen) ?? all[0];
  const add = () => {
    const id = newId();
    const { title } = projectOf(document);
    const name = all.length === 0 ? title : `${title} ${all.length + 1}`;
    session.execute({
      type: 'addPresentation',
      id,
      presentation: { title: name.slice(0, 200), intro: '', items: [] },
    });
    setChosen(id);
  };
  if (!current)
    return (
      <div className="grid content-start justify-items-start gap-3 p-4">
        <p className="max-w-prose text-muted-foreground">
          Noch keine Präsentation. Sie zeigt dem Auftraggeber Bilder, Moodboards, Texte und Artikel,
          im Gespräch, als PDF oder über einen Link.
        </p>
        <Button size="sm" disabled={!session.editable} onClick={add}>
          <PlusIcon /> Präsentation anlegen
        </Button>
      </div>
    );
  return (
    <div className="grid content-start gap-4 p-4">
      <div className="flex flex-wrap items-center gap-2">
        {all.length > 1 && (
          <NativeSelect
            size="sm"
            aria-label="Präsentation wählen"
            value={current.id}
            onChange={(event) => setChosen(event.target.value)}
          >
            {all.map(({ id, title }) => (
              <NativeSelectOption key={id} value={id}>
                {title}
              </NativeSelectOption>
            ))}
          </NativeSelect>
        )}
        <Button size="sm" variant="ghost" disabled={!session.editable} onClick={add}>
          <PlusIcon /> Neue
        </Button>
        <Button
          size="sm"
          variant="ghost"
          disabled={!session.editable}
          title="Mit Rückgängig kommt sie wieder"
          onClick={() => session.execute({ type: 'removePresentation', id: current.id })}
        >
          <Trash2Icon /> Entfernen
        </Button>
      </div>
      <Editor key={current.id} presentation={current} />
    </div>
  );
}

function Editor({ presentation }: { presentation: Presentation }) {
  const { document, session, store, changed } = useOpenProject();
  const place = useProjectPlace();
  const [error, setError] = useState<string>();
  const [busy, setBusy] = useState(false);
  const [shown, setShown] = useState<BuiltShow>();
  const { id, items } = presentation;
  const { projectId } = document;
  const disabled = !session.editable;
  const boards = boardsOf(document);
  const loadFiles = useCallback(() => {
    void session;
    return store.files.list(projectId);
  }, [store, projectId, session]);
  const { data: files, refresh } = useLoaded(projectId, loadFiles);
  const pictures = useMemo(
    () =>
      groupFiles(files ?? [])
        .map(({ latest }) => latest)
        .filter(({ name }) => hasPreview(name)),
    [files],
  );

  const change = (changes: Partial<Presentation>) => {
    const problem = attempt(() => session.execute({ type: 'updatePresentation', id, changes }));
    setError(problem);
    return problem;
  };
  /** Immer vom letzten Stand aus, denn beim Verlassen eines Felds ändert sich erst dieses. */
  const changeItems = (update: (items: PresentationItem[]) => PresentationItem[]) => {
    commitDrafts();
    const now = session.getState().history.document.entities.presentations[id];
    return now && change({ items: update(now.items) });
  };
  const add = (item: Partial<PresentationItem> & Pick<PresentationItem, 'kind'>) =>
    changeItems((before) => [
      ...before,
      { id: newId(), title: '', text: '', approval: item.kind !== 'text', ...item },
    ]);
  const title = useDraft(presentation.title, (text) =>
    text.trim() ? change({ title: text.trim() }) : 'Ein Titel ist nötig.',
  );
  const intro = useDraft(presentation.intro, (text) => change({ intro: text }));

  const build = async (): Promise<BuiltShow> => {
    commitDrafts();
    const now = session.getState().history.document;
    const current = now.entities.presentations[id];
    if (!current) throw new Error('Diese Präsentation gibt es nicht mehr.');
    const sender = place
      ? (await place.register.find('sender', { limit: 1, offset: 0 })).records[0]?.fields
      : undefined;
    return buildShow(store.files, now, current, sender);
  };
  const withShow = async (use: (built: BuiltShow) => Promise<void> | void) => {
    setBusy(true);
    setError(undefined);
    try {
      const built = await build();
      await use(built);
      if (built.missing.length > 0) setError(`Hier fehlt das Bild: ${built.missing.join(', ')}`);
    } catch (reason) {
      setError(messageOf(reason));
    } finally {
      setBusy(false);
    }
  };
  const savePdf = ({ show, images }: BuiltShow) =>
    Promise.all(
      [...images].map(
        async ([sha256, { content, pixels }]) =>
          [sha256, { jpeg: new Uint8Array(await content.arrayBuffer()), pixels }] as const,
      ),
    ).then(async (entries) => {
      const read = new Map(entries);
      const { number } = projectOf(document);
      const { bytes } = writePdf(
        showPages(show, (sha256) => read.get(sha256)),
        { title: show.title, at: new Date() },
      );
      const file = new Blob([bytes], { type: 'application/pdf' });
      await saveFile(safeFileName(`${number} ${show.title}`, '.pdf'), file);
    });
  const upload = async (file: File) => {
    setError(undefined);
    try {
      if (!hasPreview(file.name)) return setError('Möglich sind Bilder als JPG, PNG oder WebP.');
      const { sha256 } = await store.files.add(projectId, file.name, file);
      changed();
      await refresh();
      add({ kind: 'image', sha256 });
    } catch (reason) {
      setError(fileFailure(reason));
    }
  };

  return (
    <>
      <Field label="Titel" error={title.error}>
        {(control) => <Input {...title.input} maxLength={200} disabled={disabled} {...control} />}
      </Field>
      <Field label="Begrüßung">
        {(control) => (
          <Textarea {...intro.input} maxLength={5000} disabled={disabled} {...control} />
        )}
      </Field>

      <ol className="grid gap-3" aria-label="Seiten">
        {items.map((item, index) => (
          <PageEditor
            key={item.id}
            item={item}
            index={index}
            count={items.length}
            disabled={disabled}
            boardTitle={item.boardId && document.entities.boards[item.boardId]?.title}
            onChange={(changes) => {
              const now = session.getState().history.document.entities.presentations[id];
              return change({
                items: (now?.items ?? []).map((other) =>
                  other.id === item.id ? { ...other, ...changes } : other,
                ),
              });
            }}
            onMove={(step) =>
              changeItems((before) => {
                const next = [...before];
                const [moved] = next.splice(index, 1);
                if (moved) next.splice(index + step, 0, moved);
                return next;
              })
            }
            onRemove={() => changeItems((before) => before.filter((other) => other.id !== item.id))}
          />
        ))}
      </ol>
      {!disabled && items.length < 100 && (
        <div
          className="flex flex-wrap items-center gap-2"
          role="group"
          aria-label="Seite hinzufügen"
        >
          <Button asChild size="sm" variant="outline">
            <label className="cursor-pointer focus-within:ring-2 focus-within:ring-ring">
              <ImageIcon /> Neues Bild
              <input
                type="file"
                className="sr-only"
                accept=".jpg,.jpeg,.png,.webp"
                data-testid="presentation-image"
                onChange={(event) => {
                  const file = event.target.files?.[0];
                  event.target.value = '';
                  if (file) void upload(file);
                }}
              />
            </label>
          </Button>
          {pictures.length > 0 && (
            <NativeSelect
              size="sm"
              aria-label="Bild aus den Projektdateien hinzufügen"
              value=""
              onChange={(event) => add({ kind: 'image', sha256: event.target.value })}
            >
              <NativeSelectOption value="" disabled>
                Bild aus dem Projekt
              </NativeSelectOption>
              {pictures.map((file) => (
                <NativeSelectOption key={file.id} value={file.sha256}>
                  {file.name}
                </NativeSelectOption>
              ))}
            </NativeSelect>
          )}
          {boards.length > 0 && (
            <NativeSelect
              size="sm"
              aria-label="Moodboard hinzufügen"
              value=""
              onChange={(event) => {
                const board = boards.find((other) => other.id === event.target.value);
                if (board) add({ kind: 'board', boardId: board.id, title: board.title });
              }}
            >
              <NativeSelectOption value="" disabled>
                Moodboard
              </NativeSelectOption>
              {boards.map((board) => (
                <NativeSelectOption key={board.id} value={board.id}>
                  {board.title}
                </NativeSelectOption>
              ))}
            </NativeSelect>
          )}
          <Button size="sm" variant="outline" onClick={() => add({ kind: 'text' })}>
            Text
          </Button>
          <Button
            size="sm"
            variant="outline"
            title="Alle Artikel im Projekt mit Menge, ohne Preise"
            onClick={() => add({ kind: 'products', title: 'Artikel' })}
          >
            Artikelliste
          </Button>
        </div>
      )}
      {error !== undefined && (
        <p role="alert" className="text-destructive">
          {error}
        </p>
      )}
      <div className="flex flex-wrap items-center gap-2">
        <Button size="sm" disabled={busy} onClick={() => void withShow(setShown)}>
          <PlayIcon /> Vorführen
        </Button>
        <Button
          size="sm"
          variant="outline"
          disabled={busy}
          onClick={() => void withShow((built) => savePdf(built))}
        >
          <FileDownIcon /> PDF speichern
        </Button>
        {busy && <span role="status">Bilder werden vorbereitet …</span>}
      </div>
      <ShareSection build={build} />
      {shown && <ShowDialog built={shown} onClose={() => setShown(undefined)} />}
    </>
  );
}

interface PageEditorProps {
  item: PresentationItem;
  index: number;
  count: number;
  disabled: boolean;
  boardTitle: string | undefined;
  onChange: (changes: Partial<PresentationItem>) => string | undefined;
  onMove: (step: 1 | -1) => void;
  onRemove: () => void;
}
function PageEditor(props: PageEditorProps) {
  const { item, index, count, disabled, boardTitle, onChange, onMove, onRemove } = props;
  const images = useProjectImages(item.sha256 ? [item.sha256] : []);
  const title = useDraft(item.title, (text) => onChange({ title: text.trim() }));
  const text = useDraft(item.text, (value) => onChange({ text: value }));
  const url = item.sha256 && images.get(item.sha256);
  const name = `Seite ${index + 1}`;
  return (
    <li className="grid gap-2 rounded-md border p-3">
      <div className="flex items-center gap-1">
        <span className="flex-1 text-muted-foreground">
          {name}, {KIND_LABELS[item.kind]}
          {boardTitle && ` „${boardTitle}“`}
        </span>
        <Button
          size="icon-xs"
          variant="ghost"
          disabled={disabled || index === 0}
          aria-label={`${name} nach oben`}
          onClick={() => onMove(-1)}
        >
          <ArrowUpIcon />
        </Button>
        <Button
          size="icon-xs"
          variant="ghost"
          disabled={disabled || index === count - 1}
          aria-label={`${name} nach unten`}
          onClick={() => onMove(1)}
        >
          <ArrowDownIcon />
        </Button>
        <Button
          size="icon-xs"
          variant="ghost"
          disabled={disabled}
          aria-label={`${name} entfernen`}
          onClick={onRemove}
        >
          <Trash2Icon />
        </Button>
      </div>
      {url && <img src={url} alt="" className="max-h-32 justify-self-start rounded" />}
      {url === null && <p className="text-warning">Das Bild fehlt in den Projektdateien.</p>}
      <Input
        {...title.input}
        aria-label={`Überschrift, ${name}`}
        placeholder="Überschrift"
        maxLength={200}
        disabled={disabled}
      />
      <Textarea
        {...text.input}
        aria-label={`Text, ${name}`}
        placeholder="Text"
        maxLength={5000}
        disabled={disabled}
      />
      <label className="flex items-center gap-2">
        <input
          type="checkbox"
          checked={item.approval}
          disabled={disabled}
          onChange={(event) => onChange({ approval: event.target.checked })}
        />
        Über den Link um Freigabe bitten
      </label>
    </li>
  );
}
