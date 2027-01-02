import type { Project, ProjectDocument } from '@interior-studio/core';
import type { ProjectSession, ProjectStore, SessionState } from '@interior-studio/io';
import type { ProjectStudio } from '@/modules/studio/use-project-sync';
import { createContext, use, useSyncExternalStore } from 'react';

interface OpenProject {
  session: ProjectSession;
  /** Nummern der anderen Projekte, denn jede darf nur einmal vorkommen. */
  otherNumbers: ReadonlySet<string>;
  store: ProjectStore;
  studio: ProjectStudio | undefined;
  /** Meldet eine Änderung außerhalb der Zeichnung, damit sie ins Studio kommt. */
  changed: () => void;
  /** Öffnet das Projekt neu und zeigt dabei einen Hinweis. */
  reload: (text?: string) => Promise<void>;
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
