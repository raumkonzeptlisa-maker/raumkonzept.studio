import {
  FURNITURE_TEMPLATES,
  type DefinitionData,
  type LevelPlan,
  type TemplateId,
} from '@interior-studio/core';
import { ArmchairIcon } from 'lucide-react';
import { Button } from '@/ui/button';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '@/ui/dropdown-menu';
import { useAddBody } from './AddBox';

/** Das Möbel bekommt eine eigene Kopie der Vorlage und lässt sich danach frei ändern. */
export const furnitureFrom = (id: TemplateId): DefinitionData => ({
  ...(structuredClone(FURNITURE_TEMPLATES[id]) as Omit<
    Extract<DefinitionData, { kind: 'furniture' }>,
    'kind'
  >),
  kind: 'furniture',
});

export function AddFurniture({ plan }: { plan: LevelPlan }) {
  const { add, blocked, disabled } = useAddBody(plan);
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button
          variant="ghost"
          size="sm"
          disabled={disabled}
          title={blocked ?? 'Stellt ein Möbel auf, das sich in Maßen und Aufteilung ändern lässt'}
        >
          <ArmchairIcon /> Möbel
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="start">
        {(Object.keys(FURNITURE_TEMPLATES) as TemplateId[]).map((id) => (
          <DropdownMenuItem key={id} onSelect={() => add(furnitureFrom(id))}>
            {FURNITURE_TEMPLATES[id].name}
          </DropdownMenuItem>
        ))}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
