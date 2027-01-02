import { useSyncExternalStore } from 'react';

export type Route =
  | { page: 'dashboard' | 'sign-in' | 'account' | 'request-reset' }
  | { page: 'org'; id: string }
  | { page: 'project'; id: string; workspace?: 'plan' | 'model' | 'costs' | 'boards' }
  | { page: 'clients'; place: string | undefined; client: string | undefined }
  | { page: 'library'; place: string | undefined; view: string | undefined }
  | { page: 'planning'; place: string | undefined }
  | { page: 'handbook'; chapter: string | undefined }
  | { page: 'invitation' | 'reset' | 'shared'; token: string };

type Workspace = NonNullable<Extract<Route, { page: 'project' }>['workspace']>;
const WORKSPACE_PATHS = new Map<string | undefined, Workspace>([
  ['grundriss', 'plan'],
  ['modell', 'model'],
  ['kalkulation', 'costs'],
  ['moodboard', 'boards'],
]);

/** Adressen hinter # funktionieren ohne Server, also auch in der Desktop-App. */
export function parseRoute(hash: string): Route {
  const [, name, value, detail] = /^#\/([a-z]+)(?:\/([\w-]+)(?:\/([\w-]+))?)?$/.exec(hash) ?? [];
  if (name === 'kunden') return { page: 'clients', place: value, client: detail };
  if (name === 'bibliothek') return { page: 'library', place: value, view: detail };
  const workspace = WORKSPACE_PATHS.get(detail);
  if (name === 'projekt' && value !== undefined && workspace)
    return { page: 'project', id: value, workspace };
  if (detail !== undefined) return { page: 'dashboard' };
  if (name === 'handbuch') return { page: 'handbook', chapter: value };
  if (name === 'planung') return { page: 'planning', place: value };
  if (value === undefined) {
    if (name === 'anmelden') return { page: 'sign-in' };
    if (name === 'konto') return { page: 'account' };
    if (name === 'passwort') return { page: 'request-reset' };
    return { page: 'dashboard' };
  }
  if (name === 'projekt') return { page: 'project', id: value };
  if (name === 'studio') return { page: 'org', id: value };
  if (name === 'freigabe') return { page: 'shared', token: value };
  if (name === 'einladung') return { page: 'invitation', token: value };
  if (name === 'passwort') return { page: 'reset', token: value };
  return { page: 'dashboard' };
}

export const projectHref = (id: string) => `#/projekt/${id}`;
export const orgHref = (id: string) => `#/studio/${id}`;
export const modelHref = (id: string) => `#/projekt/${id}/modell`;
export const planHref = (id: string) => `#/projekt/${id}/grundriss`;
export const costsHref = (id: string) => `#/projekt/${id}/kalkulation`;
export const boardsHref = (id: string) => `#/projekt/${id}/moodboard`;
/** Ohne Angabe die Bibliothek auf diesem Gerät. `view` ist ein Artikel oder eine Unterseite. */
export const libraryHref = (place?: string, view?: string) =>
  ['#/bibliothek', place, view].filter(Boolean).join('/');
/** Ohne Angabe das Verzeichnis auf diesem Gerät. */
export const clientsHref = (place?: string) => (place ? `#/kunden/${place}` : '#/kunden');
export const clientHref = (place: string, id: string) => `#/kunden/${place}/${id}`;
/** Ohne Angabe die Aufgaben und Termine auf diesem Gerät. */
export const planningHref = (place?: string) => (place ? `#/planung/${place}` : '#/planung');
/** Das Kapitel, das zur gezeigten Seite passt. */
export function handbookHref(route: Route): string {
  const chapters: Partial<Record<Route['page'], string>> = {
    clients: 'kunden',
    library: 'bibliothek',
    planning: 'planung',
    account: 'studio',
    org: 'studio',
  };
  const workspaces = {
    plan: 'grundriss',
    model: 'modell',
    costs: 'kalkulation',
    boards: 'praesentation',
  };
  const chapter =
    route.page === 'project' && route.workspace
      ? workspaces[route.workspace]
      : chapters[route.page];
  return chapter ? `#/handbuch/${chapter}` : '#/handbuch';
}
export const DASHBOARD_HREF = '#/';
export const SIGN_IN_HREF = '#/anmelden';
export const ACCOUNT_HREF = '#/konto';
export const REQUEST_RESET_HREF = '#/passwort';

/** Ersetzt den Eintrag im Verlauf: für Seiten, deren Adresse einen Schlüssel enthält. */
export function replaceRoute(href: string): void {
  window.location.replace(href);
}

/**
 * Wechselt nach einer Wartezeit die Seite, zum Beispiel nach dem Speichern. Ist inzwischen jemand
 * selbst weitergegangen, bleibt es dabei.
 */
export function replaceRouteFrom(from: string, href: string): void {
  if (window.location.hash === from) replaceRoute(href);
}

export function openProject(id: string): void {
  window.location.hash = projectHref(id);
}

export function useRoute(): Route {
  const hash = useSyncExternalStore(
    (listener) => {
      window.addEventListener('hashchange', listener);
      return () => window.removeEventListener('hashchange', listener);
    },
    () => window.location.hash,
  );
  return parseRoute(hash);
}
