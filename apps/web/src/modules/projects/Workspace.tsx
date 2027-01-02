import {
  DockviewDefaultTab,
  DockviewReact,
  type DockviewApi,
  type DockviewTheme,
  type IDockviewHeaderActionsProps,
  type IDockviewPanelHeaderProps,
} from 'dockview-react';
import { ChevronLeftIcon, PanelsTopLeftIcon, XIcon } from 'lucide-react';
import { useEffect, useMemo, useState, type FunctionComponent } from 'react';
import { CrashBoundary } from '@/app/CrashBoundary';
import { Header } from '@/app/Header';
import {
  boardsHref,
  costsHref,
  DASHBOARD_HREF,
  modelHref,
  planHref,
  projectHref,
} from '@/app/route';
import { messageOf } from '@/app/texts';
import { StudioButton, StudioNotices } from '@/modules/studio/StudioControls';
import { onMenuCommand, setMenuState } from '@/platform/desktop';
import { Button } from '@/ui/button';
import {
  DropdownMenu,
  DropdownMenuCheckboxItem,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/ui/dropdown-menu';
import { Notice } from '@/ui/notice';
import { useAssistant } from '@/modules/assistant/use-assistant';
import {
  commandForKey,
  COMMANDS,
  shortcutLabel,
  type CommandContext,
  type UiCommand,
} from './commands';
import { commitDrafts } from './drafts';
import {
  PANELS,
  restoreLayout,
  saveLayout,
  togglePanel,
  WORKSPACES,
  type WorkspaceId,
} from './layout';
import { exportDocument, rescueDocument } from './project-actions';
import { projectOf, useOpenProject } from './project-context';

const MAC = /mac/i.test(navigator.userAgent);
const THEME: DockviewTheme = { name: 'interior-studio', className: 'dockview-theme-light panels' };

const COMPONENTS = Object.fromEntries(
  Object.entries(PANELS).map(([id, { title, component: Content }]): [string, FunctionComponent] => [
    id,
    () => (
      <div className="h-full overflow-auto">
        <CrashBoundary what={`Das Panel „${title}“`}>
          <Content />
        </CrashBoundary>
      </div>
    ),
  ]),
);

/** Reiter ohne eigenen Knopf, denn ein Knopf im Reiter ist mit der Tastatur nicht erreichbar. */
function Tab(props: IDockviewPanelHeaderProps) {
  return <DockviewDefaultTab {...props} hideClose />;
}

function HidePanelButton({ activePanel }: IDockviewHeaderActionsProps) {
  if (!activePanel) return null;
  const label = `${activePanel.title} ausblenden`;
  return (
    <Button
      variant="ghost"
      size="icon-xs"
      className="m-1"
      aria-label={label}
      title={label}
      onClick={() => activePanel.api.close()}
    >
      <XIcon />
    </Button>
  );
}

const HREFS: Record<WorkspaceId, (id: string) => string> = {
  project: projectHref,
  plan: planHref,
  model: modelHref,
  boards: boardsHref,
  costs: costsHref,
};

const MESSAGES = {
  panelOpened: (title: string) => `${title} eingeblendet`,
  panelClosed: (title: string) => `${title} ausgeblendet`,
  groupFloated: (title: string) => `${title} abgelöst`,
  groupDocked: (title: string) => `${title} angedockt`,
};

interface Props {
  workspace: WorkspaceId;
  notice: string | undefined;
  onNoticeClose: () => void;
}

export function Workspace({ workspace, notice, onNoticeClose }: Props) {
  const { session, document, save, store, studio } = useOpenProject();
  const [layout, setLayout] = useState<DockviewApi>();
  const [, setLayoutVersion] = useState(0);
  const [exportError, setExportError] = useState<string>();
  const [exportHint, setExportHint] = useState<string>();
  const [rescueHint, setRescueHint] = useState<string>();
  const project = projectOf(document);

  const context = useMemo<CommandContext>(
    () => ({
      session,
      layout,
      workspace,
      exportProject: (options) => {
        setExportError(undefined);
        setExportHint(undefined);
        commitDrafts();
        session
          .saveRevision()
          .then((saved) => exportDocument(store, saved, options))
          .then(({ hint }) => setExportHint(hint))
          .catch((error: unknown) => setExportError(messageOf(error)));
      },
    }),
    [session, store, layout, workspace],
  );

  useEffect(() => {
    // In einem offenen Dialog gehören Tasten und Menü der Eingabe dort, nicht dem Projekt dahinter.
    const dialogOpen = () =>
      window.document.querySelector('[role="dialog"], [role="alertdialog"]') !== null;
    const run = (command: UiCommand) => {
      if (dialogOpen()) return;
      // Übernimmt zuerst eine begonnene Eingabe, denn sie kann den Befehl erst möglich machen.
      commitDrafts();
      if (command.enabled(context)) command.run(context);
    };
    const onKeyDown = (event: KeyboardEvent) => {
      const command = commandForKey(event);
      if (!command || dialogOpen()) return;
      event.preventDefault();
      run(command);
    };
    window.addEventListener('keydown', onKeyDown);
    const removeMenu = onMenuCommand((id) => {
      const command = COMMANDS.find((candidate) => candidate.id === id);
      if (command) run(command);
    });
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      removeMenu();
    };
  }, [context]);

  const { canUndo, canRedo } = session;
  useEffect(() => setMenuState({ undo: canUndo, redo: canRedo }), [canUndo, canRedo]);
  useEffect(() => () => setMenuState({ undo: false, redo: false }), []);

  useEffect(() => {
    if (!layout) return undefined;
    const subscription = layout.onDidLayoutChange(() => {
      saveLayout(layout, workspace);
      setLayoutVersion((version) => version + 1);
    });
    return () => subscription.dispose();
  }, [layout, workspace]);

  useEffect(() => {
    window.document.title = `${project.title} – INTERIOR STUDIO`;
  }, [project.title]);

  // Bei Speicherfehlern zählt nur, was im Arbeitsspeicher steht, ohne neuen Speicherstand.
  const rescue = (
    <Button
      size="sm"
      variant="outline"
      onClick={() => {
        commitDrafts();
        rescueDocument(store, session.getState().history.document).then(setRescueHint, (error) =>
          setExportError(messageOf(error)),
        );
      }}
    >
      Diesen Stand als Datei sichern
    </Button>
  );

  return (
    <div className="flex h-full flex-col">
      <Header>
        <Button asChild variant="ghost" size="sm">
          <a href={DASHBOARD_HREF}>
            <ChevronLeftIcon /> Projekte
          </a>
        </Button>
        <h1 className="flex min-w-0 flex-1 items-baseline gap-2">
          <span className="whitespace-nowrap text-muted-foreground tabular-nums">
            {project.number}
          </span>
          <span title={project.title} className="truncate text-base font-semibold">
            {project.title}
          </span>
        </h1>
        <nav aria-label="Arbeitsbereiche" className="flex items-center gap-1">
          {Object.entries(WORKSPACES).map(([id, label]) => (
            <Button key={id} asChild size="sm" variant={id === workspace ? 'secondary' : 'ghost'}>
              <a
                href={HREFS[id as WorkspaceId](project.id)}
                aria-current={id === workspace ? 'page' : undefined}
              >
                {label}
              </a>
            </Button>
          ))}
        </nav>
        <span className="text-xs text-muted-foreground" data-testid="save-state">
          {save === 'saved' && 'Gespeichert'}
          {save === 'saving' && 'Speichert …'}
          {(save === 'error' || save === 'conflict') && 'Nicht gespeichert'}
        </span>
        <StudioButton />
        <div role="toolbar" aria-label="Projektbefehle" className="flex items-center gap-1">
          {COMMANDS.filter(({ group }) => group === 'toolbar').map((command) => {
            const shortcut = shortcutLabel(command, MAC);
            return (
              <Button
                key={command.id}
                variant="ghost"
                size="icon-sm"
                aria-label={command.label}
                title={shortcut ? `${command.label} (${shortcut})` : command.label}
                disabled={!command.enabled(context)}
                onClick={() => command.run(context)}
              >
                <command.icon />
              </Button>
            );
          })}
          <PanelMenu context={context} />
        </div>
      </Header>

      {session.readOnly && (
        <Notice kind="info">
          {studio && !studio.canEdit
            ? `Nur zum Lesen: Projekte in ${studio.label} ändern Inhaber, Verwaltung und Gestaltung.`
            : 'Schreibgeschützt: Das Projekt nutzt Funktionen, die diese Programmversion nicht kennt.'}
        </Notice>
      )}
      <StudioNotices />
      {notice !== undefined && (
        <Notice kind="info" onClose={onNoticeClose}>
          {notice}
        </Notice>
      )}
      {save === 'error' && (
        <Notice
          kind="error"
          actions={
            <>
              <Button size="sm" onClick={() => void session.flush()}>
                Erneut versuchen
              </Button>
              {rescue}
            </>
          }
        >
          Die letzten Änderungen ließen sich nicht speichern. Möglicherweise ist der Speicherplatz
          voll.
        </Notice>
      )}
      {save === 'conflict' && (
        <Notice
          kind="error"
          actions={
            <>
              <Button size="sm" onClick={() => window.location.reload()}>
                Neu laden
              </Button>
              {rescue}
            </>
          }
        >
          Dieses Projekt wurde in einem anderen Fenster geändert. Hier wird nichts mehr gespeichert.
        </Notice>
      )}
      {exportError !== undefined && (
        <Notice kind="error" onClose={() => setExportError(undefined)}>
          Der Export ist fehlgeschlagen: {exportError}
        </Notice>
      )}

      {rescueHint !== undefined && (
        <Notice kind="error" onClose={() => setRescueHint(undefined)}>
          {rescueHint}
        </Notice>
      )}
      {exportHint !== undefined && (
        <Notice kind="info" onClose={() => setExportHint(undefined)}>
          {exportHint}
        </Notice>
      )}

      <main className="min-h-0 flex-1">
        <DockviewReact
          key={workspace}
          components={COMPONENTS}
          defaultTabComponent={Tab}
          rightHeaderActionsComponent={HidePanelButton}
          theme={THEME}
          // Zeigerereignisse statt HTML5-Ziehen: gleiches Verhalten in allen Browsern und in Tauri.
          dndStrategy="pointer"
          messages={MESSAGES}
          onReady={({ api }) => {
            restoreLayout(api, workspace);
            setLayout(api);
          }}
        />
      </main>
    </div>
  );
}

function PanelMenu({ context }: { context: CommandContext }) {
  const { layout } = context;
  const assistant = useAssistant();
  const items = (group: 'move' | 'layout') =>
    COMMANDS.filter((command) => command.group === group).map((command) => (
      <DropdownMenuItem
        key={command.id}
        disabled={!command.enabled(context)}
        onSelect={() => command.run(context)}
      >
        <command.icon /> {command.label}
      </DropdownMenuItem>
    ));
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button variant="ghost" size="sm">
          <PanelsTopLeftIcon /> Ansicht
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end">
        <DropdownMenuLabel>Panels</DropdownMenuLabel>
        {Object.entries(PANELS).map(
          ([id, { title, assistant: optional }]) =>
            (!optional || assistant.ready || layout?.getPanel(id)) && (
              <DropdownMenuCheckboxItem
                key={id}
                checked={layout?.getPanel(id) !== undefined}
                onCheckedChange={() => layout && togglePanel(layout, id)}
              >
                {title}
              </DropdownMenuCheckboxItem>
            ),
        )}
        <DropdownMenuSeparator />
        {items('move')}
        <DropdownMenuSeparator />
        {items('layout')}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
