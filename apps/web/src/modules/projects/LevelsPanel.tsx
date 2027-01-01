import { newId, type Level } from '@interior-studio/core';
import { PlusIcon, Trash2Icon } from 'lucide-react';
import { useState } from 'react';
import { formatMm, parseMm } from '@/app/format';
import { attempt } from '@/app/texts';
import { Button } from '@/ui/button';
import { Input } from '@/ui/input';
import { useDraft } from './drafts';
import { useOpenProject } from './project-context';

const DEFAULT_HEIGHT = 2500;

export function LevelsPanel() {
  const { session, document } = useOpenProject();
  const [error, setError] = useState<string>();
  // Wie im Schnitt: das oberste Geschoss steht oben.
  const levels = Object.values(document.entities.levels).sort((a, b) => b.elevation - a.elevation);
  const top = levels[0];

  const add = () =>
    setError(
      attempt(() =>
        session.execute({
          type: 'addLevel',
          id: newId(),
          name: top ? `Geschoss ${levels.length + 1}` : 'Erdgeschoss',
          elevation: top ? top.elevation + top.height : 0,
          height: DEFAULT_HEIGHT,
        }),
      ),
    );

  return (
    <div className="grid content-start gap-3 p-4">
      {levels.length === 0 ? (
        <p className="text-muted-foreground">Noch kein Geschoss angelegt.</p>
      ) : (
        <table className="w-full border-separate border-spacing-x-1 border-spacing-y-1 text-left">
          <thead className="text-xs text-muted-foreground">
            <tr>
              <th className="font-medium">Name</th>
              <th className="w-24 font-medium">Lage in mm</th>
              <th className="w-24 font-medium">Höhe in mm</th>
              <th className="w-8">
                <span className="sr-only">Löschen</span>
              </th>
            </tr>
          </thead>
          <tbody>
            {levels.map((level) => (
              <LevelRow key={level.id} level={level} onError={setError} />
            ))}
          </tbody>
        </table>
      )}
      {error !== undefined && (
        <p role="alert" className="text-destructive">
          {error}
        </p>
      )}
      <Button
        variant="outline"
        size="sm"
        className="justify-self-start"
        onClick={add}
        disabled={!session.editable}
      >
        <PlusIcon /> Geschoss hinzufügen
      </Button>
    </div>
  );
}

function LevelRow({ level, onError }: { level: Level; onError: (error?: string) => void }) {
  const { session } = useOpenProject();
  const { id } = level;
  const disabled = !session.editable;
  const update = (changes: Partial<Pick<Level, 'name' | 'elevation' | 'height'>>) =>
    attempt(() => session.execute({ type: 'updateLevel', id, changes }));

  const name = useDraft(level.name, (text) =>
    text.trim() ? update({ name: text.trim() }) : 'Ein Name ist nötig.',
  );
  const elevation = useDraft(formatMm(level.elevation), (text) => {
    const value = parseMm(text);
    return value === undefined
      ? 'Bitte ein Maß eingeben, zum Beispiel 2800.'
      : update({ elevation: value });
  });
  const height = useDraft(formatMm(level.height), (text) => {
    const value = parseMm(text);
    return value === undefined || value <= 0
      ? 'Die Höhe muss größer als 0 sein.'
      : update({ height: value });
  });
  const error = name.error ?? elevation.error ?? height.error;
  const errorId = `${id}-error`;
  const control = (label: string, draft: ReturnType<typeof useDraft>) => ({
    ...draft.input,
    disabled,
    'aria-label': `${label} von ${level.name}`,
    'aria-invalid': draft.error !== undefined,
    'aria-describedby': draft.error === undefined ? undefined : errorId,
  });

  return (
    <>
      <tr>
        <td>
          <Input {...control('Name', name)} />
        </td>
        <td>
          <Input
            {...control('Lage', elevation)}
            inputMode="decimal"
            className="text-right tabular-nums"
          />
        </td>
        <td>
          <Input
            {...control('Höhe', height)}
            inputMode="decimal"
            className="text-right tabular-nums"
          />
        </td>
        <td>
          <Button
            variant="ghost"
            size="icon-sm"
            disabled={disabled}
            aria-label={`${level.name} löschen`}
            onClick={() => onError(attempt(() => session.execute({ type: 'removeLevel', id })))}
          >
            <Trash2Icon />
          </Button>
        </td>
      </tr>
      {error !== undefined && (
        <tr>
          <td colSpan={4} id={errorId} className="text-xs text-destructive">
            {error}
          </td>
        </tr>
      )}
    </>
  );
}
