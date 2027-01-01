import type { Project } from '@interior-studio/core';
import { STATUS_LABELS } from '@/app/texts';

const COLORS: Record<Project['status'], string> = {
  draft: 'bg-muted-foreground',
  offer: 'bg-warning',
  ordered: 'bg-primary',
  production: 'bg-primary',
  installed: 'bg-success',
  archived: 'bg-border',
};

/** Die Farbe ergänzt den Text nur, sie ersetzt ihn nie. */
export function StatusBadge({ status }: { status: Project['status'] }) {
  return (
    <span className="inline-flex items-center gap-2">
      <span aria-hidden className={`size-2 rounded-full ${COLORS[status]}`} />
      {STATUS_LABELS[status]}
    </span>
  );
}
