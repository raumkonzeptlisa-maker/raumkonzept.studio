import { drawPlan, newId, SCALES, type Scale } from '@interior-studio/core';
import { safeFileName, writeDxf } from '@interior-studio/io';
import {
  AppWindowIcon,
  DoorOpenIcon,
  DownloadIcon,
  FileTextIcon,
  MousePointer2Icon,
  PencilLineIcon,
  PlusIcon,
  RectangleVerticalIcon,
  RulerIcon,
  SquareIcon,
  type LucideIcon,
} from 'lucide-react';
import { useState } from 'react';
import { attempt, LAYER_LABELS, messageOf } from '@/app/texts';
import { Button } from '@/ui/button';
import { NativeSelect, NativeSelectOption } from '@/ui/native-select';
import { AddBox } from '@/modules/model/AddBox';
import { AddFurniture } from '@/modules/model/AddFurniture';
import { BuildingImport } from '@/modules/model/BuildingImport';
import { commitDrafts } from '@/modules/projects/drafts';
import { projectOf } from '@/modules/projects/project-context';
import { saveFile } from '@/platform/files';
import { LengthInput } from './LengthInput';
import { PdfDialog } from './PdfDialog';
import { PlanCanvas } from './PlanCanvas';
import { setPlan, usePlan } from './plan-state';
import {
  isOpeningTool,
  type DimensionDirection,
  type OpeningSize,
  type Selection,
  type Tool,
  type ToolOptions,
} from './tools';

const TOOLS: { id: Tool; label: string; icon: LucideIcon; layer?: Selection['layer'] }[] = [
  { id: 'select', label: 'Auswählen', icon: MousePointer2Icon },
  { id: 'room', label: 'Raum', icon: SquareIcon, layer: 'walls' },
  { id: 'wall', label: 'Wand', icon: PencilLineIcon, layer: 'walls' },
  { id: 'door', label: 'Tür', icon: DoorOpenIcon, layer: 'openings' },
  { id: 'window', label: 'Fenster', icon: AppWindowIcon, layer: 'openings' },
  { id: 'passage', label: 'Durchgang', icon: RectangleVerticalIcon, layer: 'openings' },
  { id: 'dimension', label: 'Maß', icon: RulerIcon, layer: 'dimensions' },
];

export function PlanPanel() {
  const { session, document, tool, levels, plan, scale } = usePlan();
  const [error, setError] = useState<string>();
  const [exporting, setExporting] = useState(false);

  if (!plan) {
    const add = () =>
      setError(
        attempt(() =>
          session.execute({
            type: 'addLevel',
            id: newId(),
            name: 'Erdgeschoss',
            elevation: 0,
            height: 2500,
          }),
        ),
      );
    return (
      <div className="grid justify-items-start gap-3 p-4">
        <p className="text-muted-foreground">Gezeichnet wird auf einem Geschoss.</p>
        <Button size="sm" onClick={add} disabled={!session.editable}>
          <PlusIcon /> Erdgeschoss anlegen
        </Button>
        <BuildingImport />
        {error !== undefined && (
          <p role="alert" className="text-destructive">
            {error}
          </p>
        )}
      </div>
    );
  }

  /** Auf einer gesperrten oder unsichtbaren Ebene entsteht nichts Neues. */
  const blocked = (layer: Selection['layer'] | undefined) => {
    const settings = layer && document.settings.layers?.[layer];
    if (!settings?.hidden && !settings?.locked) return undefined;
    return `Die Ebene ${LAYER_LABELS[layer!]} ist ${settings.hidden ? 'ausgeblendet' : 'gesperrt'}.`;
  };
  const active = TOOLS.find(({ id }) => id === tool)!;
  if (tool !== 'select' && (blocked(active.layer) !== undefined || !session.editable))
    queueMicrotask(() => setPlan({ tool: 'select' }));

  const exportDxf = async () => {
    commitDrafts();
    setError(undefined);
    const latest = session.getState().history.document;
    const { number, title } = projectOf(latest);
    const content = writeDxf(drawPlan(latest, plan.level.id, scale), scale);
    try {
      await saveFile(
        safeFileName(`${number} ${title} Grundriss ${plan.level.name}`, '.dxf'),
        new Blob([content], { type: 'image/vnd.dxf' }),
      );
    } catch (failure) {
      setError(messageOf(failure));
    }
  };

  return (
    <div className="flex h-full flex-col">
      <div
        role="toolbar"
        aria-label="Werkzeuge"
        className="flex flex-wrap items-center gap-1 border-b px-2 py-1"
      >
        {TOOLS.map(({ id, label, icon: Icon, layer }) => (
          <Button
            key={id}
            variant={id === tool ? 'secondary' : 'ghost'}
            size="sm"
            aria-pressed={id === tool}
            disabled={id !== 'select' && (!session.editable || blocked(layer) !== undefined)}
            title={blocked(layer)}
            onClick={() => setPlan({ tool: id })}
          >
            <Icon /> {label}
          </Button>
        ))}
        <AddFurniture plan={plan} />
        <AddBox plan={plan} />
      </div>
      <div className="flex flex-wrap items-center gap-x-4 gap-y-1 border-b px-3 py-1 text-xs">
        {tool !== 'select' && <ToolSettings key={tool} tool={tool} />}
        <div className="ml-auto flex items-center gap-2">
          {levels.length > 1 && (
            <NativeSelect
              size="sm"
              aria-label="Geschoss im Plan"
              value={plan.level.id}
              onChange={(event) =>
                setPlan({ levelId: event.target.value, selection: undefined, tool: 'select' })
              }
            >
              {levels.map(({ id, name }) => (
                <NativeSelectOption key={id} value={id}>
                  {name}
                </NativeSelectOption>
              ))}
            </NativeSelect>
          )}
          <NativeSelect
            size="sm"
            aria-label="Maßstab der Beschriftung"
            title="Bestimmt, wie groß Schrift und Striche zum Plan stehen"
            value={scale}
            onChange={(event) => setPlan({ scale: Number(event.target.value) as Scale })}
          >
            {SCALES.map((value) => (
              <NativeSelectOption key={value} value={value}>
                1:{value}
              </NativeSelectOption>
            ))}
          </NativeSelect>
          <Button variant="outline" size="sm" onClick={() => setExporting(true)}>
            <FileTextIcon /> Als PDF
          </Button>
          <Button
            variant="outline"
            size="sm"
            title="Zeichnung für CAD-Programme: 1 Einheit = 1 mm, mit allen sichtbaren Ebenen"
            onClick={() => void exportDxf()}
          >
            <DownloadIcon /> Als DXF
          </Button>
          <BuildingImport />
        </div>
      </div>
      {error !== undefined && (
        <p role="alert" className="border-b px-3 py-1 text-destructive">
          {error}
        </p>
      )}
      <PlanCanvas plan={plan} />
      <PdfDialog open={exporting} onOpenChange={setExporting} plan={plan} />
    </div>
  );
}

function ToolSettings({ tool }: { tool: Exclude<Tool, 'select'> }) {
  const { options } = usePlan();
  const change = (changes: Partial<ToolOptions>) =>
    setPlan({ options: { ...options, ...changes } });
  const thickness = (
    <LengthInput
      label="Wanddicke"
      value={options.thickness}
      min={10}
      max={2000}
      onChange={(value) => change({ thickness: value })}
    />
  );
  if (tool === 'room') return thickness;
  if (tool === 'wall')
    return (
      <>
        {thickness}
        <label className="flex items-center gap-2">
          Gezeichnet wird
          <NativeSelect
            size="sm"
            value={options.reference}
            onChange={(event) =>
              change({ reference: event.target.value as ToolOptions['reference'] })
            }
          >
            <NativeSelectOption value="left">die linke Seite</NativeSelectOption>
            <NativeSelectOption value="axis">die Mitte</NativeSelectOption>
            <NativeSelectOption value="right">die rechte Seite</NativeSelectOption>
          </NativeSelect>
        </label>
      </>
    );
  if (tool === 'dimension')
    return (
      <label className="flex items-center gap-2">
        Richtung
        <NativeSelect
          size="sm"
          value={options.direction}
          onChange={(event) => change({ direction: event.target.value as DimensionDirection })}
        >
          <NativeSelectOption value="auto">nach Lage</NativeSelectOption>
          <NativeSelectOption value="horizontal">waagerecht</NativeSelectOption>
          <NativeSelectOption value="vertical">senkrecht</NativeSelectOption>
          <NativeSelectOption value="parallel">entlang der Punkte</NativeSelectOption>
        </NativeSelect>
      </label>
    );
  if (!isOpeningTool(tool)) return null;
  const size = options.sizes[tool];
  const field = (key: keyof OpeningSize, label: string, min: number) => (
    <LengthInput
      label={label}
      value={size[key]}
      min={min}
      max={20_000}
      onChange={(value) =>
        change({ sizes: { ...options.sizes, [tool]: { ...size, [key]: value } } })
      }
    />
  );
  return (
    <>
      {field('width', 'Breite', 50)}
      {field('height', 'Höhe', 50)}
      {tool === 'window' && field('sill', 'Brüstung', 0)}
    </>
  );
}
