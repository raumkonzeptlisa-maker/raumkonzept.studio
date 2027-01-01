import type { ProjectStore, ProjectSummary } from '@interior-studio/io';
import { useState, type FormEvent } from 'react';
import { openProject } from '@/app/route';
import { createProject, suggestNumber } from '@/modules/projects/project-actions';
import { Button } from '@/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/ui/dialog';
import { Field } from '@/ui/field';
import { Input } from '@/ui/input';

interface Props {
  store: ProjectStore;
  projects: readonly ProjectSummary[];
  onClose: () => void;
}

export function NewProjectDialog({ store, projects, onClose }: Props) {
  const [title, setTitle] = useState('');
  const [number, setNumber] = useState(() => suggestNumber(projects));
  const [submitted, setSubmitted] = useState(false);
  const [saving, setSaving] = useState(false);
  const [failure, setFailure] = useState<string>();

  const values = { title: title.trim(), number: number.trim() };
  const titleError = values.title ? undefined : 'Ein Titel ist nötig.';
  const numberError = !values.number
    ? 'Eine Projektnummer ist nötig.'
    : projects.some((project) => project.number === values.number)
      ? 'Diese Nummer trägt schon ein anderes Projekt.'
      : undefined;

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    setSubmitted(true);
    if (titleError || numberError || saving) return;
    setSaving(true);
    try {
      openProject(await createProject(store, values));
    } catch (error) {
      setFailure(`Das Projekt ließ sich nicht speichern: ${String(error)}`);
      setSaving(false);
    }
  };

  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="max-w-md">
        <form noValidate onSubmit={(event) => void submit(event)} className="grid gap-4">
          <DialogHeader>
            <DialogTitle>Projekt anlegen</DialogTitle>
            <DialogDescription>Beides lässt sich später ändern.</DialogDescription>
          </DialogHeader>
          <Field label="Titel" error={submitted ? titleError : undefined}>
            {(control) => (
              <Input
                {...control}
                required
                value={title}
                onChange={(event) => setTitle(event.target.value)}
              />
            )}
          </Field>
          <Field label="Projektnummer" error={submitted ? numberError : undefined}>
            {(control) => (
              <Input
                {...control}
                required
                value={number}
                onChange={(event) => setNumber(event.target.value)}
              />
            )}
          </Field>
          {failure !== undefined && (
            <p role="alert" className="text-destructive">
              {failure}
            </p>
          )}
          <DialogFooter>
            <Button type="button" variant="outline" onClick={onClose}>
              Abbrechen
            </Button>
            <Button type="submit" disabled={saving}>
              Anlegen
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
