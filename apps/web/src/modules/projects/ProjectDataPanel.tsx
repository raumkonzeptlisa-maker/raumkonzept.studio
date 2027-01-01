import type { Project } from '@interior-studio/core';
import { formatDateTime } from '@/app/format';
import { attempt, STATUS_LABELS, STATUSES } from '@/app/texts';
import { Field } from '@/ui/field';
import { Input } from '@/ui/input';
import { NativeSelect, NativeSelectOption } from '@/ui/native-select';
import { Textarea } from '@/ui/textarea';
import { useDraft } from './drafts';
import { projectOf, useOpenProject } from './project-context';

export function ProjectDataPanel() {
  const { session, document, otherNumbers } = useOpenProject();
  const project = projectOf(document);
  const disabled = !session.editable;

  const title = useDraft(project.title, (text) => {
    const value = text.trim();
    if (!value) return 'Ein Titel ist nötig.';
    return attempt(() => session.execute({ type: 'updateProject', changes: { title: value } }));
  });
  const number = useDraft(project.number, (text) => {
    const value = text.trim();
    if (!value) return 'Eine Projektnummer ist nötig.';
    if (otherNumbers.has(value)) return 'Diese Nummer trägt schon ein anderes Projekt.';
    return attempt(() => session.execute({ type: 'updateProject', changes: { number: value } }));
  });
  const notes = useDraft(project.notes ?? '', (text) =>
    attempt(() => session.execute({ type: 'updateProject', changes: { notes: text || null } })),
  );

  return (
    <div className="grid max-w-3xl gap-4 p-4">
      <Field label="Titel" error={title.error}>
        {(control) => <Input {...control} {...title.input} disabled={disabled} />}
      </Field>
      <div className="grid grid-cols-[repeat(auto-fit,minmax(11rem,1fr))] gap-4">
        <Field label="Projektnummer" error={number.error}>
          {(control) => <Input {...control} {...number.input} disabled={disabled} />}
        </Field>
        <Field label="Status">
          {(control) => (
            <NativeSelect
              {...control}
              disabled={disabled}
              value={project.status}
              onChange={(event) =>
                session.execute({
                  type: 'updateProject',
                  changes: { status: event.target.value as Project['status'] },
                })
              }
            >
              {STATUSES.map((status) => (
                <NativeSelectOption key={status} value={status}>
                  {STATUS_LABELS[status]}
                </NativeSelectOption>
              ))}
            </NativeSelect>
          )}
        </Field>
      </div>
      <Field label="Notizen" error={notes.error}>
        {(control) => (
          <Textarea {...control} {...notes.input} disabled={disabled} className="min-h-32" />
        )}
      </Field>
      <p className="text-xs text-muted-foreground">
        Angelegt {formatDateTime(project.createdAt)} · Geändert {formatDateTime(project.updatedAt)}
      </p>
    </div>
  );
}
