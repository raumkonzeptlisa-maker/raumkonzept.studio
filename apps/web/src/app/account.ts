import { meSchema, sessionSchema, type Me } from '@interior-studio/contracts';
import { useSyncExternalStore } from 'react';
import { api } from './api';

/** `unavailable`: Es gibt keinen Server. Dann zeigt die App nichts, was ein Konto braucht. */
export type Account =
  { status: 'loading' | 'unavailable' | 'signed-out' } | { status: 'signed-in'; me: Me };

let account: Account = { status: 'loading' };
let started = false;
let requests = 0;
const listeners = new Set<() => void>();

async function load(): Promise<Account> {
  try {
    const { signedIn } = await api.get('session', sessionSchema);
    return signedIn
      ? { status: 'signed-in', me: await api.get('me', meSchema) }
      : { status: 'signed-out' };
  } catch {
    return { status: 'unavailable' };
  }
}

/** Fragt den Server neu. Nach jeder Änderung an Anmeldung, Konto oder eigener Rolle nötig. */
export async function refreshAccount(): Promise<Account> {
  const request = ++requests;
  const loaded = await load();
  // Eine langsame ältere Antwort darf eine neuere nicht überschreiben.
  if (request === requests) {
    account = loaded;
    for (const listener of listeners) listener();
  }
  return loaded;
}

export function useAccount(): Account {
  return useSyncExternalStore(
    (listener) => {
      listeners.add(listener);
      if (!started) {
        started = true;
        void refreshAccount();
      }
      return () => listeners.delete(listener);
    },
    () => account,
  );
}

export async function signOut(): Promise<void> {
  await api.post('auth/sign-out').catch(() => undefined);
  await refreshAccount();
}
