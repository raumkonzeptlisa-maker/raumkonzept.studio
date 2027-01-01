import { createDocument, execute, startHistory, type Command, type History } from '../src/index';

export const AT = '2027-01-01T09:00:00.000Z';
export const LATER = '2027-01-01T10:00:00.000Z';
export const HASH = `sha256:${'a'.repeat(64)}`;

/** Feste, gültige UUID v7 für lesbare Tests. */
export const uid = (n: number) => `01941f29-7c00-7000-8000-${n.toString(16).padStart(12, '0')}`;

export const PROJECT = uid(1);
export const LEVEL = uid(2);
export const SOFA = uid(3);
export const PRODUCT = uid(100);

export const start = (): History =>
  startHistory(createDocument({ id: PROJECT, number: '2027-001', title: 'Test', at: AT }));

export const run = (history: History, ...commands: Command[]): History =>
  commands.reduce((state, command) => execute(state, command, LATER), history);

export const addLevel: Command = {
  type: 'addLevel',
  id: LEVEL,
  name: 'Erdgeschoss',
  elevation: 0,
  height: 2500,
};
export const placeSofa: Command = {
  type: 'placeProduct',
  id: SOFA,
  levelId: LEVEL,
  product: { id: PRODUCT, rev: 1 },
  hash: HASH,
  position: [1000, 500, 0],
};
