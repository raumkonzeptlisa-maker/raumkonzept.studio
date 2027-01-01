import { useSyncExternalStore } from 'react';

export type Route = { page: 'dashboard' } | { page: 'project'; id: string };

/** Adressen hinter # funktionieren ohne Server, also auch in der Desktop-App. */
export function parseRoute(hash: string): Route {
  const id = /^#\/projekt\/([\w-]+)$/.exec(hash)?.[1];
  return id === undefined ? { page: 'dashboard' } : { page: 'project', id };
}

export const projectHref = (id: string) => `#/projekt/${id}`;
export const DASHBOARD_HREF = '#/';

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
