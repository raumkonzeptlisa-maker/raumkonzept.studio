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
import { Header } from '@/app/Header';
import { DASHBOARD_HREF } from '@/app/route';
import { messageOf, WITHOUT_CLIENT_HINT } from '@/app/texts';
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
import {
  commandForKey,
  COMMANDS,
  shortcutLabel,
  type CommandContext,
  type UiCommand,
} from './commands';
import { commitDrafts } from './drafts';
import { PANELS, restoreLayout, saveLayout, togglePanel, type WorkspaceId } from './layout';
import { exportDocument } from './project-actions';
import { projectOf, useOpenProject } from './project-context';

const WORKSPACE: WorkspaceId = 'project';
const MAC = /mac/i.test(navigator.userAgent);
const THEME: DockviewTheme = { name: 'interior-studio', className: 'dockview-theme-light panels' };

const COMPONENTS = Object.fromEntries(
  Object.entries(PANELS).map(([id, { component: Content }]): [string, FunctionComponent] => [
    id,
    () => (
      <div className="h-full overflow-auto">
        <Content />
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

const MESSAGES = {
  panelOpened: (title: string) => `${title} eingeblendet`,
  panelClosed: (title: string) => `${title} ausgeblendet`,
  groupFloated: (title: string) => `${title} abgelöst`,
  groupDocked: (title: string) => `${title} angedockt`,
};

export function Workspace() {
  const { session, document, save } = useOpenProject();
  const [layout, setLayout] = useState<DockviewApi>();
  const [, setLayoutVersion] = useState(0);
  const [exportError, setExportError] = useState<string>();
  const [exportHint, setExportHint] = useState(false);
  const project = projectOf(document);

  const context = useMemo<CommandContext>(
    () => ({
      session,
      layout,
      workspace: WORKSPACE,
      exportProject: (options) => {
        setExportError(undefined);
        setExportHint(false);
        commitDrafts();
        session
          .saveRevision()
          .then((saved) => exportDocument(saved, options))
          .then((written) => setExportHint(written && options?.withoutClient === true))
          .catch((error: unknown) => setExportError(messageOf(error)));
      },
    }),
    [session, layout],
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
      saveLayout(layout, WORKSPACE);
      setLayoutVersion((version) => version + 1);
    });
    return () => subscription.dispose();
  }, [layout]);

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
        exportDocument(session.getState().history.document).catch((error: unknown) =>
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
          <span className="text-muted-foreground tabular-nums">{project.number}</span>
          <span className="truncate text-base font-semibold">{project.title}</span>
        </h1>
        <span className="text-xs text-muted-foreground" data-testid="save-state">
          {save === 'saved' && 'Gespeichert'}
          {save === 'saving' && 'Speichert …'}
          {(save === 'error' || save === 'conflict') && 'Nicht gespeichert'}
        </span>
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
          Schreibgeschützt: Das Projekt nutzt Funktionen, die diese Programmversion nicht kennt.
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

      {exportHint && (
        <Notice kind="info" onClose={() => setExportHint(false)}>
          Ohne Kundendaten exportiert. {WITHOUT_CLIENT_HINT}
        </Notice>
      )}

      <main className="min-h-0 flex-1">
        <DockviewReact
          components={COMPONENTS}
          defaultTabComponent={Tab}
          rightHeaderActionsComponent={HidePanelButton}
          theme={THEME}
          // Zeigerereignisse statt HTML5-Ziehen: gleiches Verhalten in allen Browsern und in Tauri.
          dndStrategy="pointer"
          messages={MESSAGES}
          onReady={({ api }) => {
            restoreLayout(api, WORKSPACE);
            setLayout(api);
          }}
        />
      </main>
    </div>
  );
}

function PanelMenu({ context }: { context: CommandContext }) {
  const { layout } = context;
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
        {Object.entries(PANELS).map(([id, { title }]) => (
          <DropdownMenuCheckboxItem
            key={id}
            checked={layout?.getPanel(id) !== undefined}
            onCheckedChange={() => layout && togglePanel(layout, id)}
          >
            {title}
          </DropdownMenuCheckboxItem>
        ))}
        <DropdownMenuSeparator />
        {items('move')}
        <DropdownMenuSeparator />
        {items('layout')}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
