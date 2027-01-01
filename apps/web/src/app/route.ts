import { useSyncExternalStore } from 'react';

export type Route =
  | { page: 'dashboard' | 'sign-in' | 'account' | 'request-reset' }
  | { page: 'project' | 'org'; id: string }
  | { page: 'clients'; place: string | undefined; client: string | undefined }
  | { page: 'invitation' | 'reset'; token: string };

/** Adressen hinter # funktionieren ohne Server, also auch in der Desktop-App. */
export function parseRoute(hash: string): Route {
  const [, name, value, detail] = /^#\/([a-z]+)(?:\/([\w-]+)(?:\/([\w-]+))?)?$/.exec(hash) ?? [];
  if (name === 'kunden') return { page: 'clients', place: value, client: detail };
  if (detail !== undefined) return { page: 'dashboard' };
  if (value === undefined) {
    if (name === 'anmelden') return { page: 'sign-in' };
    if (name === 'konto') return { page: 'account' };
    if (name === 'passwort') return { page: 'request-reset' };
    return { page: 'dashboard' };
  }
  if (name === 'projekt') return { page: 'project', id: value };
  if (name === 'studio') return { page: 'org', id: value };
  if (name === 'einladung') return { page: 'invitation', token: value };
  if (name === 'passwort') return { page: 'reset', token: value };
  return { page: 'dashboard' };
}

export const projectHref = (id: string) => `#/projekt/${id}`;
export const orgHref = (id: string) => `#/studio/${id}`;
/** Ohne Angabe das Verzeichnis auf diesem Gerät. */
export const clientsHref = (place?: string) => (place ? `#/kunden/${place}` : '#/kunden');
export const clientHref = (place: string, id: string) => `#/kunden/${place}/${id}`;
export const DASHBOARD_HREF = '#/';
export const SIGN_IN_HREF = '#/anmelden';
export const ACCOUNT_HREF = '#/konto';
export const REQUEST_RESET_HREF = '#/passwort';

/** Ersetzt den Eintrag im Verlauf: für Seiten, deren Adresse einen Schlüssel enthält. */
export function replaceRoute(href: string): void {
  window.location.replace(href);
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
