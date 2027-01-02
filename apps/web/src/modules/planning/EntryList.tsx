import { CalendarIcon } from 'lucide-react';
import { useRef } from 'react';
import { registerFailure } from '@/modules/clients/places';
import { formatDay, formatWhen, isOverdue, type Item } from './agenda';
import type { Planning, PlanningPlace } from './places';

interface Props {
  items: readonly Item[];
  place: PlanningPlace;
  planning: Planning;
  today: string;
  /** Im Projekt ist klar, wozu alles gehört. */
  showLink: boolean;
  label: string;
  onOpen: (item: Item) => void;
  refresh: () => Promise<unknown>;
  onNotice: (notice: { kind: 'info' | 'error'; text: string } | undefined) => void;
}

export function EntryList(props: Props) {
  const { items, place, planning, today, showLink, label, onOpen, refresh, onNotice } = props;
  const busy = useRef(new Set<string>());

  const toggle = async (item: Item & { kind: 'task' }) => {
    const { id, version, fields } = item.entry;
    // Ein zweiter Klick, bevor der erste gespeichert ist, träfe eine veraltete Fassung.
    if (busy.current.has(id)) return;
    busy.current.add(id);
    onNotice(undefined);
    const status = fields.status === 'done' ? 'open' : 'done';
    try {
      await place.tasks.update(id, version, { ...fields, status });
      const text = status === 'done' ? 'ist erledigt' : 'ist wieder offen';
      onNotice({ kind: 'info', text: `„${fields.title}“ ${text}.` });
    } catch (error) {
      onNotice({ kind: 'error', text: registerFailure(error) });
    }
    await refresh();
    busy.current.delete(id);
  };

  return (
    <ul aria-label={label} className="grid divide-y rounded-md border">
      {items.map((item) => {
        const { entry } = item;
        const { title } = entry.fields;
        const links = showLink
          ? planning.links.filter(({ field, id }) => id === entry.fields[field])
          : [];
        return (
          <li key={entry.id} className="flex items-start gap-3 px-3 py-2">
            {item.kind === 'task' ? (
              <input
                type="checkbox"
                className="mt-0.5 size-6 shrink-0 accent-primary"
                aria-label={`„${title}“ erledigt`}
                checked={item.entry.fields.status === 'done'}
                disabled={!place.canEditTask(item.entry)}
                onChange={() => void toggle(item)}
              />
            ) : (
              <CalendarIcon aria-hidden className="m-1 size-4 shrink-0 text-muted-foreground" />
            )}
            <div className="grid min-w-0 flex-1 justify-items-start gap-0.5">
              <button
                type="button"
                className="min-h-6 rounded-sm text-left text-base font-medium wrap-anywhere outline-none hover:underline focus-visible:ring-2 focus-visible:ring-ring"
                onClick={() => onOpen(item)}
              >
                {title}
              </button>
              <p className="flex flex-wrap gap-x-3 text-muted-foreground">
                <Details item={item} planning={planning} today={today} />
                {links.map(({ id, href, label }) => (
                  <a key={id} href={href} className="wrap-anywhere underline underline-offset-4">
                    {label}
                  </a>
                ))}
              </p>
            </div>
          </li>
        );
      })}
    </ul>
  );
}

function Details({ item, planning, today }: { item: Item; planning: Planning; today: string }) {
  if (item.kind === 'appointment') {
    const { fields } = item.entry;
    return (
      <>
        <span>{formatWhen(fields)}</span>
        {fields.location && <span className="wrap-anywhere">{fields.location}</span>}
      </>
    );
  }
  const { fields } = item.entry;
  const person = planning.people.find(({ id }) => id === fields.assigneeId);
  return (
    <>
      {fields.status === 'doing' && <span>In Arbeit</span>}
      {fields.dueOn && (
        <span className={isOverdue(fields, today) ? 'text-destructive' : undefined}>
          {isOverdue(fields, today) ? 'Überfällig seit' : 'Fällig am'} {formatDay(fields.dueOn)}
        </span>
      )}
      {person && <span>Zuständig: {person.name}</span>}
    </>
  );
}
