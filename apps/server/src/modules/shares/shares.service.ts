import { createHash, randomBytes } from 'node:crypto';
import type { Readable } from 'node:stream';
import type {
  AnswerShare,
  CreateShare,
  Shared,
  ShareAnswer,
  ShareSummary,
} from '@interior-studio/contracts';
import { newId, shownQuote, type Quote } from '@interior-studio/core';
import { Inject, Injectable } from '@nestjs/common';
import { and, asc, count, desc, eq, inArray } from 'drizzle-orm';
import type { Config } from '../../config';
import { Database, type Transaction } from '../../db/database';
import { blob, clientShare, project, record, shareAnswer } from '../../db/schema';
import { AppError } from '../../http/errors';
import { ContentStorage } from '../../storage';
import { CONFIG } from '../../tokens';
import type { SignedIn } from '../identity/identity.service';
import { audit, OrgAccess } from '../orgs/org-access';

const DAY = 24 * 60 * 60 * 1000;
/** Mehr Antworten braucht niemand. Die Grenze hält jemanden auf, der den Link missbraucht. */
const MAX_ANSWERS = 200;
const hashOf = (token: string) => createHash('sha256').update(token).digest('hex');
const newToken = () => randomBytes(32).toString('base64url');

/**
 * Links für Auftraggeber. Was sie zeigen, wird beim Anlegen festgehalten und ändert sich danach
 * nicht mehr. Der öffentliche Teil kennt nur den Schlüssel: Er fragt die Datenbank ohne Studio, und
 * deren Zeilensperre gibt ihm außer diesem einen Link und seinen Antworten nichts (ADR-0028).
 */
@Injectable()
export class SharesService {
  constructor(
    @Inject(Database) private readonly db: Database,
    @Inject(OrgAccess) private readonly access: OrgAccess,
    @Inject(ContentStorage) private readonly storage: ContentStorage,
    @Inject(CONFIG) private readonly config: Config,
  ) {}

  private link(token: string): string {
    return `${this.config.PUBLIC_URL}/#/freigabe/${token}`;
  }

  list(user: SignedIn, orgId: string, projectId: string): Promise<ShareSummary[]> {
    return this.access.within(user, orgId, 'project.read', async (tx) => {
      const rows = await tx
        .select()
        .from(clientShare)
        .where(and(eq(clientShare.orgId, orgId), eq(clientShare.projectId, projectId)))
        .orderBy(desc(clientShare.createdAt), desc(clientShare.id));
      const answers = await tx
        .select()
        .from(shareAnswer)
        .where(
          and(
            eq(shareAnswer.orgId, orgId),
            inArray(
              shareAnswer.shareId,
              rows.map(({ id }) => id),
            ),
          ),
        )
        .orderBy(asc(shareAnswer.createdAt), asc(shareAnswer.id));
      return rows.map((row) => ({
        id: row.id,
        title: row.show.title,
        createdAt: row.createdAt.toISOString(),
        expiresAt: row.expiresAt.toISOString(),
        revoked: row.revokedAt !== null,
        pages: row.show.pages.map(({ id, title, approval }) => ({ id, title, approval })),
        ...(row.quoteId && row.quote && { quote: { id: row.quoteId, number: row.quote.number } }),
        answers: answers.filter(({ shareId }) => shareId === row.id).map(answerOf),
      }));
    });
  }

  create(
    user: SignedIn,
    orgId: string,
    projectId: string,
    { show, quoteId, days }: CreateShare,
  ): Promise<string> {
    return this.access.within(user, orgId, 'project.edit', async (tx, actor) => {
      const [found] = await tx
        .select({ id: project.id })
        .from(project)
        .where(and(eq(project.orgId, orgId), eq(project.id, projectId)));
      if (!found) throw new AppError('not-found');
      const files = [...new Set(show.pages.flatMap(({ image }) => image?.sha256 ?? []))];
      await expectFiles(tx, orgId, files);
      const [token, id] = [newToken(), newId()];
      await tx.insert(clientShare).values({
        orgId,
        id,
        projectId,
        show,
        files,
        // Das Angebot kommt aus dem Verzeichnis und nicht aus der Anfrage.
        ...(quoteId && { quoteId, quote: await quoteOf(tx, orgId, projectId, quoteId) }),
        tokenHash: hashOf(token),
        expiresAt: new Date(Date.now() + days * DAY),
        createdBy: actor.userId,
      });
      const entry = { entityType: 'share' as const, entityId: id, action: 'create' };
      await audit(tx, { orgId, userId: actor.userId, ...entry });
      return this.link(token);
    });
  }

  /** Ersetzt den Schlüssel. Der alte Link gilt sofort nicht mehr, die Antworten bleiben. */
  renew(user: SignedIn, orgId: string, id: string, days: number): Promise<string> {
    const token = newToken();
    const values = {
      tokenHash: hashOf(token),
      expiresAt: new Date(Date.now() + days * DAY),
      revokedAt: null,
    };
    return this.change(user, orgId, id, 'renew', values).then(() => this.link(token));
  }

  revoke(user: SignedIn, orgId: string, id: string): Promise<void> {
    return this.change(user, orgId, id, 'revoke', { revokedAt: new Date() });
  }

  private change(
    user: SignedIn,
    orgId: string,
    id: string,
    action: string,
    values: Partial<typeof clientShare.$inferInsert>,
  ): Promise<void> {
    return this.access.within(user, orgId, 'project.edit', async (tx, actor) => {
      const done = await tx
        .update(clientShare)
        .set(values)
        .where(and(eq(clientShare.orgId, orgId), eq(clientShare.id, id)))
        .returning({ id: clientShare.id });
      if (done.length === 0) throw new AppError('not-found');
      await audit(tx, { orgId, userId: actor.userId, entityType: 'share', entityId: id, action });
    });
  }

  /** Ohne Anmeldung. Abgelaufene und zurückgezogene Links gibt die Datenbank gar nicht heraus. */
  private withLink<T>(
    token: string,
    work: (tx: Transaction, share: typeof clientShare.$inferSelect) => Promise<T>,
  ): Promise<T> {
    const shareHash = hashOf(token);
    return this.db.within({ shareHash }, async (tx) => {
      const [share] = await tx
        .select()
        .from(clientShare)
        .where(eq(clientShare.tokenHash, shareHash));
      if (!share) throw new AppError('share-invalid');
      return work(tx, share);
    });
  }

  open(token: string): Promise<Shared> {
    return this.withLink(token, async (tx, { id, show, quote, expiresAt }) => {
      const answers = await tx
        .select()
        .from(shareAnswer)
        .where(eq(shareAnswer.shareId, id))
        .orderBy(asc(shareAnswer.createdAt), asc(shareAnswer.id));
      return {
        show,
        ...(quote && { quote }),
        expiresAt: expiresAt.toISOString(),
        answers: answers.map(answerOf),
      };
    });
  }

  async file(token: string, sha256: string): Promise<Readable> {
    const orgId = await this.withLink(token, async (_tx, share) => {
      if (!share.files.includes(sha256)) throw new AppError('not-found');
      return share.orgId;
    });
    return this.storage.stream(orgId, sha256);
  }

  answer({ token, subject, decision, name, comment }: AnswerShare): Promise<void> {
    return this.withLink(token, async (tx, share) => {
      const { orgId, id: shareId, show, quote } = share;
      const page = show.pages.find(({ id }) => id === subject);
      if (subject === 'quote' ? !quote : !page?.approval) throw new AppError('not-found');
      // Ein abgelaufenes Angebot bindet niemanden mehr. Änderungswünsche gehen weiterhin.
      const today = new Date().toISOString().slice(0, 10);
      if (subject === 'quote' && decision === 'approved' && quote!.validUntil < today)
        throw new AppError('conflict');
      const [given] = await tx
        .select({ total: count() })
        .from(shareAnswer)
        .where(eq(shareAnswer.shareId, shareId));
      if ((given?.total ?? 0) >= MAX_ANSWERS) throw new AppError('too-many-requests');
      await tx
        .insert(shareAnswer)
        .values({ orgId, id: newId(), shareId, subject, decision, name, comment });
    });
  }
}

const answerOf = (row: typeof shareAnswer.$inferSelect): ShareAnswer => ({
  id: row.id,
  subject: row.subject,
  decision: row.decision,
  name: row.name,
  comment: row.comment,
  createdAt: row.createdAt.toISOString(),
});

async function expectFiles(tx: Transaction, orgId: string, files: string[]): Promise<void> {
  if (files.length === 0) return;
  const found = await tx
    .select({ sha256: blob.sha256 })
    .from(blob)
    .where(and(eq(blob.orgId, orgId), inArray(blob.sha256, files)));
  if (found.length !== files.length) throw new AppError('content-missing');
}

async function quoteOf(tx: Transaction, orgId: string, projectId: string, id: string) {
  const [row] = await tx
    .select({ fields: record.fields })
    .from(record)
    .where(
      and(
        eq(record.orgId, orgId),
        eq(record.kind, 'quote'),
        eq(record.projectId, projectId),
        eq(record.id, id),
      ),
    );
  if (!row) throw new AppError('not-found');
  const quote = row.fields as Quote;
  // Ein Entwurf kann sich noch ändern. Gezeigt wird nur, was feststeht.
  if (quote.status !== 'sent') throw new AppError('conflict');
  return shownQuote(quote);
}
