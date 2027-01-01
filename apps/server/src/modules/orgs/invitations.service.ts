import { createHash, randomBytes } from 'node:crypto';
import {
  canManageRole,
  type AcceptInvitation,
  type Invite,
  type InvitationPreview,
} from '@interior-studio/contracts';
import { newId } from '@interior-studio/core';
import { Inject, Injectable } from '@nestjs/common';
import { and, eq, gt } from 'drizzle-orm';
import type { Config } from '../../config';
import { Database, type Transaction } from '../../db/database';
import { appUser, invitation, membership, organization } from '../../db/schema';
import { AppError } from '../../http/errors';
import { Mailer } from '../../mailer';
import { CONFIG } from '../../tokens';
import { IdentityService, type SignedIn } from '../identity/identity.service';
import { audit, OrgAccess } from './org-access';

const VALID_DAYS = 7;
const hashOf = (token: string) => createHash('sha256').update(token).digest('hex');

function newInvitation({ email, role }: Invite) {
  const token = randomBytes(32).toString('base64url');
  return {
    token,
    values: {
      id: newId(),
      email,
      role,
      tokenHash: hashOf(token),
      expiresAt: new Date(Date.now() + VALID_DAYS * 24 * 60 * 60 * 1000),
    },
  };
}

@Injectable()
export class InvitationsService {
  constructor(
    @Inject(Database) private readonly db: Database,
    @Inject(OrgAccess) private readonly access: OrgAccess,
    @Inject(IdentityService) private readonly identity: IdentityService,
    @Inject(Mailer) private readonly mailer: Mailer,
    @Inject(CONFIG) private readonly config: Config,
  ) {}

  private link(token: string): string {
    return `${this.config.PUBLIC_URL}/#/einladung/${token}`;
  }

  /** Eine neue Einladung an dieselbe Adresse ersetzt die alte, deren Link damit ungültig wird. */
  invite(user: SignedIn, orgId: string, input: Invite): Promise<void> {
    return this.access.within(user, orgId, 'member.manage', async (tx, actor) => {
      if (!canManageRole(actor.role, input.role)) throw new AppError('forbidden');
      const sameEmail = and(eq(invitation.orgId, orgId), eq(invitation.email, input.email));
      const [previous] = await tx.select().from(invitation).where(sameEmail);
      if (previous && !canManageRole(actor.role, previous.role)) throw new AppError('forbidden');
      const [existing] = await tx
        .select({ id: membership.userId })
        .from(membership)
        .innerJoin(appUser, eq(appUser.id, membership.userId))
        .where(and(eq(membership.orgId, orgId), eq(appUser.email, input.email)));
      if (existing) throw new AppError('already-member');
      await tx.delete(invitation).where(sameEmail);

      const { token, values } = newInvitation(input);
      await tx.insert(invitation).values({ ...values, orgId, invitedBy: actor.userId });
      await audit(tx, {
        orgId,
        userId: actor.userId,
        entityType: 'invitation',
        entityId: values.id,
        action: 'create',
        changes: { role: [null, input.role] },
      });
      const [org] = await tx
        .select({ name: organization.name })
        .from(organization)
        .where(eq(organization.id, orgId));
      // Zuletzt: Scheitert der Versand, bleibt auch keine Einladung zurück.
      await this.mailer.send({
        to: input.email,
        subject: `Einladung zu ${org?.name ?? 'INTERIOR STUDIO'}`,
        text: `${user.name} lädt zur Zusammenarbeit in INTERIOR STUDIO ein.\n\nEinladung annehmen:\n${this.link(token)}\n\nDer Link gilt ${VALID_DAYS} Tage.`,
      });
    });
  }

  revoke(user: SignedIn, orgId: string, id: string): Promise<void> {
    return this.access.within(user, orgId, 'member.manage', async (tx, actor) => {
      const same = and(eq(invitation.orgId, orgId), eq(invitation.id, id));
      const [found] = await tx.select().from(invitation).where(same);
      if (!found) throw new AppError('not-found');
      if (!canManageRole(actor.role, found.role)) throw new AppError('forbidden');
      await tx.delete(invitation).where(same);
      await audit(tx, {
        orgId,
        userId: actor.userId,
        entityType: 'invitation',
        entityId: id,
        action: 'revoke',
        changes: { role: [found.role, null] },
      });
    });
  }

  private async find(tx: Transaction, token: string) {
    const [found] = await tx
      .select({
        id: invitation.id,
        orgId: invitation.orgId,
        orgName: organization.name,
        email: invitation.email,
        role: invitation.role,
      })
      .from(invitation)
      .innerJoin(organization, eq(organization.id, invitation.orgId))
      .where(and(eq(invitation.tokenHash, hashOf(token)), gt(invitation.expiresAt, new Date())));
    if (!found) throw new AppError('invitation-invalid');
    return found;
  }

  async preview(token: string): Promise<InvitationPreview> {
    const { orgName, email, role } = await this.db.within({ invitationHash: hashOf(token) }, (tx) =>
      this.find(tx, token),
    );
    return { orgName, email, role, hasAccount: await this.identity.hasAccount(email) };
  }

  /** Die Adresse steht in der Einladung fest. Wer sie schon nutzt, muss damit angemeldet sein. */
  async accept(
    signedIn: SignedIn | undefined,
    { token, account }: AcceptInvitation,
  ): Promise<void> {
    const invitationHash = hashOf(token);
    const found = await this.db.within({ invitationHash }, (tx) => this.find(tx, token));
    let userId: string;
    if (await this.identity.hasAccount(found.email)) {
      if (signedIn?.email !== found.email) throw new AppError('sign-in-required');
      userId = signedIn.id;
    } else {
      if (!account) throw new AppError('invalid-input');
      userId = await this.identity.createAccount({ ...account, email: found.email });
    }
    await this.db.within({ userId, orgId: found.orgId }, async (tx) => {
      // Das Löschen entscheidet: Wird derselbe Link zweimal zugleich benutzt, gewinnt nur einer.
      const used = await tx
        .delete(invitation)
        .where(and(eq(invitation.orgId, found.orgId), eq(invitation.tokenHash, invitationHash)))
        .returning({ role: invitation.role });
      const role = used[0]?.role;
      if (!role) throw new AppError('invitation-invalid');
      const added = await tx
        .insert(membership)
        .values({ orgId: found.orgId, userId, role, canSeePurchasing: role === 'owner' })
        .onConflictDoNothing()
        .returning({ userId: membership.userId });
      if (added.length === 0) throw new AppError('already-member');
      await audit(tx, {
        orgId: found.orgId,
        userId,
        entityType: 'membership',
        entityId: userId,
        action: 'join',
        changes: { role: [null, role] },
      });
    });
  }

  /** Nur für den Einrichtungsbefehl auf dem Server. Liefert den Link für die erste Person. */
  async createOrg(name: string, email: string): Promise<string> {
    const orgId = newId();
    const { token, values } = newInvitation({ email, role: 'owner' });
    await this.db.within({ orgId }, async (tx) => {
      await tx.insert(organization).values({ id: orgId, name });
      await tx.insert(invitation).values({ ...values, orgId });
      await audit(tx, {
        orgId,
        entityType: 'organization',
        entityId: orgId,
        action: 'create',
      });
    });
    return this.link(token);
  }

  /** Nur für den Rettungsbefehl: hält ihn im Protokoll jedes betroffenen Studios fest. */
  async auditRescue(userId: string): Promise<void> {
    const orgs = await this.db.within({ userId }, (tx) =>
      tx.select({ orgId: membership.orgId }).from(membership).where(eq(membership.userId, userId)),
    );
    for (const { orgId } of orgs) {
      await this.db.within({ orgId }, (tx) =>
        audit(tx, {
          orgId,
          entityType: 'membership',
          entityId: userId,
          action: 'second-factor-removed',
        }),
      );
    }
  }
}
