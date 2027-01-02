import type { LevelPlan, Material } from '@interior-studio/core';
import type { ProjectFiles } from '@interior-studio/io';
import { readModel } from '@interior-studio/render/model';
import { useEffect, useState } from 'react';
import { SRGBColorSpace, Texture } from 'three';
import { useOpenProject } from '@/modules/projects/project-context';

type Model = Awaited<ReturnType<typeof readModel>>['object'];

/** Gelesene Modelle bleiben, bis ein anderes Projekt geöffnet wird. */
let cache = new Map<string, Promise<Model | undefined>>();
let owner: string | undefined;

async function read(files: ProjectFiles, projectId: string, sha256: string) {
  try {
    const file = (await files.list(projectId)).find((candidate) => candidate.sha256 === sha256);
    return file && (await readModel(await (await files.read(file)).arrayBuffer())).object;
  } catch {
    return undefined;
  }
}

/** Alle Modelle eines Geschosses, sobald sie gelesen sind. Was fehlt oder beschädigt ist, fehlt. */
export async function loadModels(
  bodies: LevelPlan['bodies'],
  files: ProjectFiles,
  projectId: string,
): Promise<ReadonlyMap<string, Model>> {
  if (owner !== projectId) {
    owner = projectId;
    cache = new Map();
  }
  const target = cache;
  const wanted = new Set(
    bodies.flatMap(({ definition }) => (definition.kind === 'model' ? [definition.sha256] : [])),
  );
  const loaded = new Map<string, Model>();
  await Promise.all(
    [...wanted].map(async (sha256) => {
      const reading = target.get(sha256) ?? read(files, projectId, sha256);
      target.set(sha256, reading);
      const model = await reading;
      if (model) loaded.set(sha256, model);
      // Beim nächsten Mal noch einmal versuchen: Die Datei kann inzwischen da sein.
      else target.delete(sha256);
    }),
  );
  return loaded;
}

/** Modelle für die Ansicht. Was in `missing` steht, erscheint als Quader. */
export function useModels({ bodies }: LevelPlan) {
  const { store, document, session } = useOpenProject();
  const { projectId } = document;
  const [loaded, setLoaded] = useState<{
    bodies: LevelPlan['bodies'];
    models: ReadonlyMap<string, Model>;
  }>();
  const models = loaded?.models;

  useEffect(() => {
    let current = true;
    void loadModels(bodies, store.files, projectId).then((models) => {
      if (current) setLoaded({ bodies, models });
    });
    return () => {
      current = false;
    };
    // Mit jedem neuen Stand aus dem Studio beginnt eine neue Sitzung. Dann kann die Datei da sein.
  }, [bodies, store, projectId, session]);

  const missing = bodies.flatMap(({ definition }) =>
    definition.kind === 'model' &&
    loaded?.bodies === bodies &&
    !loaded.models.has(definition.sha256)
      ? [definition.name]
      : [],
  );
  return { models, missing: [...new Set(missing)] };
}

/** Größer zeigt eine Grafikkarte Bilder nicht sicher an. */
const MAX_IMAGE = 2048;

const images = new Map<string, Promise<Texture | undefined>>();
let imageOwner: string | undefined;

async function readImage(files: ProjectFiles, projectId: string, sha256: string) {
  try {
    const file = (await files.list(projectId)).find((candidate) => candidate.sha256 === sha256);
    if (!file) return undefined;
    const url = URL.createObjectURL(await files.read(file));
    try {
      const image = new Image();
      image.src = url;
      await image.decode();
      const scale = Math.min(1, MAX_IMAGE / Math.max(image.naturalWidth, image.naturalHeight));
      const canvas = window.document.createElement('canvas');
      canvas.width = Math.max(1, Math.round(image.naturalWidth * scale));
      canvas.height = Math.max(1, Math.round(image.naturalHeight * scale));
      canvas.getContext('2d')!.drawImage(image, 0, 0, canvas.width, canvas.height);
      const texture = new Texture(canvas);
      texture.colorSpace = SRGBColorSpace;
      texture.anisotropy = 8;
      texture.needsUpdate = true;
      return texture;
    } finally {
      URL.revokeObjectURL(url);
    }
  } catch {
    return undefined;
  }
}

type Materials = Readonly<Record<string, Material>>;

/** Bilder aller Materialien, sobald sie gelesen sind. */
export async function loadImages(
  materials: Materials,
  files: ProjectFiles,
  projectId: string,
): Promise<ReadonlyMap<string, Texture>> {
  if (imageOwner !== projectId) {
    imageOwner = projectId;
    images.clear();
  }
  const loaded = new Map<string, Texture>();
  await Promise.all(
    Object.values(materials).map(async ({ image }) => {
      if (!image) return;
      const reading = images.get(image.sha256) ?? readImage(files, projectId, image.sha256);
      images.set(image.sha256, reading);
      const texture = await reading;
      if (texture) loaded.set(image.sha256, texture);
      else images.delete(image.sha256);
    }),
  );
  return loaded;
}

export function useImages(): ReadonlyMap<string, Texture> | undefined {
  const { store, document, session } = useOpenProject();
  const { projectId } = document;
  const { materials } = document.entities;
  const [loaded, setLoaded] = useState<ReadonlyMap<string, Texture>>();
  useEffect(() => {
    let current = true;
    void loadImages(materials, store.files, projectId).then((result) => {
      if (current) setLoaded(result);
    });
    return () => {
      current = false;
    };
  }, [materials, store, projectId, session]);
  return loaded;
}
