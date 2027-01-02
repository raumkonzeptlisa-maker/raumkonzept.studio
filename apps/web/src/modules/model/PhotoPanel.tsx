import { PLAN_LAYERS } from '@interior-studio/core';
import { safeFileName } from '@interior-studio/io';
import { traceScene } from '@interior-studio/render/photo';
import { CameraIcon, DownloadIcon, FolderPlusIcon, SquareIcon } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { usePlan } from '@/modules/plan/plan-state';
import { fileFailure } from '@/modules/projects/files';
import { projectOf } from '@/modules/projects/project-context';
import { saveFile } from '@/platform/files';
import { Button } from '@/ui/button';
import { NativeSelect, NativeSelectOption } from '@/ui/native-select';
import { readPixels, startPhoto, type PhotoJob } from './photo-job';
import { loadImages, loadModels } from './use-models';

const SIZES = {
  klein: [960, 540],
  mittel: [1920, 1080],
  gross: [2560, 1440],
  hoch: [1080, 1350],
} as const;
const SIZE_LABELS: Record<keyof typeof SIZES, string> = {
  klein: 'Klein, 960 × 540',
  mittel: 'Mittel, 1920 × 1080',
  gross: 'Groß, 2560 × 1440',
  hoch: 'Hochformat, 1080 × 1350',
};
const QUALITIES = { entwurf: 24, gut: 120, fein: 500 } as const;
const QUALITY_LABELS: Record<keyof typeof QUALITIES, string> = {
  entwurf: 'Entwurf',
  gut: 'Gut',
  fein: 'Fein, dauert lange',
};

/** Rechnet aus dem jetzigen Blick ein Bild mit echtem Lichtverlauf. */
export function PhotoPanel() {
  const { session, document, plan, camera, cut, store, changed } = usePlan();
  const [size, setSize] = useState<keyof typeof SIZES>('klein');
  const [quality, setQuality] = useState<keyof typeof QUALITIES>('entwurf');
  const [progress, setProgress] = useState<number>();
  const [stopping, setStopping] = useState(false);
  const [result, setResult] = useState<{ blob: Blob; url: string }>();
  const [message, setMessage] = useState<{ text: string; failed: boolean }>();
  const stage = useRef<HTMLDivElement>(null);
  const job = useRef<PhotoJob>(undefined);
  const gone = useRef(false);

  // Wer das Panel schließt, bricht die Rechnung ab.
  useEffect(() => {
    gone.current = false;
    return () => {
      gone.current = true;
      job.current?.cancel();
    };
  }, []);
  useEffect(() => () => void (result && URL.revokeObjectURL(result.url)), [result]);

  const start = async () => {
    if (!plan || !camera) return;
    setMessage(undefined);
    setResult(undefined);
    setStopping(false);
    setProgress(0);
    try {
      const { materials } = document.entities;
      const [models, images] = await Promise.all([
        loadModels(plan.bodies, store.files, document.projectId),
        loadImages(materials, store.files, document.projectId),
      ]);
      if (gone.current) return;
      const [width, height] = SIZES[size];
      const { lighting } = document.settings;
      const scene = traceScene(
        plan,
        {
          width,
          height,
          camera,
          lighting,
          hidden: new Set(
            PLAN_LAYERS.filter((layer) => document.settings.layers?.[layer]?.hidden === true),
          ),
          cut,
          materials,
          models,
          images,
        },
        readPixels,
      );
      job.current = startPhoto(scene, {
        passes: QUALITIES[quality],
        brightness: lighting?.mode === 'real' ? 2 ** lighting.exposure : 1,
        onProgress: (part) => setProgress(Math.floor(part * 100)),
      });
      const { canvas, done } = job.current;
      canvas.className = 'w-full rounded border';
      canvas.dataset.testid = 'photo-canvas';
      stage.current?.replaceChildren(canvas);
      const blob = await done;
      if (blob && !gone.current) setResult({ blob, url: URL.createObjectURL(blob) });
    } catch (error) {
      setMessage({ text: fileFailure(error), failed: true });
    } finally {
      job.current = undefined;
      stage.current?.replaceChildren();
      setProgress(undefined);
    }
  };
  const fileName = () => {
    const { number, title } = projectOf(document);
    return safeFileName(`${number} ${title} Bild`, '.png');
  };
  const keep = async () => {
    try {
      await store.files.add(document.projectId, fileName(), result!.blob);
      changed();
      setMessage({ text: 'Das Bild liegt jetzt bei den Dateien des Projekts.', failed: false });
    } catch (error) {
      setMessage({ text: fileFailure(error), failed: true });
    }
  };
  const busy = progress !== undefined;
  return (
    <div className="grid content-start gap-3 p-4">
      <p className="text-muted-foreground">
        Rechnet aus dem jetzigen Blick im Modell ein Bild mit Schatten und zurückgeworfenem Licht.
        Ort, Zeit und Leuchten stehen unter „Licht“.
      </p>
      <div className="flex flex-wrap gap-2">
        <NativeSelect
          size="sm"
          aria-label="Bildgröße"
          value={size}
          disabled={busy}
          onChange={(event) => setSize(event.target.value as keyof typeof SIZES)}
        >
          {Object.entries(SIZE_LABELS).map(([id, label]) => (
            <NativeSelectOption key={id} value={id}>
              {label}
            </NativeSelectOption>
          ))}
        </NativeSelect>
        <NativeSelect
          size="sm"
          aria-label="Güte"
          value={quality}
          disabled={busy}
          onChange={(event) => setQuality(event.target.value as keyof typeof QUALITIES)}
        >
          {Object.entries(QUALITY_LABELS).map(([id, label]) => (
            <NativeSelectOption key={id} value={id}>
              {label}
            </NativeSelectOption>
          ))}
        </NativeSelect>
      </div>
      {busy ? (
        <div className="flex items-center gap-3">
          <progress max={100} value={progress} aria-label="Fortschritt" />
          <span className="tabular-nums">{progress} %</span>
          <Button
            variant="outline"
            size="sm"
            disabled={stopping}
            onClick={() => {
              setStopping(true);
              job.current?.finish();
            }}
          >
            <SquareIcon /> So genügt es
          </Button>
        </div>
      ) : (
        <Button
          size="sm"
          className="justify-self-start"
          disabled={!plan || !camera}
          title={camera ? undefined : 'Zuerst das Modell öffnen'}
          onClick={() => void start()}
        >
          <CameraIcon /> Bild rechnen
        </Button>
      )}
      <div ref={stage} />
      {result && (
        <>
          <img
            src={result.url}
            alt="Gerechnetes Bild des Modells"
            className="w-full rounded border"
            data-testid="photo"
          />
          <div className="flex flex-wrap gap-2">
            <Button
              variant="outline"
              size="sm"
              onClick={() =>
                saveFile(fileName(), result.blob).catch((error: unknown) =>
                  setMessage({ text: fileFailure(error), failed: true }),
                )
              }
            >
              <DownloadIcon /> Als PNG sichern
            </Button>
            <Button
              variant="outline"
              size="sm"
              disabled={!session.editable}
              onClick={() => void keep()}
            >
              <FolderPlusIcon /> Zu den Projektdateien
            </Button>
          </div>
        </>
      )}
      {message && (
        <p
          role={message.failed ? 'alert' : 'status'}
          className={message.failed ? 'text-destructive' : undefined}
        >
          {message.text}
        </p>
      )}
    </div>
  );
}
