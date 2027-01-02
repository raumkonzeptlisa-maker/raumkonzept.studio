import type { IfcBuilding } from '@interior-studio/io';
import { useState } from 'react';
import { commitDrafts } from '@/modules/projects/drafts';
import { setPlan, usePlan } from '@/modules/plan/plan-state';
import { Button } from '@/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/ui/dialog';
import { importCommand, storeRests } from './building-import';
import { modelFailure } from './model-errors';

export interface OpenedBuilding {
  title: string;
  building: IfcBuilding;
}

const count = (number: number, one: string, many: string) =>
  `${number} ${number === 1 ? one : many}`;

export function BuildingDialog({ title, building, close }: OpenedBuilding & { close: () => void }) {
  return (
    <Dialog open onOpenChange={(open) => !open && close()}>
      <DialogContent>
        <Content title={title} building={building} close={close} />
      </DialogContent>
    </Dialog>
  );
}

function Content({ title, building, close }: OpenedBuilding & { close: () => void }) {
  const { session, document, store, changed, levels } = usePlan();
  const [withRest, setWithRest] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string>();
  const [preview] = useState(() => importCommand(document, building));
  const rest = building.levels.reduce((sum, level) => sum + (level.rest?.count ?? 0), 0);

  const accept = async () => {
    setBusy(true);
    setError(undefined);
    try {
      const rests =
        withRest && rest > 0
          ? await storeRests(building, title, store.files, document.projectId)
          : [];
      if (rests.length > 0) changed();
      commitDrafts();
      const { command, levelIds } = importCommand(
        session.getState().history.document,
        building,
        rests,
      );
      session.execute(command);
      setPlan({ tool: 'select', selection: undefined, camera: undefined, levelId: levelIds[0] });
      close();
    } catch (reason) {
      setError(modelFailure(reason));
      setBusy(false);
    }
  };

  const hints = [
    building.oddWalls > 0 &&
      `${count(building.oddWalls, 'Wand ist', 'Wände sind')} gebogen, geneigt oder zusammengesetzt und ${building.oddWalls === 1 ? 'bleibt' : 'bleiben'} Teil des Modells.`,
    building.oddOpenings > 0 &&
      `${count(building.oddOpenings, 'Öffnung geht', 'Öffnungen gehen')} nicht gerade durch eine Wand und ${building.oddOpenings === 1 ? 'fehlt' : 'fehlen'}.`,
    preview.skipped > 0 &&
      `${count(preview.skipped, 'Teil passt', 'Teile passen')} nicht an ${preview.skipped === 1 ? 'seine' : 'ihre'} Stelle und ${preview.skipped === 1 ? 'fehlt' : 'fehlen'}.`,
    preview.openRooms.length > 0 &&
      `Ohne geschlossene Wände, darum nur als Eintrag: ${preview.openRooms.join(', ')}.`,
    building.ignored > 0 &&
      `${count(building.ignored, 'Decke, Dach oder Belag wird', 'Decken, Dächer und Beläge werden')} nicht übernommen.`,
    building.shift.some((value) => value !== 0) &&
      'Das Gebäude lag weit vom Nullpunkt entfernt und rückt in seine Nähe.',
  ].filter((hint) => hint !== false);

  return (
    <form
      className="grid gap-4"
      onSubmit={(event) => {
        event.preventDefault();
        void accept();
      }}
    >
      <DialogHeader>
        <DialogTitle>Gebäude übernehmen</DialogTitle>
        <DialogDescription>
          {levels.length > 0
            ? `Aus „${title}“ kommen diese Geschosse zu den vorhandenen hinzu.`
            : `In „${title}“ stehen diese Geschosse.`}
        </DialogDescription>
      </DialogHeader>
      <ul className="grid max-h-60 gap-2 overflow-y-auto">
        {building.levels.map((level, index) => (
          <li key={index}>
            <span className="font-medium">{level.name}</span>
            <br />
            <span className="text-muted-foreground">
              {count(level.walls.length, 'Wand', 'Wände')},{' '}
              {count(
                level.walls.reduce((sum, { openings }) => sum + openings.length, 0),
                'Öffnung',
                'Öffnungen',
              )}
              , {count(level.rooms.length, 'Raum', 'Räume')}
            </span>
          </li>
        ))}
      </ul>
      {rest > 0 && (
        <label className="flex items-center gap-2">
          <input
            type="checkbox"
            checked={withRest}
            onChange={(event) => setWithRest(event.target.checked)}
          />
          {count(rest, 'übriges Teil', 'übrige Teile')} als Modell aufstellen, zum Beispiel Möbel
          und Treppen
        </label>
      )}
      {hints.length > 0 && (
        <ul className="grid list-disc gap-1 pl-4 text-xs text-muted-foreground">
          {hints.map((hint) => (
            <li key={hint}>{hint}</li>
          ))}
        </ul>
      )}
      {error !== undefined && (
        <p role="alert" className="text-destructive">
          {error}
        </p>
      )}
      <DialogFooter>
        <Button type="submit" disabled={busy}>
          {busy ? 'Wird übernommen …' : 'Übernehmen'}
        </Button>
      </DialogFooter>
    </form>
  );
}
