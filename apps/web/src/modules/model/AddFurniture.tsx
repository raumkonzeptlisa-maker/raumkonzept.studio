import {
  FURNITURE_TEMPLATES,
  mountingHeight,
  type LevelPlan,
  type TemplateId,
} from '@interior-studio/core';
import { ArmchairIcon } from 'lucide-react';
import { useState } from 'react';
import { attempt } from '@/app/texts';
import { Button } from '@/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from '@/ui/dialog';
import { Input } from '@/ui/input';
import { useAddBody } from './AddBox';
import { findFurniture, furnitureFrom } from './furniture-search';

export function AddFurniture({ plan }: { plan: LevelPlan }) {
  const { add, blocked, disabled } = useAddBody(plan);
  const [open, setOpen] = useState(false);
  const [text, setText] = useState('');
  const [error, setError] = useState<string>();
  const groups = findFurniture(text);
  const show = (next: boolean) => {
    setOpen(next);
    setText('');
    setError(undefined);
  };
  const place = (id: TemplateId) => {
    const problem = attempt(() =>
      add(furnitureFrom(id), undefined, mountingHeight(id, plan.level.height)),
    );
    if (problem) setError(problem);
    else show(false);
  };
  return (
    <Dialog open={open} onOpenChange={show}>
      <DialogTrigger asChild>
        <Button
          variant="ghost"
          size="sm"
          disabled={disabled}
          title={blocked ?? 'Stellt ein Möbel auf, das sich in Maßen und Aufteilung ändern lässt'}
        >
          <ArmchairIcon /> Möbel
        </Button>
      </DialogTrigger>
      <DialogContent className="max-h-[85vh] grid-rows-[auto_auto_1fr] sm:max-w-2xl">
        <DialogHeader>
          <DialogTitle>Möbel aufstellen</DialogTitle>
          <DialogDescription>
            Maße, Aufteilung und Materialien lassen sich danach ändern.
          </DialogDescription>
        </DialogHeader>
        <Input
          type="search"
          aria-label="Möbel suchen"
          placeholder="Zum Beispiel Sofa, Küche oder Lampe"
          value={text}
          onChange={(event) => setText(event.target.value)}
        />
        <div className="grid min-h-0 content-start gap-4 overflow-y-auto pr-1">
          {error !== undefined && (
            <p role="alert" className="text-destructive">
              {error}
            </p>
          )}
          {groups.length === 0 && (
            <p className="text-muted-foreground">
              Kein Möbel passt dazu. Eigene Modelle kommen über die Bibliothek ins Projekt.
            </p>
          )}
          {groups.map(({ label, ids }) => (
            <section key={label} className="grid gap-2">
              <h3 className="font-medium">{label}</h3>
              <ul className="grid grid-cols-[repeat(auto-fill,minmax(10.5rem,1fr))] gap-1.5">
                {ids.map((id) => {
                  const { name, size } = FURNITURE_TEMPLATES[id];
                  return (
                    <li key={id}>
                      <Button
                        variant="outline"
                        className="h-auto w-full flex-col items-start gap-0 py-1.5 whitespace-normal"
                        onClick={() => place(id)}
                      >
                        <span className="text-left">{name}</span>
                        <span className="text-xs font-normal text-muted-foreground tabular-nums">
                          {size
                            .map((value) => value / 10)
                            .join(' × ')
                            .replaceAll('.', ',')}{' '}
                          cm
                        </span>
                      </Button>
                    </li>
                  );
                })}
              </ul>
            </section>
          ))}
        </div>
      </DialogContent>
    </Dialog>
  );
}
