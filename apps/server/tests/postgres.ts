import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import type { TestProject } from 'vitest/node';
import { startLocalDatabase, type LocalDatabase } from '../scripts/local-database';

declare module 'vitest' {
  interface ProvidedContext {
    urls: LocalDatabase['urls'];
    adminUrl: string;
  }
}

/** Ein echtes PostgreSQL für den ganzen Testlauf. Jeder Test legt eigene Studios an. */
export default async function setup(project: TestProject) {
  const folder = mkdtempSync(path.join(tmpdir(), 'istudio-db-'));
  const database = await startLocalDatabase({ folder });
  project.provide('urls', database.urls);
  project.provide('adminUrl', database.adminUrl);
  return async () => {
    await database.stop();
    rmSync(folder, { recursive: true, force: true });
  };
}
