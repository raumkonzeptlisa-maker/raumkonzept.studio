/* Leistungsmessung mit 10.000 Möbeln. Nur lokal ausführen, nie in der CI. */
import os from 'node:os';
import { performance } from 'node:perf_hooks';
import {
  createDocument,
  execute,
  newId,
  openDocument,
  redo,
  startHistory,
  undo,
  type Command,
} from '../src/index';

const at = new Date().toISOString();
const hash = `sha256:${'a'.repeat(64)}`;
const document = createDocument({ id: newId(), number: '1', title: 'Messung', at });
const levelId = newId();
document.entities.levels[levelId] = {
  id: levelId,
  type: 'level',
  name: 'EG',
  elevation: 0,
  height: 2500,
  createdAt: at,
  updatedAt: at,
};
const products = Array.from({ length: 200 }, () => ({ id: newId(), rev: 1 }));
document.catalogPins = products.map((product) => ({ kind: 'product', ...product, hash }));
const ids = Array.from({ length: 10_000 }, newId);
ids.forEach((id, i) => {
  document.entities.placements[id] = {
    id,
    type: 'placement',
    levelId,
    ref: products[i % 200]!,
    transform: { position: [i, i, 0], rotation: 0 },
    config: {},
    createdAt: at,
    updatedAt: at,
  };
});

function measure(name: string, runs: number, action: (run: number) => void): void {
  const times = Array.from({ length: runs }, (_, run) => {
    const begin = performance.now();
    action(run);
    return performance.now() - begin;
  });
  const first = times[0]!;
  times.sort((a, b) => a - b);
  const at = (share: number) => times[Math.floor((runs - 1) * share)]!.toFixed(2).padStart(8);
  console.log(
    `${name.padEnd(28)} Median ${at(0.5)}  p95 ${at(0.95)}  Max ${at(1)}  erster ${first.toFixed(2)} ms`,
  );
}

console.log(`${os.cpus()[0]?.model}, ${os.totalmem() / 2 ** 30} GB, Node ${process.version}`);
const text = JSON.stringify(document);
console.log(`10.000 Möbel, ${(text.length / 1e6).toFixed(1)} MB JSON`);

let history = startHistory(document);
const step = (command: Command) => (history = execute(history, command, at));
measure('verschieben', 500, (i) =>
  step({ type: 'updatePlacement', id: ids[i]!, changes: { position: [i, 1, 2] } }),
);
measure('platzieren', 500, (i) =>
  step({
    type: 'placeProduct',
    id: newId(),
    levelId,
    product: products[i % 200]!,
    hash,
    position: [0, 0, 0],
  }),
);
measure('löschen', 500, (i) => step({ type: 'removePlacement', id: ids[i]! }));
measure('rückgängig', 1500, () => (history = undo(history)));
measure('wiederholen', 1500, () => (history = redo(history)));
measure('JSON schreiben', 10, () => JSON.stringify(history.document));
measure('JSON lesen und prüfen', 10, () => {
  if (openDocument(JSON.parse(text)).status !== 'ok') throw new Error('ungültig');
});
