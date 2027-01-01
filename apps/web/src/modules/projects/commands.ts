import type { ProjectSession } from '@interior-studio/io';
import type { DockviewApi } from 'dockview-react';
import {
  ArrowDownToLineIcon,
  ArrowLeftToLineIcon,
  ArrowRightToLineIcon,
  ArrowUpToLineIcon,
  DownloadIcon,
  LayoutDashboardIcon,
  Redo2Icon,
  Undo2Icon,
  UserRoundXIcon,
  type LucideIcon,
} from 'lucide-react';
import { commitDrafts, discardDrafts } from './drafts';
import { projectOf } from './project-context';
import { movePanel, resetLayout, type Side, type WorkspaceId } from './layout';

export interface CommandContext {
  session: ProjectSession;
  layout: DockviewApi | undefined;
  workspace: WorkspaceId;
  exportProject: (options?: { withoutClient: boolean }) => void;
}

/**
 * Jeder Befehl des Arbeitsbereichs steht genau einmal hier. Werkzeugleiste, Menü und Tastatur
 * lesen diese Liste. So kann keine Schaltfläche ohne Funktion entstehen (ADR-0008).
 */
export interface UiCommand {
  id: string;
  label: string;
  icon: LucideIcon;
  group: 'toolbar' | 'move' | 'layout';
  /** Tasten mit Strg oder Cmd, `shift+` davor mit Umschalttaste. Die erste wird angezeigt. */
  keys?: string[];
  enabled: (context: CommandContext) => boolean;
  run: (context: CommandContext) => void;
}

const move = (side: Side, label: string, icon: LucideIcon): UiCommand => ({
  id: `move-${side}`,
  label,
  icon,
  group: 'move',
  enabled: ({ layout }) => layout !== undefined && layout.panels.length > 1,
  run: ({ layout }) => layout && movePanel(layout, side),
});

export const COMMANDS: readonly UiCommand[] = [
  {
    id: 'undo',
    label: 'Rückgängig',
    icon: Undo2Icon,
    group: 'toolbar',
    keys: ['z'],
    enabled: ({ session }) => session.canUndo,
    run: ({ session }) => {
      // Eine begonnene Eingabe ist der jüngste Schritt und wird als erster zurückgenommen.
      commitDrafts();
      discardDrafts();
      session.undo();
    },
  },
  {
    id: 'redo',
    label: 'Wiederholen',
    icon: Redo2Icon,
    group: 'toolbar',
    keys: ['shift+z', 'y'],
    enabled: ({ session }) => session.canRedo,
    run: ({ session }) => {
      commitDrafts();
      discardDrafts();
      session.redo();
    },
  },
  {
    id: 'export',
    label: 'Exportieren',
    icon: DownloadIcon,
    group: 'toolbar',
    enabled: () => true,
    run: ({ exportProject }) => exportProject(),
  },
  {
    id: 'export-without-client',
    label: 'Ohne Kundendaten exportieren',
    icon: UserRoundXIcon,
    group: 'toolbar',
    enabled: ({ session }) => projectOf(session.getState().history.document).clientId !== undefined,
    run: ({ exportProject }) => exportProject({ withoutClient: true }),
  },
  move('left', 'Aktives Panel an den linken Rand', ArrowLeftToLineIcon),
  move('right', 'Aktives Panel an den rechten Rand', ArrowRightToLineIcon),
  move('top', 'Aktives Panel an den oberen Rand', ArrowUpToLineIcon),
  move('bottom', 'Aktives Panel an den unteren Rand', ArrowDownToLineIcon),
  {
    id: 'reset-layout',
    label: 'Anordnung zurücksetzen',
    icon: LayoutDashboardIcon,
    group: 'layout',
    enabled: ({ layout }) => layout !== undefined,
    run: ({ layout, workspace }) => layout && resetLayout(layout, workspace),
  },
];

interface KeyPress {
  key: string;
  ctrlKey: boolean;
  metaKey: boolean;
  shiftKey: boolean;
  altKey: boolean;
}

export function commandForKey(event: KeyPress): UiCommand | undefined {
  if (!(event.ctrlKey || event.metaKey) || event.altKey) return undefined;
  const pressed = `${event.shiftKey ? 'shift+' : ''}${event.key.toLowerCase()}`;
  return COMMANDS.find((command) => command.keys?.includes(pressed));
}

export function shortcutLabel(command: UiCommand, mac: boolean): string | undefined {
  const key = command.keys?.[0];
  if (key === undefined) return undefined;
  const shift = key.startsWith('shift+');
  const letter = key.replace('shift+', '').toUpperCase();
  if (mac) return `${shift ? '⇧' : ''}⌘${letter}`;
  return `Strg+${shift ? 'Umschalt+' : ''}${letter}`;
}
