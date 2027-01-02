import { useState } from 'react';
import { registerFailure } from '@/modules/clients/places';

/** Führt eine Aktion aus, sperrt dabei die Schaltflächen und liest danach neu. */
export function useRun(refresh: () => Promise<unknown>) {
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<{ error: boolean; text: string }>();
  const run = async (action: () => Promise<void | string>) => {
    setBusy(true);
    setNotice(undefined);
    try {
      const text = await action();
      if (text) setNotice({ error: false, text });
    } catch (error) {
      setNotice({ error: true, text: registerFailure(error) });
    } finally {
      await refresh();
      setBusy(false);
    }
  };
  return { busy, notice, run, setNotice };
}
