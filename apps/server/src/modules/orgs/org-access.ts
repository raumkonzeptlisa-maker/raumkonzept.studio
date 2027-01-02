import { can, needsSecondFactor, type Permission, type Role } from '@interior-studio/contracts';
import { newId, type RecordKind } from '@interior-studio/core';
import { Inject, Injectable } from '@nestjs/common';
import { and, eq } from 'drizzle-orm';
import { Database, type Transaction } from '../../db/database';
import { auditLog, membership, organization } from '../../db/schema';
import { AppError } from '../../http/errors';
import type { SignedIn } from '../identity/identity.service';

export interface Actor {
  userId: string;
  orgId: string;
  role: Role;
  canSeePurchasing: boolean;
}

const READ_ONLY: ReadonlySet<Permission> = new Set<Permission>([
  'org.read',
  'client.read',
  'planning.read',
  'project.read',
  'catalog.read',
]);

/** Einziger Weg der Fachmodule in ein Studio. */
@Injectable()
export class OrgAccess {
  constructor(@Inject(Database) private readonly db: Database) {}

  /**
   * Prüft Mitgliedschaft, zweiten Faktor und Recht bei jeder Anfrage neu und in derselben
   * Transaktion wie die Arbeit. So wirkt ein Entzug sofort.
   */
  within<T>(
    user: SignedIn,
    orgId: string,
    permission: Permission,
    work: (tx: Transaction, actor: Actor) => Promise<T>,
  ): Promise<T> {
    return this.db.within({ userId: user.id, orgId }, async (tx) => {
      if (!READ_ONLY.has(permission)) {
        // Änderungen an einem Studio laufen nacheinander, damit nie der letzte Inhaber verschwindet.
        await tx
          .select({ id: organization.id })
          .from(organization)
          .where(eq(organization.id, orgId))
          .for('update');
      }
      const [member] = await tx
        .select({ role: membership.role, canSeePurchasing: membership.canSeePurchasing })
        .from(membership)
        .where(and(eq(membership.orgId, orgId), eq(membership.userId, user.id)));
      // Dieselbe Antwort wie bei einem Studio, das es nicht gibt.
      if (!member) throw new AppError('not-found');
      if (needsSecondFactor(member.role) && !user.secondFactor) {
        throw new AppError('second-factor-required');
      }
      if (!can(member.role, permission)) throw new AppError('forbidden');
      return work(tx, { userId: user.id, orgId, ...member });
    });
  }
}

interface AuditEntry {
  orgId: string;
  userId?: string;
  entityType:
    | 'organization'
    | 'membership'
    | 'invitation'
    | 'client'
    | 'task'
    | 'appointment'
    | 'project'
    | 'share'
    | 'assistant'
    | RecordKind;
  entityId: string;
  action: string;
  changes?: Record<string, unknown>;
}

export async function audit(tx: Transaction, entry: AuditEntry): Promise<void> {
  await tx.insert(auditLog).values({ id: newId(), ...entry });
}
