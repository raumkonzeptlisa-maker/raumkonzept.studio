import { RECORD_ACCESS, type findRecordsSchema, type Permission } from '@interior-studio/contracts';
import {
  keysOf,
  mayRemove,
  mayReplace,
  PROJECT_SINGLE,
  sameFields,
  searchWords,
  type RecordFields,
  type RecordKind,
  type StoredRecord,
} from '@interior-studio/core';
import { Inject, Injectable } from '@nestjs/common';
import { and, asc, count, eq, inArray, like, sql, type SQL } from 'drizzle-orm';
import type { z } from 'zod';
import type { Transaction } from '../../db/database';
import { blob, project, record } from '../../db/schema';
import { AppError } from '../../http/errors';
import type { SignedIn } from '../identity/identity.service';
import { audit, OrgAccess, type Actor } from '../orgs/org-access';

type Row = typeof record.$inferSelect;
interface Incoming {
  id: string;
  version: number;
  fields: RecordFields[RecordKind];
}

/** Ein Dienst für alle Verzeichnisse. Was sie unterscheidet, steht im Kern und in den Rechten. */
@Injectable()
export class RecordsService {
  constructor(@Inject(OrgAccess) private readonly access: OrgAccess) {}

  find(
    user: SignedIn,
    orgId: string,
    kind: RecordKind,
    query: z.infer<typeof findRecordsSchema>,
  ): Promise<{ records: StoredRecord[]; total: number }> {
    return this.within(user, orgId, kind, 'read', async (tx) => {
      const where = and(
        of(orgId, kind),
        ...searchWords(query.text ?? '').map((word) =>
          like(record.search, `%${word.replace(/[\\%_]/g, '\\$&')}%`),
        ),
        when(query.category, (name) => eq(record.category, name)),
        when(query.project, (id) => eq(record.projectId, id)),
        when(query.ids, (ids) => (ids.length > 0 ? inArray(record.id, ids) : sql`false`)),
        when(query.articles, (keys) =>
          keys.length > 0 ? inArray(record.article, keys) : sql`false`,
        ),
        when(query.archived, (archived) => eq(record.archived, archived)),
      );
      const rows = await tx
        .select()
        .from(record)
        .where(where)
        .orderBy(asc(record.name), asc(record.id))
        .limit(query.limit)
        .offset(query.offset);
      const [all] = await tx.select({ total: count() }).from(record).where(where);
      return { records: rows.map(recordOf), total: all?.total ?? 0 };
    });
  }

  categories(
    user: SignedIn,
    orgId: string,
    kind: RecordKind,
  ): Promise<{ name: string; count: number }[]> {
    return this.within(user, orgId, kind, 'read', (tx) =>
      tx
        .select({ name: record.category, count: count() })
        .from(record)
        .where(and(of(orgId, kind), eq(record.archived, false)))
        .groupBy(record.category)
        .orderBy(asc(record.category)),
    );
  }

  /** Alle oder keiner: Passt eine Fassung nicht mehr, wird nichts geschrieben. */
  save(user: SignedIn, orgId: string, kind: RecordKind, incoming: Incoming[]): Promise<void> {
    return this.within(user, orgId, kind, 'edit', async (tx, actor) => {
      const ids = incoming.map(({ id }) => id);
      if (new Set(ids).size !== ids.length) throw new AppError('invalid-input');
      const rows = await tx
        .select()
        .from(record)
        .where(and(of(orgId, kind), inArray(record.id, ids)));
      const known = new Map(rows.map((row) => [row.id, row]));
      const added: (typeof record.$inferInsert)[] = [];
      const changed: (typeof record.$inferInsert)[] = [];
      for (const { id, version, fields } of incoming) {
        const before = known.get(id);
        if ((before?.version ?? 0) !== version) throw new AppError('conflict');
        if (PROJECT_SINGLE.has(kind) && (fields as { projectId: string }).projectId !== id)
          throw new AppError('invalid-input');
        const { unique, article, project: projectId, ...keys } = keysOf(kind, fields);
        const columns = {
          ...keys,
          fields,
          article: article ?? null,
          uniqueKey: unique ?? null,
          projectId: projectId ?? null,
        };
        if (!before) added.push({ orgId, kind, id, ...columns });
        else if (!sameFields(before.fields, fields)) {
          if (!mayReplace(kind, before.fields, fields)) throw new AppError('conflict');
          changed.push({ orgId, kind, id, ...columns, version: version + 1 });
        }
      }
      await expectTargets(tx, orgId, [...added, ...changed]);
      // Eine schon vergebene Nummer ist ein erwarteter Fall und kein Fehler des Servers.
      const keys = [...added, ...changed].flatMap(({ uniqueKey }) => uniqueKey ?? []);
      if (keys.length > 0) {
        const taken = await tx
          .select({ id: record.id, key: record.uniqueKey })
          .from(record)
          .where(and(of(orgId, kind), inArray(record.uniqueKey, keys)));
        const owner = new Map(
          [...added, ...changed].map(({ uniqueKey, id }) => [uniqueKey, id] as const),
        );
        if (owner.size !== keys.length || taken.some(({ id, key }) => owner.get(key) !== id))
          throw new AppError('conflict');
      }
      if (added.length > 0) {
        const done = await tx
          .insert(record)
          .values(added)
          .onConflictDoNothing()
          .returning({ id: record.id });
        if (done.length !== added.length) throw new AppError('conflict');
      }
      for (const { id, ...columns } of changed) {
        await tx
          .update(record)
          .set({ ...columns, updatedAt: new Date() })
          .where(and(of(orgId, kind), eq(record.id, id)));
      }
      // Ein Import ist ein Vorgang, kein Protokolleintrag je Zeile.
      if (incoming.length === 1) {
        if (added[0]) await note(tx, actor, kind, added[0].id, 'create');
        if (changed[0]) await note(tx, actor, kind, changed[0].id, 'update');
      } else if (added.length + changed.length > 0) {
        await note(tx, actor, kind, orgId, 'import', {
          created: added.length,
          updated: changed.length,
        });
      }
    });
  }

  archive(
    user: SignedIn,
    orgId: string,
    kind: RecordKind,
    id: string,
    version: number,
    archived: boolean,
  ): Promise<void> {
    return this.within(user, orgId, kind, 'edit', async (tx, actor) => {
      const before = await one(tx, orgId, kind, id, version);
      if (before.archived === archived) return;
      await tx
        .update(record)
        .set({ archived, version: version + 1, updatedAt: new Date() })
        .where(and(of(orgId, kind), eq(record.id, id)));
      await note(tx, actor, kind, id, archived ? 'archive' : 'restore');
    });
  }

  remove(
    user: SignedIn,
    orgId: string,
    kind: RecordKind,
    id: string,
    version: number,
  ): Promise<void> {
    return this.within(user, orgId, kind, 'remove', async (tx, actor) => {
      const before = await one(tx, orgId, kind, id, version);
      // Artikel gehen in zwei Schritten, damit ein einzelner Fehlgriff keine Daten kostet.
      if (kind === 'product' && !before.archived) throw new AppError('conflict');
      if (!mayRemove(kind, before.fields)) throw new AppError('conflict');
      await tx.delete(record).where(and(of(orgId, kind), eq(record.id, id)));
      if (kind === 'product')
        await tx.delete(record).where(and(of(orgId, 'purchase'), eq(record.id, id)));
      await note(tx, actor, kind, id, 'delete');
    });
  }

  private within<T>(
    user: SignedIn,
    orgId: string,
    kind: RecordKind,
    action: 'read' | 'edit' | 'remove',
    work: (tx: Transaction, actor: Actor) => Promise<T>,
  ): Promise<T> {
    const access = RECORD_ACCESS[kind];
    const permission: Permission = access[action];
    return this.access.within(user, orgId, permission, (tx, actor) => {
      if (access.purchasing && !actor.canSeePurchasing) throw new AppError('forbidden');
      return work(tx, actor);
    });
  }
}

const of = (orgId: string, kind: RecordKind) => and(eq(record.orgId, orgId), eq(record.kind, kind));
const when = <T>(value: T | undefined, filter: (value: T) => SQL): SQL | undefined =>
  value === undefined ? undefined : filter(value);

async function one(
  tx: Transaction,
  orgId: string,
  kind: RecordKind,
  id: string,
  version: number,
): Promise<Row> {
  const [row] = await tx
    .select()
    .from(record)
    .where(and(of(orgId, kind), eq(record.id, id)));
  if (!row) throw new AppError('not-found');
  if (row.version !== version) throw new AppError('conflict');
  return row;
}

/** Projekt und Dateien müssen im selben Studio liegen. */
async function expectTargets(
  tx: Transaction,
  orgId: string,
  rows: { projectId?: string | null; files?: string[] }[],
): Promise<void> {
  const projects = [...new Set(rows.flatMap(({ projectId }) => projectId ?? []))];
  if (projects.length > 0) {
    const found = await tx
      .select({ id: project.id })
      .from(project)
      .where(and(eq(project.orgId, orgId), inArray(project.id, projects)));
    if (found.length !== projects.length) throw new AppError('not-found');
  }
  const files = [...new Set(rows.flatMap((row) => row.files ?? []))];
  if (files.length > 0) {
    const found = await tx
      .select({ sha256: blob.sha256 })
      .from(blob)
      .where(and(eq(blob.orgId, orgId), inArray(blob.sha256, files)));
    if (found.length !== files.length) throw new AppError('content-missing');
  }
}

/** Nie die Angaben selbst: Preise hätten im Protokoll nichts zu suchen. */
const note = (
  tx: Transaction,
  { orgId, userId }: Actor,
  kind: RecordKind,
  entityId: string,
  action: string,
  changes?: Record<string, unknown>,
) => audit(tx, { orgId, userId, entityType: kind, entityId, action, ...(changes && { changes }) });

const recordOf = (row: Row): StoredRecord => ({
  kind: row.kind,
  id: row.id,
  version: row.version,
  archived: row.archived,
  createdAt: row.createdAt.toISOString(),
  updatedAt: row.updatedAt.toISOString(),
  fields: row.fields,
});
