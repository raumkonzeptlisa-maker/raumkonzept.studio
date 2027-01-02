import type { ProjectFiles } from '@interior-studio/io';
import { useEffect, useState } from 'react';
import { useOpenProject } from '@/modules/projects/project-context';

/** Ein Bild aus den Projektdateien, sonst `undefined`. */
export async function readProjectImage(
  files: ProjectFiles,
  projectId: string,
  sha256: string,
): Promise<Blob | undefined> {
  try {
    const file = (await files.list(projectId)).find((candidate) => candidate.sha256 === sha256);
    return file && (await files.read(file));
  } catch {
    return undefined;
  }
}

/** Adressen der Bilder zum Anzeigen. `null` heißt: Die Datei fehlt oder ist beschädigt. */
export function useProjectImages(hashes: readonly string[]): ReadonlyMap<string, string | null> {
  const { store, document, session } = useOpenProject();
  const { projectId } = document;
  const key = [...new Set(hashes)].sort().join(' ');
  const [urls, setUrls] = useState<ReadonlyMap<string, string | null>>(new Map());
  useEffect(() => {
    let wanted = true;
    const created: string[] = [];
    void Promise.all(
      key
        .split(' ')
        .filter(Boolean)
        .map(async (sha256) => {
          const content = await readProjectImage(store.files, projectId, sha256);
          if (!content || !wanted) return [sha256, null] as const;
          const url = URL.createObjectURL(content);
          created.push(url);
          return [sha256, url] as const;
        }),
    ).then((entries) => wanted && setUrls(new Map(entries)));
    return () => {
      wanted = false;
      for (const url of created) URL.revokeObjectURL(url);
    };
  }, [key, store, projectId, session]);
  return urls;
}
