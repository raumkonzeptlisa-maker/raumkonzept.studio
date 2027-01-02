import type { ClientFields, Clients, UpdateClient } from '@interior-studio/contracts';
import { Inject, Injectable } from '@nestjs/common';
import { and, asc, eq } from 'drizzle-orm';
import type { Transaction } from '../../db/database';
import { client } from '../../db/schema';
import { AppError } from '../../http/errors';
import type { SignedIn } from '../identity/identity.service';
import { audit, OrgAccess } from '../orgs/org-access';
import { forgetDeletedClients } from '../projects/projects.service';

type Row = typeof client.$inferSelect;

@Injectable()
export class ClientsService {
  constructor(@Inject(OrgAccess) private readonly access: OrgAccess) {}

  list(user: SignedIn, orgId: string): Promise<Clients['clients']> {
    return this.access.within(user, orgId, 'client.read', async (tx) => {
      const rows = await tx
        .select()
        .from(client)
        .where(eq(client.orgId, orgId))
        .orderBy(asc(client.name), asc(client.id));
      return rows.map((row) => ({
        id: row.id,
        version: row.version,
        archived: row.archived,
        createdAt: row.createdAt.toISOString(),
        updatedAt: row.updatedAt.toISOString(),
        fields: fieldsOf(row),
      }));
    });
  }

  create(
    user: SignedIn,
    orgId: string,
    { id, fields }: { id: string; fields: ClientFields },
  ): Promise<void> {
    return this.access.within(user, orgId, 'client.edit', async (tx, actor) => {
      const added = await tx
        .insert(client)
        .values({ orgId, id, ...columnsOf(fields) })
        .onConflictDoNothing()
        .returning({ id: client.id });
      if (added.length === 0) throw new AppError('conflict');
      await record(tx, actor, id, 'create');
    });
  }

  update(user: SignedIn, orgId: string, id: string, change: UpdateClient): Promise<void> {
    return this.access.within(user, orgId, 'client.edit', async (tx, actor) => {
      const before = await find(tx, orgId, id, change.version);
      const after = 'fields' in change ? columnsOf(change.fields) : { archived: change.archived };
      const changed = (Object.keys(after) as (keyof typeof after)[]).filter(
        (field) => before[field] !== after[field],
      );
      if (changed.length === 0) return;
      await tx
        .update(client)
        .set({ ...after, version: before.version + 1, updatedAt: new Date() })
        .where(and(eq(client.orgId, orgId), eq(client.id, id)));
      if ('fields' in change) await record(tx, actor, id, 'update', changed);
      else await record(tx, actor, id, change.archived ? 'archive' : 'restore');
    });
  }

  remove(user: SignedIn, orgId: string, id: string, version: number): Promise<void> {
    return this.access.within(user, orgId, 'client.delete', async (tx, actor) => {
      const before = await find(tx, orgId, id, version);
      // Löschen geht in zwei Schritten, damit ein einzelner Fehlgriff keine Daten kostet.
      if (!before.archived) throw new AppError('conflict');
      await tx.delete(client).where(and(eq(client.orgId, orgId), eq(client.id, id)));
      await forgetDeletedClients(tx, orgId);
      await record(tx, actor, id, 'delete');
    });
  }
}

async function find(tx: Transaction, orgId: string, id: string, version: number): Promise<Row> {
  const [row] = await tx
    .select()
    .from(client)
    .where(and(eq(client.orgId, orgId), eq(client.id, id)));
  if (!row) throw new AppError('not-found');
  if (row.version !== version) throw new AppError('conflict');
  return row;
}

/** Nur die Namen der Felder, nie deren Inhalt: Gelöschte Daten blieben sonst im Protokoll. */
function record(
  tx: Transaction,
  actor: { orgId: string; userId: string },
  entityId: string,
  action: string,
  fields?: string[],
): Promise<void> {
  const { orgId, userId } = actor;
  return audit(tx, {
    orgId,
    userId,
    entityType: 'client',
    entityId,
    action,
    ...(fields && { changes: { fields } }),
  });
}

const columnsOf = ({ address, ...fields }: ClientFields) => ({ ...fields, ...address });

const fieldsOf = (row: Row): ClientFields => ({
  kind: row.kind,
  name: row.name,
  company: row.company,
  address: { street: row.street, zip: row.zip, city: row.city, country: row.country },
  email: row.email,
  phone: row.phone,
  notes: row.notes,
});
