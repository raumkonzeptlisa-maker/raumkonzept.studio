import { useEffect, useState } from 'react';
import { IS_DESKTOP } from '@/platform/desktop';
import { Button } from '@/ui/button';
import { LicensesDialog } from './LicensesDialog';

/** Sagt ehrlich, wo die Daten liegen und ob der Browser sie bei Platzmangel löschen darf. */
export function StorageHint({ inStudio }: { inStudio: boolean }) {
  const [state, setState] = useState<'unknown' | 'protected' | 'unprotected' | 'refused'>(
    'unknown',
  );

  useEffect(() => {
    if (IS_DESKTOP) return;
    navigator.storage?.persisted?.().then(
      (persisted) => setState(persisted ? 'protected' : 'unprotected'),
      () => undefined,
    );
  }, []);

  const request = async () => {
    setState((await navigator.storage.persist()) ? 'protected' : 'refused');
  };

  return (
    <footer className="flex flex-wrap items-center gap-x-4 gap-y-1 border-t px-4 py-2 text-xs text-muted-foreground">
      <span>
        {inStudio ? 'Was nicht im Studio liegt, gibt es' : 'Alle Projekte liegen'} nur{' '}
        {IS_DESKTOP ? 'auf' : 'in diesem Browser auf'} diesem Gerät. Ein Export als .istudio-Datei
        dient als Sicherung.
      </span>
      {state === 'protected' && <span>Der Browser schützt sie vor dem automatischen Löschen.</span>}
      {state === 'refused' && (
        <span role="status">
          Der Browser hat den Schutz abgelehnt und darf die Daten bei Platzmangel löschen.
        </span>
      )}
      {state === 'unprotected' && (
        <Button variant="outline" size="xs" onClick={() => void request()}>
          Vor automatischem Löschen schützen
        </Button>
      )}
      <LicensesDialog />
    </footer>
  );
}
