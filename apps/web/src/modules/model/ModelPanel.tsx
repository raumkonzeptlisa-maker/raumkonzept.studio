import { safeFileName, writeIfc, writeStep } from '@interior-studio/io';
import {
  readModel,
  writeModel,
  type Direction,
  type ModelFormat,
} from '@interior-studio/render/model';
import type { MeshSetup } from '@interior-studio/render/mesh-file';
import {
  exchangeParts,
  type LevelPlan,
  type PlanLayer,
  type SectionCut,
} from '@interior-studio/core';
import {
  BoxesIcon,
  ChevronDownIcon,
  DownloadIcon,
  FlipHorizontal2Icon,
  FootprintsIcon,
  Rotate3dIcon,
} from 'lucide-react';
import { useRef, useState } from 'react';
import { nameOf } from '@/modules/plan/ElementsPanel';
import { LengthInput } from '@/modules/plan/LengthInput';
import { setPlan, usePlan } from '@/modules/plan/plan-state';
import { commitDrafts } from '@/modules/projects/drafts';
import { projectOf } from '@/modules/projects/project-context';
import { readSolids } from '@/platform/exchange';
import { saveFile } from '@/platform/files';
import { Button } from '@/ui/button';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '@/ui/dropdown-menu';
import { NativeSelect, NativeSelectOption } from '@/ui/native-select';
import { AddBox, useAddBody } from './AddBox';
import { AddFurniture } from './AddFurniture';
import { defaultCamera, ModelCanvas, walkingCamera } from './ModelCanvas';
import { MeshImportDialog, type OpenedMesh } from './MeshImportDialog';
import { modelFailure } from './model-errors';
import { loadImages, loadModels, useImages, useModels } from './use-models';

const DIRECTIONS: Record<Direction, string> = {
  corner: 'Übersicht',
  top: 'Von oben',
  front: 'Von vorn',
  back: 'Von hinten',
  left: 'Von links',
  right: 'Von rechts',
};
/** Alles, was sich als Modell aufstellen lässt. Bilder und `.mtl` gehören zu einem Modell dazu. */
const ACCEPTED =
  '.glb,.gltf,.obj,.mtl,.stl,.fbx,.dae,.3ds,.step,.stp,.bin,.png,.jpg,.jpeg,.webp,.bmp,.tga';
const isStep = (name: string) => /\.(step|stp)$/i.test(name);
const IFC_NAMES = {
  wall: 'Wand',
  door: 'Tür',
  window: 'Fenster',
  passage: 'Durchgang',
  corner: 'Anschluss',
  light: 'Leuchte',
};
type Format = ModelFormat | 'ifc' | 'step';
const FORMATS: readonly [format: Exclude<Format, 'glb'>, label: string, use: string][] = [
  ['ifc', 'IFC', 'ganzes Gebäude für Architektur- und BIM-Programme'],
  ['step', 'STEP', 'echte Körper für CAD und Maschinen'],
  ['obj', 'OBJ', 'Flächen mit Farben, als ZIP'],
  ['stl', 'STL', 'Flächen ohne Farben, für 3D-Druck'],
  ['usdz', 'USDZ', 'Ansicht im Raum auf iPhone und iPad'],
];
const ENDINGS: Record<Format, string> = {
  glb: '.glb',
  ifc: '.ifc',
  step: '.step',
  obj: '.zip',
  stl: '.stl',
  usdz: '.usdz',
};
const PARTS: Record<string, string> = {
  wall: 'Anschluss',
  floor: 'Boden',
  glass: 'Fenster',
  door: 'Tür',
};

export function ModelPanel() {
  const { plan } = usePlan();
  const [supported] = useState(
    () => document.createElement('canvas').getContext('webgl2') !== null,
  );
  if (!plan)
    return (
      <p className="p-4 text-muted-foreground">
        Noch kein Geschoss angelegt. Im Arbeitsbereich „Grundriss“ beginnt die Zeichnung.
      </p>
    );
  if (!supported)
    return (
      <p role="alert" className="p-4">
        Dieses Gerät zeigt keine 3D-Ansicht an, weil WebGL 2 fehlt. Der Grundriss funktioniert ohne.
      </p>
    );
  return <Model plan={plan} />;
}

const baseOf = (name: string) => name.replace(/\.[^.]+$/, '');

function Model({ plan }: { plan: LevelPlan }) {
  const { session, document, levels, walking, cut, selection, store, changed } = usePlan();
  const { models, missing } = useModels(plan);
  const images = useImages();
  const { add, blocked, disabled } = useAddBody(plan);
  const input = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string>();
  const [note, setNote] = useState<string>();
  const [opened, setOpened] = useState<OpenedMesh>();
  const room = selection?.layer === 'rooms' ? selection.ids[0] : undefined;

  const perform = async (action: () => Promise<unknown>) => {
    setBusy(true);
    setError(undefined);
    setNote(undefined);
    try {
      await action();
    } catch (reason) {
      setError(modelFailure(reason));
    } finally {
      setBusy(false);
    }
  };
  /** Erst prüfen, dann aufnehmen: Ein unbrauchbares Modell landet nicht im Projekt. */
  const place = async (title: string, content: Blob) => {
    const { size } = await readModel(await content.arrayBuffer());
    const { sha256 } = await store.files.add(document.projectId, `${title}.glb`, content);
    changed();
    add({ kind: 'model', name: title, size, sha256 });
  };
  const addModel = (files: File[]) =>
    void perform(async () => {
      const glb = files.find(({ name }) => /\.glb$/i.test(name));
      if (glb) return place(baseOf(glb.name), glb);
      // Die Leser für andere Programme sind groß und laden erst, wenn jemand sie braucht.
      const { meshFormatOf, openMeshFile, rawMeshesToGlb } =
        await import('@interior-studio/render/mesh-file');
      const step = files.find(({ name }) => isStep(name));
      if (step) {
        const content = await rawMeshesToGlb(await readSolids(step));
        return place(baseOf(step.name), new Blob([content]));
      }
      if (!files.some(({ name }) => meshFormatOf(name))) {
        setError(
          'Darin ist kein Modell. Möglich sind GLB, GLTF, OBJ, STL, FBX, DAE, 3DS und STEP.',
        );
        return;
      }
      const file = await openMeshFile(files);
      setOpened({ name: files.find(({ name }) => meshFormatOf(name))!.name, file });
    });
  const acceptMesh = ({ name, file }: OpenedMesh, setup: MeshSetup) =>
    void perform(async () => {
      const { meshFileToGlb } = await import('@interior-studio/render/mesh-file');
      await place(baseOf(name), new Blob([await meshFileToGlb(file, setup)]));
      setOpened(undefined);
    });
  const contentOf = async (format: Format): Promise<BlobPart> => {
    const { materials } = document.entities;
    const hidden = new Set(
      Object.entries(document.settings.layers ?? {}).flatMap(([layer, settings]) =>
        settings.hidden ? [layer as PlanLayer] : [],
      ),
    );
    const label = (kind: string, id: string | undefined) =>
      id === undefined || kind === 'glass' || kind === 'door'
        ? (PARTS[kind] ?? kind)
        : nameOf(plan, id);
    if (format === 'step') {
      const parts = exchangeParts(plan, materials, hidden);
      const named = parts.map(({ kind, id, solids }) => ({ name: label(kind, id), solids }));
      return writeStep(named, titleOf(), new Date().toISOString());
    }
    const loaded = await loadModels(plan.bodies, store.files, document.projectId);
    const loadedImages = await loadImages(materials, store.files, document.projectId);
    const options = { hidden, models: loaded, images: loadedImages, materials, cut };
    return writeModel(plan, options, label, format as ModelFormat);
  };
  const titleOf = () => {
    const { number, title } = projectOf(document);
    return `${number} ${title} ${plan.level.name}`;
  };
  const exportModel = (format: Format) =>
    void perform(async () => {
      commitDrafts();
      const latest = session.getState().history.document;
      const { number, title } = projectOf(latest);
      let boxes = plan.bodies.flatMap(({ definition }) =>
        definition.kind === 'model' ? [definition.name] : [],
      );
      let content: BlobPart;
      if (format === 'ifc') {
        const file = writeIfc(latest, { at: new Date().toISOString(), names: IFC_NAMES });
        content = file.content;
        boxes = file.simplified;
      } else content = await contentOf(format);
      // Ein Gebäude in IFC umfasst alle Geschosse, alles andere nur das gezeigte.
      const name = format === 'ifc' ? `${number} ${title}` : titleOf();
      const written = await saveFile(safeFileName(name, ENDINGS[format]), new Blob([content]));
      if (written && (format === 'ifc' || format === 'step') && boxes.length > 0)
        setNote(
          `Modelle aus Dateien stehen in ${format.toUpperCase()} als Quader: ${[...new Set(boxes)].join(', ')}`,
        );
    });

  return (
    <div className="flex h-full flex-col">
      <div
        role="toolbar"
        aria-label="Modellwerkzeuge"
        className="flex flex-wrap items-center gap-1 border-b px-2 py-1"
      >
        <Button
          variant={walking ? 'ghost' : 'secondary'}
          size="sm"
          aria-pressed={!walking}
          onClick={() => walking && setPlan({ walking: false, camera: undefined })}
        >
          <Rotate3dIcon /> Drehen
        </Button>
        <Button
          variant={walking ? 'secondary' : 'ghost'}
          size="sm"
          aria-pressed={walking}
          title="Stellt dich in Augenhöhe in den gewählten Raum"
          onClick={() => setPlan({ walking: true, camera: walkingCamera(plan, room) })}
        >
          <FootprintsIcon /> Gehen
        </Button>
        <NativeSelect
          size="sm"
          aria-label="Blickrichtung"
          value=""
          onChange={(event) => {
            const canvas = window.document.querySelector('[data-testid="model-canvas"]')!;
            setPlan({
              walking: false,
              camera: defaultCamera(
                plan,
                canvas.clientWidth / Math.max(1, canvas.clientHeight),
                event.target.value as Direction,
              ),
            });
          }}
        >
          <NativeSelectOption value="" disabled>
            Blick
          </NativeSelectOption>
          {Object.entries(DIRECTIONS).map(([id, label]) => (
            <NativeSelectOption key={id} value={id}>
              {label}
            </NativeSelectOption>
          ))}
        </NativeSelect>
        <AddFurniture plan={plan} />
        <AddBox plan={plan} />
        <Button
          variant="ghost"
          size="sm"
          disabled={disabled || busy}
          title={
            blocked ??
            'Stellt ein Modell aus GLB, GLTF, OBJ, STL, FBX, DAE, 3DS oder STEP auf. Bilder dazu bitte mit auswählen.'
          }
          onClick={() => input.current?.click()}
        >
          <BoxesIcon /> Modell aus Datei
        </Button>
        <input
          ref={input}
          type="file"
          accept={ACCEPTED}
          multiple
          hidden
          data-testid="model-file"
          onChange={(event) => {
            const files = [...(event.target.files ?? [])];
            event.target.value = '';
            if (files.length > 0) addModel(files);
          }}
        />
      </div>
      <div className="flex flex-wrap items-center gap-x-4 gap-y-1 border-b px-3 py-1 text-xs">
        <CutSettings plan={plan} />
        <div className="ml-auto flex items-center gap-2">
          {levels.length > 1 && (
            <NativeSelect
              size="sm"
              aria-label="Geschoss im Modell"
              value={plan.level.id}
              onChange={(event) =>
                setPlan({ levelId: event.target.value, selection: undefined, camera: undefined })
              }
            >
              {levels.map(({ id, name }) => (
                <NativeSelectOption key={id} value={id}>
                  {name}
                </NativeSelectOption>
              ))}
            </NativeSelect>
          )}
          <Button variant="outline" size="sm" disabled={busy} onClick={() => exportModel('glb')}>
            <DownloadIcon /> Als GLB
          </Button>
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button variant="outline" size="sm" disabled={busy}>
                Andere Formate <ChevronDownIcon />
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end" className="w-auto">
              {FORMATS.map(([format, label, use]) => (
                <DropdownMenuItem key={format} onSelect={() => exportModel(format)}>
                  <span className="w-12 font-medium">{label}</span>
                  <span className="text-muted-foreground">{use}</span>
                </DropdownMenuItem>
              ))}
            </DropdownMenuContent>
          </DropdownMenu>
        </div>
      </div>
      {error !== undefined && (
        <p role="alert" className="border-b px-3 py-1 text-destructive">
          {error}
        </p>
      )}
      {busy && !error && (
        <p role="status" className="border-b px-3 py-1 text-muted-foreground">
          Datei wird verarbeitet …
        </p>
      )}
      {note !== undefined && (
        <p role="status" className="border-b px-3 py-1 text-muted-foreground">
          {note}
        </p>
      )}
      <MeshImportDialog
        opened={opened}
        busy={busy}
        error={error}
        onClose={() => setOpened(undefined)}
        onAccept={acceptMesh}
      />
      {missing.length > 0 && (
        <p className="border-b px-3 py-1 text-warning">
          Als Quader gezeigt, weil die Modelldatei im Projekt fehlt: {missing.join(', ')}
        </p>
      )}
      <ModelCanvas
        key={`${session.editable}:${plan.level.id}`}
        plan={plan}
        models={models}
        images={images}
      />
    </div>
  );
}

const AXES: Record<SectionCut['axis'], string> = { z: 'waagerecht', x: 'quer', y: 'längs' };

/** Ausdehnung der Wände entlang einer Achse, für den Schieber. */
function rangeOf(plan: LevelPlan, axis: SectionCut['axis']): [number, number] {
  if (axis === 'z') return [0, plan.level.height];
  const index = axis === 'x' ? 0 : 1;
  const values = [...plan.walls.values()].flatMap(({ wall: { start, end, thickness } }) => [
    Math.min(start[index], end[index]) - thickness,
    Math.max(start[index], end[index]) + thickness,
  ]);
  return values.length > 0 ? [Math.min(...values), Math.max(...values)] : [0, 1000];
}

function CutSettings({ plan }: { plan: LevelPlan }) {
  const { cut } = usePlan();
  const choose = (axis: SectionCut['axis'] | '') => {
    if (!axis) return setPlan({ cut: undefined });
    const [min, max] = rangeOf(plan, axis);
    const at = axis === 'z' ? Math.min(1200, max) : Math.round((min + max) / 2);
    // Weg fällt die Hälfte, die in der Übersicht vorn steht.
    setPlan({ cut: { axis, at, keep: axis === 'y' ? 'high' : 'low' } });
  };
  const range = cut && rangeOf(plan, cut.axis);
  return (
    <>
      <label className="flex items-center gap-2">
        Schnitt
        <NativeSelect
          size="sm"
          value={cut?.axis ?? ''}
          onChange={(event) => choose(event.target.value as SectionCut['axis'] | '')}
        >
          <NativeSelectOption value="">keiner</NativeSelectOption>
          {Object.entries(AXES).map(([axis, label]) => (
            <NativeSelectOption key={axis} value={axis}>
              {label}
            </NativeSelectOption>
          ))}
        </NativeSelect>
      </label>
      {cut && range && (
        <>
          <input
            type="range"
            aria-label="Lage des Schnitts"
            min={Math.round(range[0])}
            max={Math.round(range[1])}
            step={10}
            value={cut.at}
            onChange={(event) => setPlan({ cut: { ...cut, at: Number(event.target.value) } })}
          />
          <LengthInput
            label={cut.axis === 'z' ? 'in Höhe' : 'bei'}
            value={cut.at}
            onChange={(at) => setPlan({ cut: { ...cut, at } })}
          />
          <Button
            variant="ghost"
            size="sm"
            onClick={() => setPlan({ cut: { ...cut, keep: cut.keep === 'low' ? 'high' : 'low' } })}
          >
            <FlipHorizontal2Icon /> Andere Hälfte
          </Button>
        </>
      )}
    </>
  );
}
