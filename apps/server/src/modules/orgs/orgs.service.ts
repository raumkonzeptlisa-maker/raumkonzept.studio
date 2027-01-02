import type { Me, Members, UpdateMember } from '@interior-studio/contracts';
import { can, canManageRole } from '@interior-studio/contracts';
import { Inject, Injectable } from '@nestjs/common';
import { and, asc, eq, gt } from 'drizzle-orm';
import { Database, type Transaction } from '../../db/database';
import { appUser, invitation, membership, organization } from '../../db/schema';
import { AppError } from '../../http/errors';
import { ContentStorage } from '../../storage';
import type { SignedIn } from '../identity/identity.service';
import { audit, OrgAccess } from './org-access';

@Injectable()
export class OrgsService {
  constructor(
    @Inject(Database) private readonly db: Database,
    @Inject(OrgAccess) private readonly access: OrgAccess,
    @Inject(ContentStorage) private readonly storage: ContentStorage,
  ) {}

  async me(user: SignedIn): Promise<Me> {
    const memberships = await this.db.within({ userId: user.id }, (tx) =>
      tx
        .select({
          orgId: organization.id,
          orgName: organization.name,
          role: membership.role,
          canSeePurchasing: membership.canSeePurchasing,
        })
        .from(membership)
        .innerJoin(organization, eq(organization.id, membership.orgId))
        .where(eq(membership.userId, user.id))
        .orderBy(asc(organization.name)),
    );
    return { user, memberships };
  }

  rename(user: SignedIn, orgId: string, name: string): Promise<void> {
    return this.access.within(user, orgId, 'org.update', async (tx, actor) => {
      const [before] = await tx
        .select({ name: organization.name })
        .from(organization)
        .where(eq(organization.id, orgId));
      await tx.update(organization).set({ name }).where(eq(organization.id, orgId));
      await audit(tx, {
        orgId,
        userId: actor.userId,
        entityType: 'organization',
        entityId: orgId,
        action: 'rename',
        changes: { name: [before?.name, name] },
      });
    });
  }

  /** Löscht das Studio mit Mitgliedschaften, Einladungen und Protokoll. Konten bleiben bestehen. */
  async remove(user: SignedIn, orgId: string, confirmName: string): Promise<void> {
    await this.access.within(user, orgId, 'org.delete', async (tx) => {
      const removed = await tx
        .delete(organization)
        .where(and(eq(organization.id, orgId), eq(organization.name, confirmName)))
        .returning({ id: organization.id });
      if (removed.length === 0) throw new AppError('name-mismatch');
    });
    await this.storage.removeOrg(orgId);
  }

  members(user: SignedIn, orgId: string): Promise<Members> {
    return this.access.within(user, orgId, 'org.read', async (tx, actor) => {
      const members = await tx
        .select({
          userId: membership.userId,
          name: appUser.name,
          email: appUser.email,
          role: membership.role,
          canSeePurchasing: membership.canSeePurchasing,
        })
        .from(membership)
        .innerJoin(appUser, eq(appUser.id, membership.userId))
        .where(eq(membership.orgId, orgId))
        .orderBy(asc(appUser.name), asc(appUser.id));
      if (!can(actor.role, 'member.manage')) return { members, invitations: [] };
      const open = await tx
        .select({
          id: invitation.id,
          email: invitation.email,
          role: invitation.role,
          expiresAt: invitation.expiresAt,
        })
        .from(invitation)
        .where(and(eq(invitation.orgId, orgId), gt(invitation.expiresAt, new Date())))
        .orderBy(asc(invitation.email));
      return {
        members,
        invitations: open.map((entry) => ({ ...entry, expiresAt: entry.expiresAt.toISOString() })),
      };
    });
  }

  updateMember(
    user: SignedIn,
    orgId: string,
    userId: string,
    { role, canSeePurchasing }: UpdateMember,
  ): Promise<void> {
    return this.access.within(user, orgId, 'member.manage', async (tx, actor) => {
      const before = await findMember(tx, orgId, userId);
      if (!canManageRole(actor.role, before.role)) throw new AppError('forbidden');
      if (canSeePurchasing !== undefined && !can(actor.role, 'purchasing.grant')) {
        throw new AppError('forbidden');
      }
      if (role && !canManageRole(actor.role, role)) throw new AppError('forbidden');
      if (role && role !== 'owner') await keepOneOwner(tx, orgId, before);
      const after = {
        role: role ?? before.role,
        canSeePurchasing: canSeePurchasing ?? (role === 'owner' || before.canSeePurchasing),
      };
      await tx
        .update(membership)
        .set(after)
        .where(and(eq(membership.orgId, orgId), eq(membership.userId, userId)));
      await audit(tx, {
        orgId,
        userId: actor.userId,
        entityType: 'membership',
        entityId: userId,
        action: 'update',
        changes: {
          role: [before.role, after.role],
          canSeePurchasing: [before.canSeePurchasing, after.canSeePurchasing],
        },
      });
    });
  }

  removeMember(user: SignedIn, orgId: string, userId: string): Promise<void> {
    return this.access.within(user, orgId, 'member.manage', async (tx, actor) => {
      const before = await findMember(tx, orgId, userId);
      if (!canManageRole(actor.role, before.role)) throw new AppError('forbidden');
      await keepOneOwner(tx, orgId, before);
      await tx
        .delete(membership)
        .where(and(eq(membership.orgId, orgId), eq(membership.userId, userId)));
      await audit(tx, {
        orgId,
        userId: actor.userId,
        entityType: 'membership',
        entityId: userId,
        action: 'remove',
        changes: { role: [before.role, null] },
      });
    });
  }
}

async function findMember(tx: Transaction, orgId: string, userId: string) {
  const [member] = await tx
    .select()
    .from(membership)
    .where(and(eq(membership.orgId, orgId), eq(membership.userId, userId)));
  if (!member) throw new AppError('not-found');
  return member;
}

/** Verhindert, dass der letzte Inhaber die Rolle verliert oder geht. */
async function keepOneOwner(tx: Transaction, orgId: string, member: { role: string }) {
  if (member.role !== 'owner') return;
  const owners = await tx.$count(
    membership,
    and(eq(membership.orgId, orgId), eq(membership.role, 'owner')),
  );
  if (owners <= 1) throw new AppError('last-owner');
}
