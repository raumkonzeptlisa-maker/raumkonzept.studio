import type { Project, ProjectDocument } from '@interior-studio/core';
import type { ClientRegister, ProjectSession, SessionState } from '@interior-studio/io';
import { createContext, use, useSyncExternalStore } from 'react';

interface OpenProject {
  session: ProjectSession;
  /** Nummern der anderen Projekte, denn jede darf nur einmal vorkommen. */
  otherNumbers: ReadonlySet<string>;
  /** Das Kundenverzeichnis auf diesem Gerät. */
  clients: ClientRegister;
}

export const ProjectContext = createContext<OpenProject | undefined>(undefined);

export function useOpenProject(): OpenProject & SessionState & { document: ProjectDocument } {
  const open = use(ProjectContext);
  if (!open) throw new Error('Kein Projekt geöffnet');
  const state = useSyncExternalStore(open.session.subscribe, open.session.getState);
  return { ...open, ...state, document: state.history.document };
}

export function projectOf(document: ProjectDocument): Project {
  const project = document.entities.projects[document.projectId];
  if (!project) throw new Error('Das Dokument enthält sein Projekt nicht.');
  return project;
}
