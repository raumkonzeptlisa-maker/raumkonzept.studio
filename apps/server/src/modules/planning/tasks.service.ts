import { canDeleteTask, canEditTask } from '@interior-studio/contracts';
import type { Task, TaskFields } from '@interior-studio/core';
import { Inject, Injectable } from '@nestjs/common';
import { and, asc, eq } from 'drizzle-orm';
import type { Transaction } from '../../db/database';
import { task } from '../../db/schema';
import { AppError } from '../../http/errors';
import type { SignedIn } from '../identity/identity.service';
import { OrgAccess } from '../orgs/org-access';
import { changedColumns, expectLinks, expectVersion, record } from './entries';

type Row = typeof task.$inferSelect;
const key = (orgId: string, id: string) => and(eq(task.orgId, orgId), eq(task.id, id));

@Injectable()
export class TasksService {
  constructor(@Inject(OrgAccess) private readonly access: OrgAccess) {}

  list(user: SignedIn, orgId: string): Promise<Task[]> {
    return this.access.within(user, orgId, 'planning.read', async (tx) => {
      const rows = await tx
        .select()
        .from(task)
        .where(eq(task.orgId, orgId))
        .orderBy(asc(task.createdAt), asc(task.id));
      return rows.map(entryOf);
    });
  }

  create(user: SignedIn, orgId: string, id: string, fields: TaskFields): Promise<void> {
    return this.access.within(user, orgId, 'task.create', async (tx, actor) => {
      const columns = columnsOf(fields);
      await expectLinks(tx, orgId, columns);
      const added = await tx
        .insert(task)
        .values({ orgId, id, createdBy: user.id, ...columns })
        .onConflictDoNothing()
        .returning({ id: task.id });
      if (added.length === 0) throw new AppError('conflict');
      await record(tx, actor, 'task', id, 'create');
    });
  }

  update(
    user: SignedIn,
    orgId: string,
    id: string,
    version: number,
    fields: TaskFields,
  ): Promise<void> {
    return this.access.within(user, orgId, 'task.create', async (tx, actor) => {
      const before = await find(tx, orgId, id);
      if (before && !canEditTask(actor.role, user.id, before)) throw new AppError('forbidden');
      const current = expectVersion(before, version);
      const after = columnsOf(fields);
      const changed = changedColumns(current, after);
      if (changed.length === 0) return;
      await expectLinks(tx, orgId, after);
      await tx
        .update(task)
        .set({ ...after, version: version + 1, updatedAt: new Date() })
        .where(key(orgId, id));
      await record(tx, actor, 'task', id, 'update', changed);
    });
  }

  remove(user: SignedIn, orgId: string, id: string, version: number): Promise<void> {
    return this.access.within(user, orgId, 'task.create', async (tx, actor) => {
      const before = await find(tx, orgId, id);
      if (before && !canDeleteTask(actor.role, user.id, before)) throw new AppError('forbidden');
      expectVersion(before, version);
      await tx.delete(task).where(key(orgId, id));
      await record(tx, actor, 'task', id, 'delete');
    });
  }
}

const find = async (tx: Transaction, orgId: string, id: string): Promise<Row | undefined> =>
  (await tx.select().from(task).where(key(orgId, id)))[0];

const columnsOf = ({
  title,
  status,
  dueOn,
  notes,
  clientId,
  projectId,
  assigneeId,
}: TaskFields) => ({
  title,
  status,
  notes,
  dueOn: dueOn || null,
  clientId: clientId || null,
  projectId: projectId || null,
  assigneeId: assigneeId || null,
});

const entryOf = (row: Row): Task => ({
  id: row.id,
  version: row.version,
  createdAt: row.createdAt.toISOString(),
  updatedAt: row.updatedAt.toISOString(),
  ...(row.createdBy !== null && { createdBy: row.createdBy }),
  fields: {
    title: row.title,
    status: row.status,
    dueOn: row.dueOn ?? '',
    notes: row.notes,
    projectId: row.projectId ?? '',
    clientId: row.clientId ?? '',
    assigneeId: row.assigneeId ?? '',
  },
});
