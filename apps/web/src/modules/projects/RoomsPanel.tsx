import { formatArea, newId, planOfLevel, type Level, type Room } from '@interior-studio/core';
import { PlusIcon, Trash2Icon } from 'lucide-react';
import { useState } from 'react';
import { attempt } from '@/app/texts';
import { Button } from '@/ui/button';
import { Input } from '@/ui/input';
import { NativeSelect, NativeSelectOption } from '@/ui/native-select';
import { useDraft } from './drafts';
import { useOpenProject } from './project-context';

const collator = new Intl.Collator('de', { numeric: true, sensitivity: 'base' });

/** Erst nach Geschoss, das oberste zuerst, darin nach Raumnummer und Name. */
function sortRooms(rooms: Room[], levels: Level[]): Room[] {
  const order = new Map(levels.map(({ id }, index) => [id, index]));
  return rooms.sort(
    (a, b) =>
      (order.get(a.levelId) ?? 0) - (order.get(b.levelId) ?? 0) ||
      collator.compare(a.number ?? '', b.number ?? '') ||
      a.createdAt.localeCompare(b.createdAt) ||
      a.id.localeCompare(b.id),
  );
}

export function RoomsPanel() {
  const { session, document } = useOpenProject();
  const [error, setError] = useState<string>();
  const [chosen, setChosen] = useState<string>();
  const levels = Object.values(document.entities.levels).sort((a, b) => b.elevation - a.elevation);
  const rooms = sortRooms(Object.values(document.entities.rooms), levels);
  // Ohne Auswahl das Geschoss, das dem Erdboden am nächsten liegt.
  const ground = [...levels].sort((a, b) => Math.abs(a.elevation) - Math.abs(b.elevation))[0];
  const target = levels.find(({ id }) => id === chosen) ?? ground;

  if (!target) {
    return (
      <p className="p-4 text-muted-foreground">
        Jeder Raum gehört zu einem Geschoss. Zuerst im Panel „Geschosse“ eines hinzufügen.
      </p>
    );
  }
  const add = () =>
    setError(
      attempt(() =>
        session.execute({
          type: 'addRoom',
          id: newId(),
          levelId: target.id,
          name: `Raum ${rooms.length + 1}`,
        }),
      ),
    );

  return (
    <div className="grid content-start gap-3 p-4">
      {rooms.length === 0 ? (
        <p className="text-muted-foreground">Noch kein Raum angelegt.</p>
      ) : (
        <table className="w-full border-separate border-spacing-x-1 border-spacing-y-1 text-left">
          <thead className="text-xs text-muted-foreground">
            <tr>
              <th className="w-16 font-medium">Nummer</th>
              <th className="font-medium">Name</th>
              <th className="w-32 font-medium">Geschoss</th>
              <th className="w-20 text-right font-medium">Fläche</th>
              <th className="font-medium">Notiz</th>
              <th className="w-8">
                <span className="sr-only">Löschen</span>
              </th>
            </tr>
          </thead>
          <tbody>
            {rooms.map((room) => (
              <RoomRow key={room.id} room={room} levels={levels} onError={setError} />
            ))}
          </tbody>
        </table>
      )}
      {error !== undefined && (
        <p role="alert" className="text-destructive">
          {error}
        </p>
      )}
      <div className="flex flex-wrap items-center gap-2">
        <Button variant="outline" size="sm" onClick={add} disabled={!session.editable}>
          <PlusIcon /> Raum hinzufügen
        </Button>
        {levels.length > 1 && (
          <NativeSelect
            size="sm"
            aria-label="Geschoss für neue Räume"
            value={target.id}
            disabled={!session.editable}
            onChange={(event) => setChosen(event.target.value)}
          >
            {levels.map(({ id, name }) => (
              <NativeSelectOption key={id} value={id}>
                {name}
              </NativeSelectOption>
            ))}
          </NativeSelect>
        )}
      </div>
    </div>
  );
}

interface RowProps {
  room: Room;
  levels: Level[];
  onError: (error?: string) => void;
}

function RoomRow({ room, levels, onError }: RowProps) {
  const { session, document } = useOpenProject();
  const { id } = room;
  const drawn = planOfLevel(document, room.levelId)?.rooms.find((item) => item.room.id === id);
  const disabled = !session.editable;
  const update = (changes: {
    name?: string;
    levelId?: string;
    number?: string | null;
    notes?: string | null;
  }) => attempt(() => session.execute({ type: 'updateRoom', id, changes }));

  const number = useDraft(room.number ?? '', (text) => update({ number: text.trim() || null }));
  const name = useDraft(room.name, (text) =>
    text.trim() ? update({ name: text.trim() }) : 'Ein Name ist nötig.',
  );
  const notes = useDraft(room.notes ?? '', (text) => update({ notes: text.trim() || null }));
  const errorId = `${id}-error`;
  const control = (label: string, draft: ReturnType<typeof useDraft>) => ({
    ...draft.input,
    disabled,
    'aria-label': `${label} von ${room.name}`,
    'aria-invalid': draft.error !== undefined,
    'aria-describedby': draft.error === undefined ? undefined : errorId,
  });

  return (
    <>
      <tr>
        <td>
          <Input {...control('Raumnummer', number)} className="tabular-nums" />
        </td>
        <td>
          <Input {...control('Name', name)} />
        </td>
        <td>
          <NativeSelect
            aria-label={`Geschoss von ${room.name}`}
            className="w-32"
            value={room.levelId}
            disabled={disabled}
            onChange={(event) => onError(update({ levelId: event.target.value }))}
          >
            {levels.map((level) => (
              <NativeSelectOption key={level.id} value={level.id}>
                {level.name}
              </NativeSelectOption>
            ))}
          </NativeSelect>
        </td>
        <td className="text-right whitespace-nowrap tabular-nums">
          {drawn?.region ? formatArea(drawn.region.area) : drawn?.state === 'open' ? 'offen' : '–'}
        </td>
        <td>
          <Input {...control('Notiz', notes)} />
        </td>
        <td>
          <Button
            variant="ghost"
            size="icon-sm"
            disabled={disabled}
            aria-label={`${room.name} löschen`}
            onClick={() => onError(attempt(() => session.execute({ type: 'removeRoom', id })))}
          >
            <Trash2Icon />
          </Button>
        </td>
      </tr>
      {name.error !== undefined && (
        <tr>
          <td colSpan={6} id={errorId} className="text-xs text-destructive">
            {name.error}
          </td>
        </tr>
      )}
    </>
  );
}
