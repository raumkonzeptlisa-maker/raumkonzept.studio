import { useSyncExternalStore } from 'react';

const KEY = 'interior-studio.catalog';
const listeners = new Set<() => void>();
const read = (): boolean => localStorage.getItem(KEY) === 'yes';

/** Die Zustimmung gilt für dieses Gerät, bis sie jemand zurücknimmt. */
export function setConsent(given: boolean): void {
  if (given) localStorage.setItem(KEY, 'yes');
  else localStorage.removeItem(KEY);
  listeners.forEach((listener) => listener());
}

/** Ob die App Poly Haven fragen darf. Gilt auch für weitere offene Tabs. */
export function useConsent(): boolean {
  return useSyncExternalStore((listener) => {
    listeners.add(listener);
    window.addEventListener('storage', listener);
    return () => {
      listeners.delete(listener);
      window.removeEventListener('storage', listener);
    };
  }, read);
}
