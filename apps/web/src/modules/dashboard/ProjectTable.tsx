import type { ProjectSummary } from '@interior-studio/io';
import { ArrowDownIcon, ArrowUpIcon, EllipsisIcon } from 'lucide-react';
import { formatDateTime } from '@/app/format';
import { projectHref } from '@/app/route';
import { restoredStatus, STATUS_LABELS } from '@/app/texts';
import { Button } from '@/ui/button';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/ui/dropdown-menu';
import { clientOf, type SortKey, type Sorting } from './project-list';
import { StatusBadge } from './StatusBadge';

export type RowAction =
  'duplicate' | 'export' | 'export-without-client' | 'archive' | 'restore' | 'delete';

const COLUMNS: { key: SortKey; label: string; className: string }[] = [
  { key: 'number', label: 'Nummer', className: 'w-28' },
  { key: 'title', label: 'Titel', className: '' },
  { key: 'client', label: 'Kunde', className: 'w-56' },
  { key: 'status', label: 'Status', className: 'w-36' },
  { key: 'updatedAt', label: 'Geändert', className: 'w-44' },
];

interface Props {
  projects: readonly ProjectSummary[];
  sorting: Sorting;
  onSort: (key: SortKey) => void;
  onAction: (action: RowAction, project: ProjectSummary) => void;
}

export function ProjectTable({ projects, sorting, onSort, onAction }: Props) {
  return (
    <table className="w-full text-left">
      <thead className="border-b text-xs text-muted-foreground">
        <tr>
          {COLUMNS.map(({ key, label, className }) => {
            const active = sorting.key === key;
            const Icon = sorting.descending ? ArrowDownIcon : ArrowUpIcon;
            return (
              <th
                key={key}
                className={className}
                aria-sort={active ? (sorting.descending ? 'descending' : 'ascending') : 'none'}
              >
                <Button
                  variant="ghost"
                  size="xs"
                  className="-ml-2 font-medium"
                  onClick={() => onSort(key)}
                >
                  {label}
                  {active && <Icon aria-hidden />}
                </Button>
              </th>
            );
          })}
          <th className="w-10">
            <span className="sr-only">Aktionen</span>
          </th>
        </tr>
      </thead>
      <tbody className="divide-y">
        {projects.map((project) => (
          <tr key={project.id} className="hover:bg-muted/60">
            <td className="py-2 text-muted-foreground tabular-nums">{project.number}</td>
            <td className="max-w-0 py-2 pr-4">
              <a
                href={projectHref(project.id)}
                className="block truncate rounded-sm text-base font-medium outline-none hover:underline focus-visible:ring-2 focus-visible:ring-ring"
              >
                {project.title}
              </a>
            </td>
            <td className="max-w-0 truncate py-2 pr-4 text-muted-foreground">
              {clientOf(project)}
            </td>
            <td className="py-2">
              <StatusBadge status={project.status} />
            </td>
            <td className="py-2 text-muted-foreground tabular-nums">
              {formatDateTime(project.updatedAt)}
            </td>
            <td className="py-1">
              <RowMenu project={project} onAction={onAction} />
            </td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}

function RowMenu({ project, onAction }: { project: ProjectSummary } & Pick<Props, 'onAction'>) {
  const item = (action: RowAction, label: string) => (
    <DropdownMenuItem onSelect={() => onAction(action, project)}>{label}</DropdownMenuItem>
  );
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button variant="ghost" size="icon-sm" aria-label={`Aktionen für ${project.title}`}>
          <EllipsisIcon />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end">
        {item('duplicate', 'Duplizieren')}
        {item('export', 'Als .istudio exportieren')}
        {project.client && item('export-without-client', 'Ohne Kundendaten exportieren')}
        {project.status === 'archived'
          ? item('restore', `Wiederherstellen (${STATUS_LABELS[restoredStatus(project)]})`)
          : item('archive', 'Archivieren')}
        <DropdownMenuSeparator />
        {item('delete', 'Löschen …')}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
