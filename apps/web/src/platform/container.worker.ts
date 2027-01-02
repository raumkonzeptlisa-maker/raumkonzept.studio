import { readContainer, writeContainer } from '@interior-studio/io';

/** Ein Auftrag je Worker. So hält auch ein großes Projekt die Oberfläche nicht auf. */
export type ContainerJob = { read: File } | { write: Parameters<typeof writeContainer> };
export type ContainerAnswer<T> = { result: T } | { error: string };

self.onmessage = async ({ data }: MessageEvent<ContainerJob>) => {
  try {
    const result =
      'read' in data ? await readContainer(data.read) : await writeContainer(...data.write);
    self.postMessage({ result });
  } catch (error) {
    self.postMessage({ error: error instanceof Error ? error.message : String(error) });
  }
};
