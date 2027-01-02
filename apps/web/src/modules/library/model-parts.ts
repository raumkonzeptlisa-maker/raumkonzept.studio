import type { RecordFile } from '@interior-studio/core';
import type { RecordRegister } from '@interior-studio/io';
import { useEffect, useState } from 'react';

/** Namen der Teile eines Modells aus der Bibliothek. Die 3D-Bibliothek lädt erst hierfür. */
export function useLibraryModelParts(
  register: RecordRegister,
  model: RecordFile | null,
): readonly string[] | undefined {
  const sha256 = model?.sha256;
  const [loaded, setLoaded] = useState<{ sha256: string; names: readonly string[] }>();
  useEffect(() => {
    if (sha256 === undefined) return undefined;
    let current = true;
    void (async () => {
      const { partNamesOf } = await import('@/modules/model/model-source');
      const names = await partNamesOf(await register.download(sha256));
      if (current) setLoaded({ sha256, names });
    })().catch(() => {
      if (current) setLoaded({ sha256, names: [] });
    });
    return () => {
      current = false;
    };
  }, [register, sha256]);
  return loaded && loaded.sha256 === sha256 ? loaded.names : undefined;
}
