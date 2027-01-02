import { ExchangeError } from '@interior-studio/io';
import { Building2Icon } from 'lucide-react';
import { lazy, Suspense, useRef, useState } from 'react';
import { EXCHANGE_ERRORS } from '@/app/texts';
import { fileFailure } from '@/modules/projects/files';
import { usePlan } from '@/modules/plan/plan-state';
import { readBuilding } from '@/platform/exchange';
import { Button } from '@/ui/button';
import type { OpenedBuilding } from './BuildingDialog';

/** Zieht die 3D-Bibliothek mit und lädt darum erst mit der ersten Datei. */
const BuildingDialog = lazy(async () => ({
  default: (await import('./BuildingDialog')).BuildingDialog,
}));

/** Übernimmt Geschosse, Wände, Öffnungen und Räume aus einer IFC-Datei. */
export function BuildingImport() {
  const { session } = usePlan();
  const input = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string>();
  const [opened, setOpened] = useState<OpenedBuilding>();
  const open = async (file: File) => {
    setBusy(true);
    setError(undefined);
    try {
      setOpened({ title: file.name.replace(/\.[^.]+$/, ''), building: await readBuilding(file) });
    } catch (reason) {
      setError(
        reason instanceof ExchangeError ? EXCHANGE_ERRORS[reason.code] : fileFailure(reason),
      );
    } finally {
      setBusy(false);
    }
  };
  return (
    <>
      <Button
        variant="outline"
        size="sm"
        disabled={busy || !session.editable}
        title="Legt Geschosse, Wände, Türen, Fenster und Räume aus einer IFC-Datei an"
        onClick={() => input.current?.click()}
      >
        <Building2Icon /> {busy ? 'Gebäude wird gelesen …' : 'Gebäude aus IFC'}
      </Button>
      <input
        ref={input}
        type="file"
        accept=".ifc"
        hidden
        data-testid="building-file"
        onChange={(event) => {
          const file = event.target.files?.[0];
          event.target.value = '';
          if (file) void open(file);
        }}
      />
      {error !== undefined && (
        <p role="alert" className="text-destructive">
          {error}
        </p>
      )}
      {opened && (
        <Suspense>
          <BuildingDialog {...opened} close={() => setOpened(undefined)} />
        </Suspense>
      )}
    </>
  );
}
