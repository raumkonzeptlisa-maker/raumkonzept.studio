import { newId, type Command, type Material } from '@interior-studio/core';
import { ImageIcon, PlusIcon, Trash2Icon } from 'lucide-react';
import { useRef, useState } from 'react';
import { PercentSlider } from '@/ui/percent-slider';
import { attempt } from '@/app/texts';
import { LengthInput } from '@/modules/plan/LengthInput';
import { useDraft } from '@/modules/projects/drafts';
import { fileFailure, hasPreview } from '@/modules/projects/files';
import { useOpenProject } from '@/modules/projects/project-context';
import { Button } from '@/ui/button';
import { Input } from '@/ui/input';

export function MaterialsPanel() {
  const { session, document } = useOpenProject();
  const [open, setOpen] = useState<string>();
  const [error, setError] = useState<string>();
  const materials = Object.values(document.entities.materials);
  const run = (command: Command) => {
    const problem = attempt(() => session.execute(command));
    setError(problem);
    return problem;
  };
  const add = () => {
    const id = newId();
    const material = {
      name: `Material ${materials.length + 1}`,
      color: '#b08a62',
      roughness: 0.7,
      metalness: 0,
    };
    if (run({ type: 'addMaterial', id, material }) === undefined) setOpen(id);
  };
  return (
    <div className="grid content-start gap-3 p-4">
      {materials.length === 0 && (
        <p className="text-muted-foreground">
          Noch kein Material angelegt. Danach lässt es sich Wänden, Böden und Möbeln zuweisen.
        </p>
      )}
      <ul className="grid gap-2">
        {materials.map((material) => (
          <li key={material.id} className="grid gap-2">
            <Button
              variant={open === material.id ? 'secondary' : 'ghost'}
              size="sm"
              className="justify-start"
              aria-expanded={open === material.id}
              onClick={() => setOpen(open === material.id ? undefined : material.id)}
            >
              <span
                aria-hidden
                className="size-4 rounded-sm border"
                style={{ backgroundColor: material.color }}
              />
              {material.name}
            </Button>
            {open === material.id && (
              <MaterialForm material={material} disabled={!session.editable} run={run} />
            )}
          </li>
        ))}
      </ul>
      {error !== undefined && (
        <p role="alert" className="text-destructive">
          {error}
        </p>
      )}
      <Button
        variant="outline"
        size="sm"
        className="justify-self-start"
        disabled={!session.editable}
        onClick={add}
      >
        <PlusIcon /> Material anlegen
      </Button>
    </div>
  );
}

interface FormProps {
  material: Material;
  disabled: boolean;
  run: (command: Command) => string | undefined;
}
function MaterialForm({ material, disabled, run }: FormProps) {
  const { id, image } = material;
  const { store, document, changed } = useOpenProject();
  const [problem, setProblem] = useState<string>();
  const input = useRef<HTMLInputElement>(null);
  const change = (changes: Extract<Command, { type: 'updateMaterial' }>['changes']) =>
    run({ type: 'updateMaterial', id, changes });
  const name = useDraft(material.name, (text) =>
    text.trim() ? change({ name: text.trim() }) : 'Ein Name ist nötig.',
  );
  const addImage = async (file: File) => {
    setProblem(undefined);
    try {
      if (!hasPreview(file.name)) return setProblem('Möglich sind Bilder als JPG, PNG oder WebP.');
      const bitmap = await createImageBitmap(file).catch(() => undefined);
      if (!bitmap) return setProblem('Die Bilddatei ist beschädigt.');
      const { width, height } = bitmap;
      bitmap.close();
      const { sha256 } = await store.files.add(document.projectId, file.name, file);
      changed();
      // Ohne Angabe zeigt das Bild einen Meter Breite, die Höhe folgt dem Seitenverhältnis.
      const size = { width: 1000, height: Math.max(1, Math.round((1000 * height) / width)) };
      setProblem(change({ image: { sha256, ...size } }));
    } catch (reason) {
      setProblem(fileFailure(reason));
    }
  };
  return (
    <div className="grid gap-2 border-l pl-3" data-testid="material-form">
      <Input
        {...name.input}
        aria-label="Name des Materials"
        aria-invalid={name.error !== undefined}
        disabled={disabled}
      />
      {name.error !== undefined && <p className="text-xs text-destructive">{name.error}</p>}
      <label className="flex items-center gap-2">
        Farbe
        <input
          type="color"
          value={material.color}
          disabled={disabled}
          className="h-7 w-12 rounded border border-input bg-transparent"
          onChange={(event) => change({ color: event.target.value })}
        />
        {image && <span className="text-muted-foreground">gilt in Listen, im Modell das Bild</span>}
      </label>
      <PercentSlider
        label="Glanz"
        value={1 - material.roughness}
        disabled={disabled}
        onChange={(value) => change({ roughness: 1 - value })}
      />
      <PercentSlider
        label="Metall"
        value={material.metalness}
        disabled={disabled}
        onChange={(metalness) => change({ metalness })}
      />
      {image && (
        <>
          <p>Diese Fläche zeigt das Bild in Wirklichkeit:</p>
          <LengthInput
            label="Breite"
            value={image.width}
            min={1}
            max={100_000}
            disabled={disabled}
            onChange={(width) => change({ image: { ...image, width } })}
          />
          <LengthInput
            label="Höhe"
            value={image.height}
            min={1}
            max={100_000}
            disabled={disabled}
            onChange={(height) => change({ image: { ...image, height } })}
          />
        </>
      )}
      <div className="flex flex-wrap gap-2">
        <Button
          variant="outline"
          size="xs"
          disabled={disabled}
          onClick={() => input.current?.click()}
        >
          <ImageIcon /> {image ? 'Anderes Bild' : 'Bild wählen'}
        </Button>
        {image && (
          <Button
            variant="outline"
            size="xs"
            disabled={disabled}
            onClick={() => change({ image: null })}
          >
            Ohne Bild
          </Button>
        )}
        <Button
          variant="outline"
          size="xs"
          disabled={disabled}
          title="Wo es verwendet wird, gilt wieder die neutrale Farbe"
          onClick={() => run({ type: 'removeMaterial', id })}
        >
          <Trash2Icon /> Löschen
        </Button>
        <input
          ref={input}
          type="file"
          accept=".jpg,.jpeg,.png,.webp"
          hidden
          data-testid="material-image"
          onChange={(event) => {
            const file = event.target.files?.[0];
            event.target.value = '';
            if (file) void addImage(file);
          }}
        />
      </div>
      {problem !== undefined && (
        <p role="alert" className="text-destructive">
          {problem}
        </p>
      )}
    </div>
  );
}
