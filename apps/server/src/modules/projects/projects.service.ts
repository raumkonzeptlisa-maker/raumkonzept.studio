import { createHash } from 'node:crypto';
import type { Readable } from 'node:stream';
import {
  CONTENT_LIMIT,
  type Commit,
  type ProjectState,
  type Revisions,
  type StudioProject,
} from '@interior-studio/contracts';
import { FILE_LIMITS, openDocument, totalSize, type ProjectFile } from '@interior-studio/core';
import { Inject, Injectable } from '@nestjs/common';
import { and, desc, eq, inArray, lt, sql } from 'drizzle-orm';
import { Database, type Transaction } from '../../db/database';
import {
  appUser,
  blob,
  clientShare,
  organization,
  project,
  projectRevision,
  record,
} from '../../db/schema';
import { AppError } from '../../http/errors';
import { ContentStorage } from '../../storage';
import type { SignedIn } from '../identity/identity.service';
import { audit, OrgAccess } from '../orgs/org-access';

/** In dieser Spanne bleibt je Person nur der letzte Stand. */
const SPAN = 10 * 60_000;
/** So lange darf ein Inhalt auf seinen Stand warten, etwa während eines langen Hochladens. */
const PATIENCE = 24 * 60 * 60_000;

const projectKey = (orgId: string, id: string) => and(eq(project.orgId, orgId), eq(project.id, id));
const revisionsOf = (orgId: string, id: string) =>
  and(eq(projectRevision.orgId, orgId), eq(projectRevision.projectId, id));

@Injectable()
export class ProjectsService {
  constructor(
    @Inject(OrgAccess) private readonly access: OrgAccess,
    @Inject(Database) private readonly db: Database,
    @Inject(ContentStorage) private readonly storage: ContentStorage,
  ) {}

  list(user: SignedIn, orgId: string): Promise<StudioProject[]> {
    return this.access.within(user, orgId, 'project.read', async (tx) => {
      const rows = await tx.select().from(project).where(eq(project.orgId, orgId));
      return rows.map(({ id, revision, number, title, status, updatedAt, ...row }) => ({
        id,
        revision,
        number,
        title,
        status,
        updatedAt: updatedAt.toISOString(),
        ...(row.statusBeforeArchive &&
          row.statusBeforeArchive !== 'archived' && {
            statusBeforeArchive: row.statusBeforeArchive,
          }),
        ...(row.client && { client: row.client }),
      }));
    });
  }

  /** Ein bestimmter Stand, ohne Angabe der aktuelle. */
  state(user: SignedIn, orgId: string, id: string, revision?: number): Promise<ProjectState> {
    return this.access.within(user, orgId, 'project.read', async (tx) => {
      const [row] = await tx
        .select()
        .from(projectRevision)
        .where(
          and(
            revisionsOf(orgId, id),
            revision === undefined ? undefined : eq(projectRevision.revision, revision),
          ),
        )
        .orderBy(desc(projectRevision.revision))
        .limit(1);
      if (!row) throw new AppError('not-found');
      return { revision: row.revision, document: row.document, files: row.files };
    });
  }

  revisions(user: SignedIn, orgId: string, id: string): Promise<Revisions['revisions']> {
    return this.access.within(user, orgId, 'project.read', async (tx) => {
      const rows = await tx
        .select({
          revision: projectRevision.revision,
          createdAt: projectRevision.createdAt,
          author: appUser.name,
        })
        .from(projectRevision)
        .leftJoin(appUser, eq(appUser.id, projectRevision.createdBy))
        .where(revisionsOf(orgId, id))
        .orderBy(desc(projectRevision.revision));
      return rows.map(({ revision, createdAt, author }) => ({
        revision,
        createdAt: createdAt.toISOString(),
        ...(author !== null && { author }),
      }));
    });
  }

  /**
   * Speichert einen neuen Stand. Änderungen an einem Studio laufen nacheinander, von zwei
   * gleichzeitigen Ständen mit demselben Vorgänger gewinnt also genau einer.
   */
  async commit(user: SignedIn, orgId: string, id: string, commit: Commit): Promise<number> {
    const revision = await this.access.within(user, orgId, 'project.edit', async (tx, actor) => {
      const { base, document, files, overwrite = false } = commit;
      const [before] = await tx.select().from(project).where(projectKey(orgId, id));
      if (!before && base > 0) throw new AppError('not-found');
      if ((before?.revision ?? 0) !== base) throw new AppError('conflict');
      checkFiles(id, files);
      await checkContents(tx, orgId, document, files);

      const summary = summaryOf(id, await this.storage.read(orgId, document));
      const next = base + 1;
      const values = { ...summary, orgId, id, revision: next };
      await tx
        .insert(project)
        .values(values)
        .onConflictDoUpdate({ target: [project.orgId, project.id], set: values });
      const { orgId: source, orgClientId } = summary.client ?? {};
      await tx.insert(projectRevision).values({
        orgId,
        projectId: id,
        revision: next,
        document,
        files,
        clientId: source === orgId ? (orgClientId ?? null) : null,
        createdBy: user.id,
      });
      if (overwrite) await keep(tx, orgId, id, base);
      else await dropIntermediate(tx, orgId, id, base, user.id);
      await forgetDeletedClients(tx, orgId);
      // Wer wann gespeichert hat, steht in den Ständen selbst.
      if (!before || overwrite) {
        const action = before ? 'overwrite' : 'create';
        const entry = { entityType: 'project' as const, entityId: id, action };
        await audit(tx, { orgId, userId: actor.userId, ...entry });
      }
      return next;
    });
    await this.sweep(orgId, new Date(Date.now() - PATIENCE));
    return revision;
  }

  async remove(user: SignedIn, orgId: string, id: string, revision: number): Promise<void> {
    await this.access.within(user, orgId, 'project.delete', async (tx, actor) => {
      const [row] = await tx.select().from(project).where(projectKey(orgId, id));
      if (!row) throw new AppError('not-found');
      // Löschen geht in zwei Schritten, damit ein einzelner Fehlgriff keine Daten kostet.
      if (row.revision !== revision || row.status !== 'archived') throw new AppError('conflict');
      await tx.delete(project).where(projectKey(orgId, id));
      const entry = { entityType: 'project' as const, entityId: id, action: 'delete' };
      await audit(tx, { orgId, userId: actor.userId, ...entry });
    });
    // Gelöscht heißt gelöscht. Wer gerade hochlädt, erfährt beim Speichern, was noch einmal fehlt.
    await this.sweep(orgId, new Date(Date.now() + 1000));
  }

  missing(user: SignedIn, orgId: string, hashes: string[]): Promise<string[]> {
    return this.access.within(user, orgId, 'project.read', async (tx) => {
      const known = await sizesOf(tx, orgId, hashes);
      return [...new Set(hashes)].filter((sha256) => !known.has(sha256));
    });
  }

  /** Nimmt einen Inhalt an. Passt er nicht zu seinem Fingerabdruck, wird nichts gespeichert. */
  async put(user: SignedIn, orgId: string, sha256: string, body: unknown): Promise<void> {
    await this.access.within(user, orgId, 'project.read', async () => undefined);
    const content = await collect(body);
    if (createHash('sha256').update(content).digest('hex') !== sha256) {
      throw new AppError('invalid-input');
    }
    await this.access.within(user, orgId, 'project.edit', async (tx) => {
      await this.storage.put(orgId, sha256, content);
      const values = { orgId, sha256, size: content.length };
      await tx
        .insert(blob)
        .values(values)
        // Die Wartezeit beginnt neu, sonst könnte das Aufräumen ihn vor seinem Stand entfernen.
        .onConflictDoUpdate({
          target: [blob.orgId, blob.sha256],
          set: { createdAt: new Date() },
        });
    });
  }

  async content(
    user: SignedIn,
    orgId: string,
    sha256: string,
  ): Promise<{ size: number; stream: Readable }> {
    const size = await this.access.within(user, orgId, 'project.read', async (tx) =>
      (await sizesOf(tx, orgId, [sha256])).get(sha256),
    );
    if (size === undefined) throw new AppError('not-found');
    return { size, stream: this.storage.stream(orgId, sha256) };
  }

  /**
   * Entfernt Inhalte, die kein Stand mehr braucht. Zuerst verschwindet der Eintrag. Die Bytes
   * folgen danach und nur, wenn sie inzwischen niemand neu hochgeladen hat. Das Studio ist beide
   * Male gesperrt. Bricht es dazwischen ab, bleiben höchstens ungenutzte Bytes liegen.
   */
  private async sweep(orgId: string, before: Date): Promise<void> {
    const removed = await this.locked(orgId, (tx) =>
      tx
        .delete(blob)
        .where(
          and(
            eq(blob.orgId, orgId),
            lt(blob.createdAt, before),
            sql`NOT EXISTS (SELECT 1 FROM ${projectRevision} r
              WHERE r.org_id = ${blob.orgId} AND (r.document = ${blob.sha256}
                OR r.files @> jsonb_build_array(jsonb_build_object('sha256', ${blob.sha256}::text))))`,
            sql`NOT EXISTS (SELECT 1 FROM ${record} e
              WHERE e.org_id = ${blob.orgId} AND e.files @> to_jsonb(${blob.sha256}::text))`,
            sql`NOT EXISTS (SELECT 1 FROM ${clientShare} s
              WHERE s.org_id = ${blob.orgId} AND s.files @> to_jsonb(${blob.sha256}::text))`,
          ),
        )
        .returning({ sha256: blob.sha256 }),
    );
    if (removed.length === 0) return;
    await this.locked(orgId, async (tx) => {
      const hashes = removed.map(({ sha256 }) => sha256);
      const back = await sizesOf(tx, orgId, hashes);
      for (const sha256 of hashes) {
        if (!back.has(sha256)) await this.storage.remove(orgId, sha256);
      }
    });
  }

  private locked<T>(orgId: string, work: (tx: Transaction) => Promise<T>): Promise<T> {
    return this.db.within({ orgId }, async (tx) => {
      await tx
        .select({ id: organization.id })
        .from(organization)
        .where(eq(organization.id, orgId))
        .for('update');
      return work(tx);
    });
  }
}

/**
 * Entfernt frühere Stände, in denen noch die Kopie eines gelöschten Kunden steckt. Der aktuelle
 * bleibt: Ihn ändert nur, wer das Projekt bearbeitet.
 */
export async function forgetDeletedClients(tx: Transaction, orgId: string): Promise<void> {
  await tx.execute(sql`DELETE FROM project_revision r USING project p
    WHERE r.org_id = ${orgId} AND p.org_id = r.org_id AND p.id = r.project_id
      AND r.revision < p.revision AND r.client_id IS NOT NULL
      AND NOT EXISTS (SELECT 1 FROM client c WHERE c.org_id = r.org_id AND c.id = r.client_id)`);
}

function checkFiles(id: string, files: readonly ProjectFile[]): void {
  const names = new Set(files.map(({ name, version }) => `${version}/${name}`));
  const ids = new Set(files.map((file) => file.id));
  const valid =
    files.every(({ projectId }) => projectId === id) &&
    names.size === files.length &&
    ids.size === files.length &&
    totalSize(files) <= FILE_LIMITS.project;
  if (!valid) throw new AppError('invalid-input');
}

async function sizesOf(
  tx: Transaction,
  orgId: string,
  hashes: readonly string[],
): Promise<Map<string, number>> {
  if (hashes.length === 0) return new Map();
  const rows = await tx
    .select({ sha256: blob.sha256, size: blob.size })
    .from(blob)
    .where(and(eq(blob.orgId, orgId), inArray(blob.sha256, [...new Set(hashes)])));
  return new Map(rows.map(({ sha256, size }) => [sha256, size]));
}

/** Ein Stand ohne seine Inhalte darf nie entstehen. */
async function checkContents(
  tx: Transaction,
  orgId: string,
  document: string,
  files: readonly ProjectFile[],
): Promise<void> {
  const sizes = await sizesOf(tx, orgId, [document, ...files.map(({ sha256 }) => sha256)]);
  if (!sizes.has(document) || files.some(({ sha256 }) => !sizes.has(sha256))) {
    throw new AppError('content-missing');
  }
  if (files.some(({ sha256, size }) => sizes.get(sha256) !== size)) {
    throw new AppError('invalid-input');
  }
}

/** Liest die Angaben für die Übersicht aus dem Dokument. Ein ungültiges wird abgewiesen. */
function summaryOf(id: string, content: Uint8Array) {
  let value: unknown;
  try {
    value = JSON.parse(new TextDecoder().decode(content));
  } catch {
    throw new AppError('invalid-input');
  }
  const opened = openDocument(value);
  if (opened.status !== 'ok' || opened.document.projectId !== id) {
    throw new AppError('invalid-input');
  }
  const { projects, clients } = opened.document.entities;
  const found = projects[id];
  if (!found) throw new AppError('invalid-input');
  const { number, title, status, statusBeforeArchive, clientId, updatedAt } = found;
  const copy = clientId === undefined ? undefined : clients[clientId];
  return {
    number,
    title,
    status,
    statusBeforeArchive: statusBeforeArchive ?? null,
    updatedAt: new Date(updatedAt),
    client: copy
      ? {
          name: copy.name,
          ...(copy.company !== undefined && { company: copy.company }),
          ...(copy.orgId !== undefined && { orgId: copy.orgId }),
          ...(copy.orgClientId !== undefined && { orgClientId: copy.orgClientId }),
        }
      : null,
  };
}

const keep = (tx: Transaction, orgId: string, id: string, revision: number) =>
  tx
    .update(projectRevision)
    .set({ kept: true })
    .where(and(revisionsOf(orgId, id), eq(projectRevision.revision, revision)));

/** Laufendes Speichern soll die Liste der früheren Stände nicht fluten. */
const dropIntermediate = (
  tx: Transaction,
  orgId: string,
  id: string,
  revision: number,
  userId: string,
) =>
  tx.delete(projectRevision).where(
    and(
      revisionsOf(orgId, id),
      eq(projectRevision.revision, revision),
      eq(projectRevision.createdBy, userId),
      eq(projectRevision.kept, false),
      sql`floor(extract(epoch FROM ${projectRevision.createdAt}) * 1000 / ${SPAN}::int) =
          floor(extract(epoch FROM now()) * 1000 / ${SPAN}::int)`,
    ),
  );

/** Liest erst nach der Anmeldeprüfung und nur bis zur Grenze. */
async function collect(body: unknown): Promise<Buffer> {
  const parts: Buffer[] = [];
  let size = 0;
  if (!isStream(body)) throw new AppError('invalid-input');
  for await (const part of body) {
    size += part.length;
    if (size > CONTENT_LIMIT) throw new AppError('invalid-input');
    parts.push(part);
  }
  return Buffer.concat(parts);
}

const isStream = (body: unknown): body is AsyncIterable<Buffer> =>
  typeof body === 'object' && body !== null && Symbol.asyncIterator in body;
