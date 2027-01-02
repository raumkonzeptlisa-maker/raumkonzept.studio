import {
  appointmentFieldsSchema,
  newId,
  TASK_STATUS,
  taskFieldsSchema,
  type AppointmentFields,
  type TaskFields,
} from '@interior-studio/core';
import { safeFileName } from '@interior-studio/io';
import { useState, type FormEvent } from 'react';
import { messageOf } from '@/app/texts';
import { isConflict, registerFailure } from '@/modules/clients/places';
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
import { Field } from '@/ui/field';
import { Input } from '@/ui/input';
import { NativeSelect, NativeSelectOption } from '@/ui/native-select';
import { Textarea } from '@/ui/textarea';
import {
  addDays,
  formatDay,
  formatWhen,
  fromLocalInput,
  localDay,
  TASK_STATUS_LABELS,
  toLocalInput,
  type Item,
} from './agenda';
import { calendarFile } from './ics';
import type { Planning, PlanningPlace } from './places';

type Kind = Item['kind'];
type Fields = TaskFields | AppointmentFields;

const WORDS = {
  task: { name: 'Aufgabe', create: 'Aufgabe anlegen', open: 'Aufgabe' },
  appointment: { name: 'Termin', create: 'Termin anlegen', open: 'Termin' },
} satisfies Record<Kind, object>;

const HOUR = 3_600_000;

/** Ein Termin beginnt als Vorschlag zur nächsten vollen Stunde und dauert eine Stunde. */
function emptyFields(kind: Kind, link: Partial<Record<'projectId' | 'clientId', string>>): Fields {
  const common = { title: '', notes: '', projectId: '', clientId: '', ...link };
  if (kind === 'task') return { ...common, status: 'open', dueOn: '', assigneeId: '' };
  const start = Math.ceil(Date.now() / HOUR) * HOUR;
  const iso = (time: number) => new Date(time).toISOString();
  return { ...common, allDay: false, start: iso(start), end: iso(start + HOUR), location: '' };
}

interface Props {
  place: PlanningPlace;
  planning: Planning;
  kind: Kind;
  /** Fehlt beim Anlegen. */
  item: Item | undefined;
  /** Im Projekt steht die Zugehörigkeit fest und ist nicht zu sehen. */
  projectId?: string | undefined;
  refresh: () => Promise<Planning | undefined>;
  onClose: (text?: string) => void;
}

export function EntryDialog(props: Props) {
  const { place, planning, kind, item, projectId, refresh, onClose } = props;
  // Die Fassung, auf der das Formular beruht. Ein neuer Stand ersetzt sie nur nach einem Konflikt.
  const [base, setBase] = useState(item);
  const [notice, setNotice] = useState<string>();
  const [asking, setAsking] = useState(false);
  const words = WORDS[kind];
  const register = place[kind === 'task' ? 'tasks' : 'appointments'] as PlanningPlace['tasks'];
  const [initial] = useState(() => emptyFields(kind, projectId ? { projectId } : {}));
  const fields = base?.entry.fields ?? initial;
  const title = base?.entry.fields.title ?? '';

  const canEdit =
    !base || (base.kind === 'task' ? place.canEditTask(base.entry) : place.canEditAppointments);
  const canDelete =
    base && (base.kind === 'task' ? place.canDeleteTask(base.entry) : place.canEditAppointments);

  /** Holt nach einem Konflikt den neuen Stand. Gibt es den Eintrag nicht mehr, steht das da. */
  const takeLatest = async (error: unknown, own?: Fields) => {
    const latest = await refresh();
    const entries = kind === 'task' ? latest?.tasks : latest?.appointments;
    const entry = entries?.find(({ id }) => id === base?.entry.id);
    if (!latest) return setNotice(messageOf(error));
    if (!entry) return setNotice(`${words.name} „${title}“ gibt es nicht mehr.`);
    const unsaved = own ? describeChanges(own, fields, entry.fields, place, latest) : [];
    setBase({ kind, entry } as Item);
    setNotice(
      `${registerFailure(error)} Hier steht jetzt der neue Stand.` +
        (own ? ` Nicht gespeichert wurde: ${unsaved.join(', ') || 'nichts'}.` : ''),
    );
  };

  const save = async (next: Fields) => {
    setNotice(undefined);
    try {
      if (base) await register.update(base.entry.id, base.entry.version, next as TaskFields);
      else await register.create(newId(), next as TaskFields);
    } catch (error) {
      if (!base || !isConflict(error)) throw error;
      return takeLatest(error, next);
    }
    await refresh();
    onClose(`„${next.title}“ wurde gespeichert.`);
  };

  const remove = async () => {
    if (!base) return;
    setNotice(undefined);
    try {
      await register.remove(base.entry.id, base.entry.version);
    } catch (error) {
      if (isConflict(error)) return takeLatest(error);
      return setNotice(registerFailure(error));
    }
    await refresh();
    onClose(`„${title}“ wurde gelöscht.`);
  };

  const exportCalendar = () => {
    if (base?.kind !== 'appointment') return;
    const content = new Blob([calendarFile(base.entry)], { type: 'text/calendar' });
    saveFile(safeFileName(title, '.ics'), content).catch((error: unknown) =>
      setNotice(messageOf(error)),
    );
  };

  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="max-h-[90vh] max-w-2xl overflow-auto">
        <DialogHeader>
          <DialogTitle>{base ? words.open : words.create}</DialogTitle>
          <DialogDescription>
            {place.label}
            {!canEdit && ' · nur zum Lesen'}
          </DialogDescription>
        </DialogHeader>
        {notice !== undefined && (
          <p role="alert" className="rounded-md border p-3">
            {notice}
          </p>
        )}
        <EntryForm
          key={base?.entry.version ?? 0}
          {...{ kind, fields, place, planning, readOnly: !canEdit, onSubmit: save }}
          showProject={projectId === undefined}
          submitLabel={base ? 'Speichern' : words.create}
        />
        {base && (
          <div className="flex flex-wrap gap-3">
            {base.kind === 'appointment' && (
              <Button variant="outline" onClick={exportCalendar}>
                Als Kalenderdatei ausgeben
              </Button>
            )}
            {canDelete && (
              <Button variant="outline" onClick={() => setAsking(true)}>
                {words.name} löschen …
              </Button>
            )}
          </div>
        )}
        <AlertDialog open={asking} onOpenChange={setAsking}>
          <AlertDialogContent>
            <AlertDialogHeader>
              <AlertDialogTitle>„{title}“ löschen?</AlertDialogTitle>
              <AlertDialogDescription>
                Das lässt sich nicht rückgängig machen.
              </AlertDialogDescription>
            </AlertDialogHeader>
            <AlertDialogFooter>
              <AlertDialogCancel>Abbrechen</AlertDialogCancel>
              <AlertDialogAction variant="destructive" onClick={() => void remove()}>
                Endgültig löschen
              </AlertDialogAction>
            </AlertDialogFooter>
          </AlertDialogContent>
        </AlertDialog>
      </DialogContent>
    </Dialog>
  );
}

/** Was die Person eingegeben hat und der neue Stand nicht enthält. */
function describeChanges(
  own: Fields,
  before: Fields,
  latest: Fields,
  place: PlanningPlace,
  { links, people }: Planning,
): string[] {
  const read = (fields: Fields): Record<string, string> => {
    const common = { Titel: fields.title, Notiz: fields.notes };
    const linked = Object.fromEntries(
      place.links.map(({ field, label }) => [
        label,
        links.find((link) => link.field === field && link.id === fields[field])?.label ?? 'ohne',
      ]),
    );
    return 'dueOn' in fields
      ? {
          ...common,
          ...linked,
          Status: TASK_STATUS_LABELS[fields.status],
          'Fällig am': fields.dueOn ? formatDay(fields.dueOn) : 'ohne',
          Zuständig: people.find(({ id }) => id === fields.assigneeId)?.name ?? 'niemand',
        }
      : { ...common, ...linked, Zeit: formatWhen(fields), Ort: fields.location };
  };
  const [mine, old, now] = [read(own), read(before), read(latest)];
  return Object.keys(mine)
    .filter((key) => mine[key] !== old[key] && mine[key] !== now[key])
    .map((key) => `${key} „${mine[key]}“`);
}

interface FormProps {
  kind: Kind;
  fields: Fields;
  place: PlanningPlace;
  planning: Planning;
  showProject: boolean;
  readOnly: boolean;
  submitLabel: string;
  onSubmit: (fields: Fields) => Promise<void>;
}

function EntryForm(props: FormProps) {
  const { kind, fields, place, planning, showProject, readOnly, submitLabel, onSubmit } = props;
  const [busy, setBusy] = useState(false);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [time, setTime] = useState(() =>
    'allDay' in fields
      ? { allDay: fields.allDay, start: fields.start, end: fields.end }
      : undefined,
  );

  // Im Projekt steht fest, zu welchem Projekt ein Eintrag gehört.
  const shownLinks = place.links.filter(({ field }) => showProject || field !== 'projectId');

  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    const text = (name: string) => String(data.get(name) ?? '');
    const common = {
      title: text('title'),
      notes: text('notes'),
      projectId: fields.projectId,
      clientId: fields.clientId,
      ...Object.fromEntries(shownLinks.map(({ field }) => [field, text(field)])),
    };
    const result =
      kind === 'task'
        ? taskFieldsSchema.safeParse({
            ...common,
            status: text('status'),
            dueOn: text('dueOn'),
            assigneeId: text('assignee'),
          })
        : appointmentFieldsSchema.safeParse({ ...common, ...time, location: text('location') });
    if (!result.success) {
      const title = result.error.issues.some(({ path }) => path[0] === 'title');
      const order = time && time.start !== '' && time.end !== '' && time.end < time.start;
      setErrors({
        ...(title && { title: 'Ein Titel ist nötig.' }),
        ...(time?.start === '' && { start: 'Dieses Datum ist nicht vollständig.' }),
        ...(time?.end === '' && { end: 'Dieses Datum ist nicht vollständig.' }),
        ...(order && { end: 'Das Ende liegt vor dem Beginn.' }),
        ...(!title && time === undefined && { form: 'Diese Angaben sind nicht zulässig.' }),
      });
      return;
    }
    setErrors({});
    setBusy(true);
    try {
      await onSubmit(result.data);
    } catch (error) {
      setErrors({ form: registerFailure(error) });
    } finally {
      setBusy(false);
    }
  };

  return (
    <form noValidate className="grid gap-4" onSubmit={(event) => void submit(event)}>
      <Field label="Titel" error={errors.title}>
        {(control) => (
          <Input
            name="title"
            maxLength={200}
            autoComplete="off"
            required
            readOnly={readOnly}
            defaultValue={fields.title}
            {...control}
          />
        )}
      </Field>
      {time && <TimeFields {...{ time, setTime, errors, readOnly }} />}
      <div className="grid grid-cols-[repeat(auto-fit,minmax(13rem,1fr))] gap-4">
        {'dueOn' in fields ? (
          <>
            <Field label="Status">
              {(control) => (
                <NativeSelect
                  name="status"
                  defaultValue={fields.status}
                  disabled={readOnly}
                  {...control}
                >
                  {TASK_STATUS.map((status) => (
                    <NativeSelectOption key={status} value={status}>
                      {TASK_STATUS_LABELS[status]}
                    </NativeSelectOption>
                  ))}
                </NativeSelect>
              )}
            </Field>
            <Field label="Fällig am">
              {(control) => (
                <Input
                  name="dueOn"
                  type="date"
                  readOnly={readOnly}
                  defaultValue={fields.dueOn}
                  {...control}
                />
              )}
            </Field>
            {place.orgId !== undefined && (
              <Field label="Zuständig">
                {(control) => (
                  <NativeSelect
                    name="assignee"
                    defaultValue={fields.assigneeId}
                    disabled={readOnly}
                    {...control}
                  >
                    <NativeSelectOption value="">Niemand</NativeSelectOption>
                    {planning.people.map(({ id, name }) => (
                      <NativeSelectOption key={id} value={id}>
                        {name}
                      </NativeSelectOption>
                    ))}
                  </NativeSelect>
                )}
              </Field>
            )}
          </>
        ) : (
          <Field label="Ort">
            {(control) => (
              <Input
                name="location"
                maxLength={200}
                autoComplete="off"
                readOnly={readOnly}
                defaultValue={fields.location}
                {...control}
              />
            )}
          </Field>
        )}
        {shownLinks.map(({ field, label }) => (
          <Field key={field} label={label}>
            {(control) => (
              <NativeSelect
                name={field}
                defaultValue={fields[field]}
                disabled={readOnly}
                {...control}
              >
                <NativeSelectOption value="">Ohne {label}</NativeSelectOption>
                {planning.links
                  .filter((link) => link.field === field)
                  .filter(({ id, archived }) => !archived || id === fields[field])
                  .map((link) => (
                    <NativeSelectOption key={link.id} value={link.id}>
                      {link.label}
                    </NativeSelectOption>
                  ))}
              </NativeSelect>
            )}
          </Field>
        ))}
      </div>
      <Field label="Notiz">
        {(control) => (
          <Textarea
            name="notes"
            maxLength={5000}
            readOnly={readOnly}
            defaultValue={fields.notes}
            {...control}
          />
        )}
      </Field>
      {errors.form !== undefined && (
        <p role="alert" className="text-destructive">
          {errors.form}
        </p>
      )}
      {!readOnly && (
        <Button type="submit" className="justify-self-start" disabled={busy}>
          {submitLabel}
        </Button>
      )}
    </form>
  );
}

interface Time {
  allDay: boolean;
  /** Leer, solange die Eingabe unvollständig ist. */
  start: string;
  end: string;
}

interface TimeProps {
  time: Time;
  setTime: (time: Time) => void;
  errors: Record<string, string>;
  readOnly: boolean;
}

function TimeFields({ time, setTime, errors, readOnly }: TimeProps) {
  const { allDay, start, end } = time;

  const switchAllDay = (next: boolean) => {
    const today = localDay(new Date());
    if (next) {
      const day = (iso: string) => (iso ? localDay(new Date(iso)) : today);
      return setTime({ allDay: true, start: day(start), end: day(end || start) });
    }
    const at = (day: string, hour: string) => fromLocalInput(`${day || today}T${hour}`);
    setTime({ allDay: false, start: at(start, '09:00'), end: at(end || start, '10:00') });
  };

  /** Wer den Beginn verschiebt, verschiebt den ganzen Termin. */
  const changeStart = (next: string) => {
    if (!next || !start || !end || end < start) return setTime({ ...time, start: next });
    const length = Date.parse(end) - Date.parse(start);
    const moved = allDay
      ? addDays(next, Math.round(length / (24 * HOUR)))
      : new Date(Date.parse(next) + length).toISOString();
    setTime({ allDay, start: next, end: moved });
  };

  const input = (
    label: string,
    value: string,
    onChange: (value: string) => void,
    error: string | undefined,
  ) => (
    <Field label={label} error={error}>
      {(control) => (
        <Input
          type={allDay ? 'date' : 'datetime-local'}
          readOnly={readOnly}
          value={allDay || !value ? value : toLocalInput(value)}
          onChange={(event) =>
            onChange(allDay ? event.target.value : fromLocalInput(event.target.value))
          }
          {...control}
        />
      )}
    </Field>
  );

  return (
    <>
      <label className="flex items-center gap-2 justify-self-start">
        <input
          type="checkbox"
          className="size-6 accent-primary"
          checked={allDay}
          disabled={readOnly}
          onChange={(event) => switchAllDay(event.target.checked)}
        />
        Ganztägig
      </label>
      <div className="grid grid-cols-[repeat(auto-fit,minmax(13rem,1fr))] gap-4">
        {input('Beginn', start, changeStart, errors.start)}
        {input('Ende', end, (next) => setTime({ ...time, end: next }), errors.end)}
      </div>
    </>
  );
}
