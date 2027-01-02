import { newId, type View } from '@interior-studio/core';
import { PlusIcon, RefreshCwIcon, Trash2Icon } from 'lucide-react';
import { useState } from 'react';
import { attempt } from '@/app/texts';
import { setPlan, usePlan } from '@/modules/plan/plan-state';
import { useDraft } from '@/modules/projects/drafts';
import { Button } from '@/ui/button';
import { Input } from '@/ui/input';

/** Gespeicherte Blickwinkel mit ihrem Schnitt. Sie gehören zum Projekt. */
export function ViewsPanel() {
  const { session, document, plan, camera, cut } = usePlan();
  const [error, setError] = useState<string>();
  const views = Object.values(document.entities.views);
  const run = (command: Parameters<typeof session.execute>[0]) => {
    const problem = attempt(() => session.execute(command));
    setError(problem);
    return problem;
  };
  const save = () =>
    plan &&
    camera &&
    run({
      type: 'addView',
      id: newId(),
      view: {
        name: `Ansicht ${views.length + 1}`,
        levelId: plan.level.id,
        camera,
        ...(cut && { cut }),
      },
    });
  return (
    <div className="grid content-start gap-3 p-4">
      {views.length === 0 ? (
        <p className="text-muted-foreground">
          Noch keine Ansicht gespeichert. Gespeichert werden Blickwinkel und Schnitt.
        </p>
      ) : (
        <ul className="grid gap-2">
          {views.map((view) => (
            <ViewRow
              key={view.id}
              view={view}
              run={run}
              onUpdate={
                camera && plan?.level.id === view.levelId
                  ? () =>
                      run({
                        type: 'updateView',
                        id: view.id,
                        changes: { camera, cut: cut ?? null },
                      })
                  : undefined
              }
            />
          ))}
        </ul>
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
        disabled={!session.editable || !camera}
        title={camera ? undefined : 'Zuerst das Modell öffnen'}
        onClick={save}
      >
        <PlusIcon /> Ansicht speichern
      </Button>
    </div>
  );
}

interface RowProps {
  view: View;
  run: (
    command: Parameters<ReturnType<typeof usePlan>['session']['execute']>[0],
  ) => string | undefined;
  onUpdate: (() => void) | undefined;
}
function ViewRow({ view, run, onUpdate }: RowProps) {
  const { session } = usePlan();
  const name = useDraft(view.name, (text) =>
    text.trim()
      ? run({ type: 'updateView', id: view.id, changes: { name: text.trim() } })
      : 'Ein Name ist nötig.',
  );
  const show = () =>
    setPlan({
      levelId: view.levelId,
      camera: view.camera,
      cut: view.cut,
      selection: undefined,
      walking: view.camera.fov > 55,
    });
  return (
    <li className="grid gap-1">
      <div className="flex items-center gap-1">
        <Input
          {...name.input}
          aria-label="Name der Ansicht"
          aria-invalid={name.error !== undefined}
          disabled={!session.editable}
          className="min-w-0 flex-1"
        />
        <Button variant="outline" size="sm" aria-label={`${view.name} zeigen`} onClick={show}>
          Zeigen
        </Button>
        <Button
          variant="ghost"
          size="icon-sm"
          aria-label={`${view.name} auf den jetzigen Blick ändern`}
          title="Auf den jetzigen Blick ändern"
          disabled={!session.editable || !onUpdate}
          onClick={onUpdate}
        >
          <RefreshCwIcon />
        </Button>
        <Button
          variant="ghost"
          size="icon-sm"
          aria-label={`${view.name} löschen`}
          title="Löschen"
          disabled={!session.editable}
          onClick={() => run({ type: 'removeView', id: view.id })}
        >
          <Trash2Icon />
        </Button>
      </div>
      {name.error !== undefined && <p className="text-xs text-destructive">{name.error}</p>}
    </li>
  );
}
