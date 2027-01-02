import { useCallback, useEffect, useRef, useState } from 'react';
import { messageOf } from './texts';

/**
 * Kalkulation, Angebote, Bestellungen oder Kosten haben sich geändert oder sind ins Studio
 * umgezogen. Alle Ansichten lesen dann neu.
 */
export const RECORDS_MOVED = 'records-moved';

interface Loaded<T> {
  key: string;
  data?: T | undefined;
  failure?: string | undefined;
}

/**
 * Liest Daten und liest sie neu, wenn das Fenster wieder nach vorn kommt. Wechselt `key`, gehören
 * die bisherigen Daten nicht mehr dazu. Verspätete Antworten zählen nicht. `load` muss stabil sein.
 */
export function useLoaded<T>(key: string | undefined, load: (() => Promise<T>) | undefined) {
  const [loaded, setLoaded] = useState<Loaded<T>>();
  const requests = useRef(0);

  const refresh = useCallback(async (): Promise<T | undefined> => {
    if (key === undefined || !load) return undefined;
    const request = ++requests.current;
    try {
      const data = await load();
      if (request === requests.current) setLoaded({ key, data });
      return data;
    } catch (error) {
      const failure = messageOf(error);
      // Was schon zu sehen war, bleibt stehen. Sonst ginge eine begonnene Eingabe verloren.
      if (request === requests.current) {
        setLoaded((before) => ({
          key,
          data: before?.key === key ? before.data : undefined,
          failure,
        }));
      }
      return undefined;
    }
  }, [key, load]);

  useEffect(() => {
    const update = () => void refresh();
    update();
    window.addEventListener('focus', update);
    window.addEventListener(RECORDS_MOVED, update);
    return () => {
      window.removeEventListener('focus', update);
      window.removeEventListener(RECORDS_MOVED, update);
    };
  }, [refresh]);

  const current = loaded?.key === key ? loaded : undefined;
  return { data: current?.data, failure: current?.failure, refresh };
}
