import type { History, Step } from '@interior-studio/core';
import { formatDateTime } from '@/app/format';
import { describeCommand } from '@/app/texts';
import { useOpenProject } from './project-context';

const SHOWN = 50;

function take(steps: History['undoable']): Step[] {
  const result: Step[] = [];
  for (let node = steps; node && result.length < SHOWN; node = node.rest) result.push(node.step);
  return result;
}

export function HistoryPanel() {
  const { history } = useOpenProject();
  const undone = take(history.redoable).reverse();
  const done = take(history.undoable);

  if (undone.length + done.length === 0) {
    return (
      <p className="p-4 text-muted-foreground">
        Seit dem Öffnen gibt es keine Änderung. Der Verlauf beginnt mit jedem Öffnen neu.
      </p>
    );
  }
  return (
    <ol className="divide-y px-4 py-2">
      {undone.map((step, index) => (
        <Entry key={`undone-${index}`} step={step} undone />
      ))}
      {done.map((step, index) => (
        <Entry key={`done-${done.length - index}`} step={step} />
      ))}
    </ol>
  );
}

function Entry({ step, undone = false }: { step: Step; undone?: boolean }) {
  return (
    <li className="flex items-baseline justify-between gap-3 py-1.5">
      <span className={undone ? 'text-muted-foreground line-through' : ''}>
        {describeCommand(step.command)}
        {undone && <span className="sr-only"> (zurückgenommen)</span>}
      </span>
      <time dateTime={step.at} className="shrink-0 text-xs text-muted-foreground tabular-nums">
        {formatDateTime(step.at)}
      </time>
    </li>
  );
}
