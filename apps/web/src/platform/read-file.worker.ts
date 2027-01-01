import { readContainer } from '@interior-studio/io';

self.onmessage = async (event: MessageEvent<File>) => {
  const bytes = new Uint8Array(await event.data.arrayBuffer());
  self.postMessage(await readContainer(bytes));
};
