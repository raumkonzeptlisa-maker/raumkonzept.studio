import { newId, type Board, type BoardItem } from '@interior-studio/core';
import { safeFileName } from '@interior-studio/io';
import {
  ArrowDownToLineIcon,
  ArrowUpToLineIcon,
  DownloadIcon,
  ImageIcon,
  PaletteIcon,
  PlusIcon,
  Trash2Icon,
  TypeIcon,
} from 'lucide-react';
import { useRef, useState, type KeyboardEvent, type PointerEvent } from 'react';
import { attempt } from '@/app/texts';
import { useDraft } from '@/modules/projects/drafts';
import { fileFailure, hasPreview } from '@/modules/projects/files';
import { projectOf, useOpenProject } from '@/modules/projects/project-context';
import { saveFile } from '@/platform/files';
import { Button } from '@/ui/button';
import { Input } from '@/ui/input';
import { NativeSelect, NativeSelectOption } from '@/ui/native-select';
import { drawBoard, FONT, TEXT_SHARE } from './board-image';
import { addToBoard, BOARD_HEIGHT, boardsOf, chooseBoard, useActiveBoard } from './board-state';
import { readProjectImage, useProjectImages } from './use-images';

const KIND_LABELS: Record<BoardItem['kind'], string> = {
  image: 'Bild',
  text: 'Text',
  color: 'Farbe',
};
const STEP = 0.01;
const MIN = 0.02;
const clamp = (value: number, low: number, high: number) => Math.min(high, Math.max(low, value));
const round = (value: number) => Math.round(value * 1e5) / 1e5;
type Box = Pick<BoardItem, 'x' | 'y' | 'width' | 'height'>;
/** Ein Stück bleibt immer auf der Fläche, sonst ließe es sich nicht mehr greifen. */
const keepInside = ({ x, y, width, height }: Box): Box => {
  const [w, h] = [clamp(width, MIN, 2), clamp(height, MIN, 2)];
  return {
    x: round(clamp(x, MIN - w, 1 - MIN)),
    y: round(clamp(y, MIN - h, BOARD_HEIGHT - MIN)),
    width: round(w),
    height: round(h),
  };
};

export function BoardPanel() {
  const { session, document } = useOpenProject();
  const board = useActiveBoard();
  const boards = boardsOf(document);
  const add = () => {
    const id = newId();
    const title = `Moodboard ${boards.length + 1}`;
    session.execute({ type: 'addBoard', id, board: { title, background: '#f4f1ec', items: [] } });
    chooseBoard(id);
  };
  if (!board)
    return (
      <div className="grid content-start justify-items-start gap-3 p-4">
        <p className="max-w-prose text-muted-foreground">
          Noch kein Moodboard. Darauf lassen sich Bilder, Farben, Texte und Artikel aus der
          Bibliothek frei anordnen.
        </p>
        <Button size="sm" disabled={!session.editable} onClick={add}>
          <PlusIcon /> Moodboard anlegen
        </Button>
      </div>
    );
  return <BoardEditor key={board.id} board={board} boards={boards} onAdd={add} />;
}

interface EditorProps {
  board: Board;
  boards: Board[];
  onAdd: () => void;
}

function BoardEditor({ board, boards, onAdd }: EditorProps) {
  const { session, document, store, changed } = useOpenProject();
  const [selectedId, setSelectedId] = useState<string>();
  const [moving, setMoving] = useState<{ id: string; box: Box }>();
  const [error, setError] = useState<string>();
  const surface = useRef<HTMLDivElement>(null);
  const start = useRef<{ x: number; y: number; box: Box; resize: boolean; next?: Box }>(undefined);
  const { items } = board;
  const images = useProjectImages(items.flatMap(({ sha256 }) => (sha256 ? [sha256] : [])));
  const editable = session.editable;
  const selected = items.find(({ id }) => id === selectedId);

  const change = (changes: Partial<Board>) => {
    const problem = attempt(() => session.execute({ type: 'updateBoard', id: board.id, changes }));
    setError(problem);
    return problem;
  };
  const changeItem = (id: string, changes: Partial<BoardItem>) =>
    change({ items: items.map((item) => (item.id === id ? { ...item, ...changes } : item)) });
  const removeItem = (id: string) => change({ items: items.filter((item) => item.id !== id) });
  const put = (item: Partial<BoardItem> & Pick<BoardItem, 'kind'>) =>
    setError(addToBoard(session, board.id, item));
  const title = useDraft(board.title, (text) =>
    text.trim() ? change({ title: text.trim() }) : 'Ein Titel ist nötig.',
  );

  const begin = (event: PointerEvent, item: BoardItem, resize: boolean) => {
    if (event.button !== 0) return;
    event.stopPropagation();
    setSelectedId(item.id);
    if (!editable) return;
    event.currentTarget.setPointerCapture(event.pointerId);
    const { x, y, width, height } = item;
    start.current = { x: event.clientX, y: event.clientY, resize, box: { x, y, width, height } };
  };
  const move = (event: PointerEvent, item: BoardItem) => {
    const from = start.current;
    const wide = surface.current?.clientWidth;
    if (!from || !wide) return;
    const [dx, dy] = [(event.clientX - from.x) / wide, (event.clientY - from.y) / wide];
    if (!from.next && Math.hypot(dx, dy) * wide < 3) return;
    const { box, resize } = from;
    const next = resize
      ? { ...box, width: box.width + dx, height: box.height + dy }
      : { ...box, x: box.x + dx, y: box.y + dy };
    // Bilder behalten beim Ziehen an der Ecke ihr Seitenverhältnis, außer mit der Umschalttaste.
    if (resize && item.kind === 'image' && !event.shiftKey)
      next.height = (Math.max(next.width, MIN) * box.height) / box.width;
    from.next = keepInside(next);
    setMoving({ id: item.id, box: from.next });
  };
  const end = (item: BoardItem) => {
    const next = start.current?.next;
    start.current = undefined;
    if (next) changeItem(item.id, next);
    setMoving(undefined);
  };
  const onKeyDown = (event: KeyboardEvent, item: BoardItem) => {
    if (!editable) return;
    if (event.key === 'Delete' || event.key === 'Backspace') {
      event.preventDefault();
      removeItem(item.id);
      return;
    }
    const direction = (
      { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] } as Record<
        string,
        [number, number]
      >
    )[event.key];
    if (!direction || event.metaKey || event.ctrlKey || event.altKey) return;
    event.preventDefault();
    const [dx, dy] = [direction[0] * STEP, direction[1] * STEP];
    const { x, y, width, height } = item;
    changeItem(
      item.id,
      keepInside(
        event.shiftKey
          ? { x, y, width: width + dx, height: height + dy }
          : { x: x + dx, y: y + dy, width, height },
      ),
    );
  };

  const addImage = async (file: File) => {
    setError(undefined);
    try {
      if (!hasPreview(file.name)) return setError('Möglich sind Bilder als JPG, PNG oder WebP.');
      const bitmap = await createImageBitmap(file).catch(() => undefined);
      if (!bitmap) return setError('Die Bilddatei ist beschädigt.');
      const ratio = clamp(bitmap.height / bitmap.width, 0.1, 4);
      bitmap.close();
      const { sha256 } = await store.files.add(document.projectId, file.name, file);
      changed();
      put({ kind: 'image', sha256, width: 0.3, height: round(0.3 * ratio) });
    } catch (reason) {
      setError(fileFailure(reason));
    }
  };
  const save = async () => {
    setError(undefined);
    try {
      const image = await drawBoard(board, (sha256) =>
        readProjectImage(store.files, document.projectId, sha256),
      );
      const { number, title: project } = projectOf(document);
      await saveFile(safeFileName(`${number} ${project} ${board.title}`, '.png'), image);
    } catch (reason) {
      setError(fileFailure(reason));
    }
  };

  return (
    <div className="flex h-full flex-col">
      <div
        role="toolbar"
        aria-label="Moodboard"
        className="flex flex-wrap items-center gap-1 border-b px-2 py-1"
      >
        {boards.length > 1 && (
          <NativeSelect
            size="sm"
            aria-label="Moodboard wählen"
            value={board.id}
            onChange={(event) => chooseBoard(event.target.value)}
          >
            {boards.map(({ id, title }) => (
              <NativeSelectOption key={id} value={id}>
                {title}
              </NativeSelectOption>
            ))}
          </NativeSelect>
        )}
        <Input
          {...title.input}
          aria-label="Titel des Moodboards"
          aria-invalid={title.error !== undefined}
          disabled={!editable}
          className="h-7 w-44"
        />
        <input
          type="color"
          aria-label="Hintergrund"
          title="Hintergrund"
          value={board.background}
          disabled={!editable}
          className="h-7 w-9 rounded border border-input bg-transparent"
          onChange={(event) => change({ background: event.target.value })}
        />
        <Button asChild size="sm" variant="ghost">
          <label
            className={`focus-within:ring-2 focus-within:ring-ring ${editable ? 'cursor-pointer' : 'pointer-events-none opacity-50'}`}
          >
            <ImageIcon /> Bild
            <input
              type="file"
              className="sr-only"
              accept=".jpg,.jpeg,.png,.webp"
              disabled={!editable}
              data-testid="board-image"
              onChange={(event) => {
                const file = event.target.files?.[0];
                event.target.value = '';
                if (file) void addImage(file);
              }}
            />
          </label>
        </Button>
        <Button
          size="sm"
          variant="ghost"
          disabled={!editable}
          onClick={() => put({ kind: 'text', text: 'Text', width: 0.3, height: 0.06 })}
        >
          <TypeIcon /> Text
        </Button>
        <Button
          size="sm"
          variant="ghost"
          disabled={!editable}
          onClick={() => put({ kind: 'color', color: '#8a9a8b', width: 0.12, height: 0.12 })}
        >
          <PaletteIcon /> Farbe
        </Button>
        <Button size="sm" variant="ghost" onClick={() => void save()}>
          <DownloadIcon /> Als Bild
        </Button>
        <Button size="sm" variant="ghost" disabled={!editable} onClick={onAdd}>
          <PlusIcon /> Weiteres
        </Button>
        <Button
          size="sm"
          variant="ghost"
          disabled={!editable}
          title="Lässt sich rückgängig machen"
          onClick={() =>
            setError(attempt(() => session.execute({ type: 'removeBoard', id: board.id })))
          }
        >
          <Trash2Icon /> Löschen
        </Button>
      </div>
      <div
        className="flex min-h-10 flex-wrap items-center gap-2 border-b px-3 py-1"
        role="toolbar"
        aria-label="Auswahl"
      >
        {selected ? (
          <>
            {selected.kind === 'text' && (
              <ItemText
                key={selected.id}
                value={selected.text ?? ''}
                disabled={!editable}
                onChange={(text) => changeItem(selected.id, { text })}
              />
            )}
            {selected.kind !== 'image' && (
              <input
                type="color"
                aria-label="Farbe der Auswahl"
                value={selected.color ?? '#1f1d1a'}
                disabled={!editable}
                className="h-7 w-9 rounded border border-input bg-transparent"
                onChange={(event) => changeItem(selected.id, { color: event.target.value })}
              />
            )}
            <Button
              size="xs"
              variant="ghost"
              disabled={!editable}
              onClick={() =>
                change({ items: [...items.filter(({ id }) => id !== selected.id), selected] })
              }
            >
              <ArrowUpToLineIcon /> Nach vorn
            </Button>
            <Button
              size="xs"
              variant="ghost"
              disabled={!editable}
              onClick={() =>
                change({ items: [selected, ...items.filter(({ id }) => id !== selected.id)] })
              }
            >
              <ArrowDownToLineIcon /> Nach hinten
            </Button>
            <Button
              size="xs"
              variant="ghost"
              disabled={!editable}
              onClick={() => removeItem(selected.id)}
            >
              <Trash2Icon /> Entfernen
            </Button>
          </>
        ) : (
          <span className="text-muted-foreground">
            Auswählen und ziehen. Pfeiltasten verschieben, mit der Umschalttaste ändern sie die
            Größe.
          </span>
        )}
        {error !== undefined && (
          <span role="alert" className="text-destructive">
            {error}
          </span>
        )}
      </div>
      <div className="min-h-0 flex-1 overflow-auto bg-muted/40 p-4">
        <div
          ref={surface}
          data-testid="board"
          className="relative mx-auto w-full max-w-6xl overflow-hidden rounded shadow-sm"
          style={{
            aspectRatio: '16 / 9',
            backgroundColor: board.background,
            containerType: 'inline-size',
          }}
          onPointerDown={() => setSelectedId(undefined)}
        >
          {items.map((item) => {
            const box = moving?.id === item.id ? moving.box : item;
            const url = item.sha256 && images.get(item.sha256);
            const product = item.productId && document.entities.products[item.productId];
            const name = `${KIND_LABELS[item.kind]}${
              item.kind === 'text' ? `: ${item.text}` : product ? `: ${product.name}` : ''
            }`;
            return (
              <div
                key={item.id}
                role="button"
                tabIndex={0}
                aria-label={name}
                aria-pressed={item.id === selectedId}
                data-testid="board-item"
                className={`absolute touch-none outline-offset-1 select-none focus-visible:outline-2 focus-visible:outline-ring ${
                  item.id === selectedId ? 'outline-2 outline-primary' : ''
                } ${editable ? 'cursor-move' : ''}`}
                style={{
                  left: `${box.x * 100}cqw`,
                  top: `${box.y * 100}cqw`,
                  width: `${box.width * 100}cqw`,
                  height: `${box.height * 100}cqw`,
                  ...(item.kind === 'color' && { backgroundColor: item.color }),
                }}
                onFocus={() => setSelectedId(item.id)}
                onPointerDown={(event) => begin(event, item, false)}
                onPointerMove={(event) => move(event, item)}
                onPointerUp={() => end(item)}
                onPointerCancel={() => end(item)}
                onKeyDown={(event) => onKeyDown(event, item)}
              >
                {url && (
                  <img src={url} alt="" draggable={false} className="size-full object-cover" />
                )}
                {item.kind === 'image' && url === null && (
                  <span className="grid size-full place-items-center border border-dashed text-xs">
                    Bild fehlt
                  </span>
                )}
                {item.kind === 'text' && (
                  <span
                    className="flex size-full items-center overflow-hidden whitespace-pre"
                    style={{
                      color: item.color ?? '#1f1d1a',
                      fontFamily: FONT,
                      fontSize: `${box.height * TEXT_SHARE * 100}cqw`,
                      lineHeight: 1,
                    }}
                  >
                    {item.text}
                  </span>
                )}
                {item.id === selectedId && editable && (
                  <span
                    aria-hidden
                    data-testid="board-resize"
                    className="absolute -right-1.5 -bottom-1.5 size-3.5 cursor-nwse-resize rounded-sm border bg-background"
                    onPointerDown={(event) => begin(event, item, true)}
                  />
                )}
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}

interface ItemTextProps {
  value: string;
  disabled: boolean;
  onChange: (text: string) => string | undefined;
}
function ItemText({ value, disabled, onChange }: ItemTextProps) {
  const { input } = useDraft(value, (text) => (text === value ? undefined : onChange(text)));
  return (
    <Input {...input} aria-label="Text" maxLength={500} disabled={disabled} className="h-7 w-60" />
  );
}
