import {
  circle,
  planOfLevel,
  prismMesh,
  type DefinitionData,
  type LevelPlan,
} from '@interior-studio/core';
import { BoxIcon, CylinderIcon } from 'lucide-react';
import { LAYER_LABELS } from '@/app/texts';
import { setPlan, usePlan } from '@/modules/plan/plan-state';
import { createdBy } from '@/modules/plan/tools';
import { Button } from '@/ui/button';
import { addBodyCommand, type NewProduct } from './bodies';

const BOX: DefinitionData = {
  kind: 'box',
  name: 'Quader',
  size: [600, 600, 800],
  color: '#b08a62',
};

const CYLINDER: DefinitionData = {
  kind: 'mesh',
  name: 'Zylinder',
  size: [600, 600, 750],
  color: '#b08a62',
  ...prismMesh(circle(600, [300, 300]), 750),
};

/** Stellt einen Körper auf einen freien Platz und wählt ihn aus. */
export function useAddBody(plan: LevelPlan) {
  const { session, document, selection } = usePlan();
  const layer = document.settings.layers?.furniture;
  const blocked =
    layer?.hidden || layer?.locked
      ? `Die Ebene ${LAYER_LABELS.furniture} ist ${layer.hidden ? 'ausgeblendet' : 'gesperrt'}.`
      : undefined;
  const room = selection?.layer === 'rooms' ? selection.ids[0] : undefined;
  return {
    blocked,
    disabled: !session.editable || blocked !== undefined,
    add: (definition: DefinitionData, product?: NewProduct, elevation = 0) => {
      // Vor dem Aufstellen kann eine Datei kopiert worden sein. Es gilt der neueste Stand.
      const now = session.getState().history;
      const level = planOfLevel(now.document, plan.level.id) ?? plan;
      const command = addBodyCommand(now, level, definition, room, product, elevation);
      session.execute(command);
      setPlan({ tool: 'select', selection: createdBy(command) });
    },
  };
}

export function AddBox({ plan }: { plan: LevelPlan }) {
  const { add, blocked, disabled } = useAddBody(plan);
  return (
    <>
      <Button
        variant="ghost"
        size="sm"
        disabled={disabled}
        title={blocked ?? 'Stellt einen Quader auf, zum Beispiel als Platzhalter für ein Möbel'}
        onClick={() => add(BOX)}
      >
        <BoxIcon /> Quader
      </Button>
      <Button
        variant="ghost"
        size="sm"
        disabled={disabled}
        title={blocked ?? 'Stellt einen Zylinder auf, zum Beispiel für eine Säule oder Tischplatte'}
        onClick={() => add(CYLINDER)}
      >
        <CylinderIcon /> Zylinder
      </Button>
    </>
  );
}
