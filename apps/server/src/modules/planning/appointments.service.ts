import type { Appointment, AppointmentFields } from '@interior-studio/core';
import { Inject, Injectable } from '@nestjs/common';
import { and, asc, eq } from 'drizzle-orm';
import type { Transaction } from '../../db/database';
import { appointment } from '../../db/schema';
import { AppError } from '../../http/errors';
import type { SignedIn } from '../identity/identity.service';
import { OrgAccess } from '../orgs/org-access';
import { changedColumns, expectLinks, expectVersion, record } from './entries';

type Row = typeof appointment.$inferSelect;
const key = (orgId: string, id: string) =>
  and(eq(appointment.orgId, orgId), eq(appointment.id, id));

@Injectable()
export class AppointmentsService {
  constructor(@Inject(OrgAccess) private readonly access: OrgAccess) {}

  list(user: SignedIn, orgId: string): Promise<Appointment[]> {
    return this.access.within(user, orgId, 'planning.read', async (tx) => {
      const rows = await tx
        .select()
        .from(appointment)
        .where(eq(appointment.orgId, orgId))
        .orderBy(asc(appointment.createdAt), asc(appointment.id));
      return rows.map(entryOf);
    });
  }

  create(user: SignedIn, orgId: string, id: string, fields: AppointmentFields): Promise<void> {
    return this.access.within(user, orgId, 'appointment.edit', async (tx, actor) => {
      const columns = columnsOf(fields);
      await expectLinks(tx, orgId, columns);
      const added = await tx
        .insert(appointment)
        .values({ orgId, id, createdBy: user.id, ...columns })
        .onConflictDoNothing()
        .returning({ id: appointment.id });
      if (added.length === 0) throw new AppError('conflict');
      await record(tx, actor, 'appointment', id, 'create');
    });
  }

  update(
    user: SignedIn,
    orgId: string,
    id: string,
    version: number,
    fields: AppointmentFields,
  ): Promise<void> {
    return this.access.within(user, orgId, 'appointment.edit', async (tx, actor) => {
      const before = expectVersion(await find(tx, orgId, id), version);
      const after = columnsOf(fields);
      const changed = changedColumns(before, after);
      if (changed.length === 0) return;
      await expectLinks(tx, orgId, after);
      await tx
        .update(appointment)
        .set({ ...after, version: version + 1, updatedAt: new Date() })
        .where(key(orgId, id));
      await record(tx, actor, 'appointment', id, 'update', changed);
    });
  }

  remove(user: SignedIn, orgId: string, id: string, version: number): Promise<void> {
    return this.access.within(user, orgId, 'appointment.edit', async (tx, actor) => {
      expectVersion(await find(tx, orgId, id), version);
      await tx.delete(appointment).where(key(orgId, id));
      await record(tx, actor, 'appointment', id, 'delete');
    });
  }
}

const find = async (tx: Transaction, orgId: string, id: string): Promise<Row | undefined> =>
  (await tx.select().from(appointment).where(key(orgId, id)))[0];

const columnsOf = (fields: AppointmentFields) => {
  const { title, notes, location, clientId, projectId, allDay, start, end } = fields;
  return {
    title,
    notes,
    location,
    clientId: clientId || null,
    projectId: projectId || null,
    allDay,
    startOn: allDay ? start : null,
    endOn: allDay ? end : null,
    startAt: allDay ? null : new Date(start),
    endAt: allDay ? null : new Date(end),
  };
};

const entryOf = (row: Row): Appointment => ({
  id: row.id,
  version: row.version,
  createdAt: row.createdAt.toISOString(),
  updatedAt: row.updatedAt.toISOString(),
  ...(row.createdBy !== null && { createdBy: row.createdBy }),
  fields: {
    title: row.title,
    allDay: row.allDay,
    start: row.startOn ?? row.startAt?.toISOString() ?? '',
    end: row.endOn ?? row.endAt?.toISOString() ?? '',
    location: row.location,
    notes: row.notes,
    projectId: row.projectId ?? '',
    clientId: row.clientId ?? '',
  },
});
