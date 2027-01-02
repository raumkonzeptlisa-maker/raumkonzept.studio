import { and, eq } from 'drizzle-orm';
import type { Transaction } from '../../db/database';
import { client, membership, project } from '../../db/schema';
import { AppError } from '../../http/errors';
import { audit, type Actor } from '../orgs/org-access';

interface Row {
  version: number;
}

/** Gibt es den Eintrag nicht, oder hat ihn jemand inzwischen geändert, wird nichts geschrieben. */
export function expectVersion<T extends Row>(row: T | undefined, version: number): T {
  if (!row) throw new AppError('not-found');
  if (row.version !== version) throw new AppError('conflict');
  return row;
}

/** Ein Verweis muss ins eigene Studio zeigen. Sonst käme vom Server nur ein Datenbankfehler. */
export async function expectLinks(
  tx: Transaction,
  orgId: string,
  links: { clientId: string | null; projectId: string | null; assigneeId?: string | null },
): Promise<void> {
  const { clientId, projectId, assigneeId = null } = links;
  if (projectId !== null) {
    const [found] = await tx
      .select({ id: project.id })
      .from(project)
      .where(and(eq(project.orgId, orgId), eq(project.id, projectId)));
    if (!found) throw new AppError('not-found');
  }
  if (clientId !== null) {
    const [found] = await tx
      .select({ id: client.id })
      .from(client)
      .where(and(eq(client.orgId, orgId), eq(client.id, clientId)));
    if (!found) throw new AppError('not-found');
  }
  if (assigneeId !== null) {
    const [found] = await tx
      .select({ id: membership.userId })
      .from(membership)
      .where(and(eq(membership.orgId, orgId), eq(membership.userId, assigneeId)));
    if (!found) throw new AppError('not-found');
  }
}

/** Nur die Namen der Felder, nie deren Inhalt: Gelöschtes bliebe sonst im Protokoll. */
export function record(
  tx: Transaction,
  { orgId, userId }: Actor,
  entityType: 'task' | 'appointment',
  entityId: string,
  action: 'create' | 'update' | 'delete',
  fields?: string[],
): Promise<void> {
  const changes = fields && { changes: { fields } };
  return audit(tx, { orgId, userId, entityType, entityId, action, ...changes });
}

/** Welche Spalten sich unterscheiden. Zeitpunkte sind Objekte und zählen nach ihrem Wert. */
export function changedColumns<T extends object>(before: T, after: Partial<T>): string[] {
  const plain = (value: unknown) => (value instanceof Date ? value.getTime() : value);
  return (Object.keys(after) as (keyof T & string)[]).filter(
    (key) => plain(before[key]) !== plain(after[key]),
  );
}
