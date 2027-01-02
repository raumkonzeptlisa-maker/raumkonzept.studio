import type {
  AskAssistant,
  AssistantAnswer,
  AssistantState,
  updateAssistantSchema,
} from '@interior-studio/contracts';
import { newId, searchWords, type ProductFields } from '@interior-studio/core';
import { Inject, Injectable } from '@nestjs/common';
import { and, asc, count, desc, eq, gte, sql, type SQL } from 'drizzle-orm';
import type { z } from 'zod';
import { Database, type Transaction } from '../../db/database';
import { assistantSetting, assistantUse, record } from '../../db/schema';
import { AppError } from '../../http/errors';
import { logError } from '../../log';
import { AI_PROVIDER } from '../../tokens';
import type { SignedIn } from '../identity/identity.service';
import { audit, OrgAccess } from '../orgs/org-access';
import { AiError, costOf, highestCost, type AiProvider, type AiReply } from './provider';
import { MAX_OFFERED, questionFor, readAnswer, type OfferedProduct } from './questions';

const TIMEOUT = 120_000;
/** Millionstel US-Dollar je Cent. */
const MICROS = 10_000;

/**
 * Fragen an den KI-Anbieter. Vor jeder Frage wird der höchstmögliche Betrag vorgemerkt und danach
 * durch den wirklichen ersetzt. So überschreiten auch gleichzeitige Fragen das Limit nicht. Was
 * gefragt und geantwortet wurde, speichert der Server nicht (ADR-0029).
 */
@Injectable()
export class AssistantService {
  constructor(
    @Inject(Database) private readonly db: Database,
    @Inject(OrgAccess) private readonly access: OrgAccess,
    @Inject(AI_PROVIDER) private readonly provider: AiProvider | undefined,
  ) {}

  state(user: SignedIn, orgId: string): Promise<AssistantState> {
    return this.access.within(user, orgId, 'org.read', async (tx) => {
      const { provider } = this;
      if (!provider) return { enabled: false, limitCents: 0, spentCents: 0 };
      const setting = await settingOf(tx, orgId);
      return {
        provider: { name: provider.name, model: provider.model },
        enabled: setting?.provider === provider.name,
        limitCents: setting?.limitCents ?? 0,
        spentCents: (await spentOf(tx, orgId)) / MICROS,
      };
    });
  }

  update(
    user: SignedIn,
    orgId: string,
    change: z.infer<typeof updateAssistantSchema>,
  ): Promise<void> {
    return this.access.within(user, orgId, 'org.update', async (tx, { userId }) => {
      if (!this.provider) throw new AppError('not-found');
      if (change.enabled && change.provider !== this.provider.name) throw new AppError('conflict');
      const values = change.enabled
        ? { provider: change.provider, limitCents: change.limitCents }
        : { provider: null };
      const consent = { ...values, changedBy: userId, changedAt: new Date() };
      await tx
        .insert(assistantSetting)
        .values({ orgId, limitCents: 0, ...consent })
        .onConflictDoUpdate({ target: assistantSetting.orgId, set: consent });
      await audit(tx, {
        orgId,
        userId,
        entityType: 'assistant',
        entityId: orgId,
        action: change.enabled ? 'enable' : 'disable',
        changes: values,
      });
    });
  }

  async ask(user: SignedIn, orgId: string, ask: AskAssistant): Promise<AssistantAnswer> {
    const { provider } = this;
    if (!provider) throw new AppError('not-found');
    const { id, question, offered, total } = await this.access.within(
      user,
      orgId,
      'assistant.use',
      async (tx, { userId }) => {
        const setting = await settingOf(tx, orgId);
        if (setting?.provider !== provider.name) throw new AppError('assistant-off');
        const { offered, total } =
          ask.kind === 'image'
            ? { offered: [], total: 0 }
            : await shortlist(tx, orgId, ask.text, ask.kind === 'concept');
        if (ask.kind !== 'image' && offered.length === 0) throw new AppError('catalog-empty');
        const question = questionFor(ask, offered);
        const reserved = highestCost(provider, question);
        if ((await spentOf(tx, orgId)) + reserved > setting.limitCents * MICROS)
          throw new AppError('assistant-limit');
        const id = newId();
        await tx.insert(assistantUse).values({
          orgId,
          id,
          userId,
          kind: ask.kind,
          provider: provider.name,
          model: provider.model,
          cost: reserved,
          state: 'open',
        });
        return { id, question, offered, total };
      },
    );

    const settle = (state: 'done' | 'failed', usage: AiReply['usage']) =>
      this.db.within({ orgId }, (tx) =>
        tx
          .update(assistantUse)
          .set({ ...usage, cost: costOf(provider, usage), state })
          .where(and(eq(assistantUse.orgId, orgId), eq(assistantUse.id, id))),
      );
    // Während der Anbieter rechnet, hält der Server keine Verbindung zur Datenbank.
    let reply: AiReply;
    try {
      reply = await provider.ask({ ...question, signal: AbortSignal.timeout(TIMEOUT) });
    } catch (error) {
      // Ohne sichere Angabe bleibt der vorgemerkte Betrag stehen: lieber zu viel als zu wenig.
      if (error instanceof AiError && error.usage) await settle('failed', error.usage);
      if (error instanceof AiError && error.code === 'refused')
        throw new AppError('assistant-refused');
      logError('KI-Anbieter', error);
      throw new AppError('assistant-failed');
    }
    const answer = readAnswer(ask, offered, total, reply.output);
    await settle(answer ? 'done' : 'failed', reply.usage);
    if (!answer) throw new AppError('assistant-failed');
    return { costCents: costOf(provider, reply.usage) / MICROS, answer };
  }
}

async function settingOf(tx: Transaction, orgId: string) {
  const [row] = await tx.select().from(assistantSetting).where(eq(assistantSetting.orgId, orgId));
  return row;
}

/** Ausgaben im laufenden Kalendermonat, samt Vorgemerktem. */
async function spentOf(tx: Transaction, orgId: string): Promise<number> {
  const now = new Date();
  const month = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth()));
  const [row] = await tx
    .select({ total: sql<string>`coalesce(sum(${assistantUse.cost}), 0)` })
    .from(assistantUse)
    .where(and(eq(assistantUse.orgId, orgId), gte(assistantUse.createdAt, month)));
  return Number(row?.total ?? 0);
}

/**
 * Die passendsten Artikel der Bibliothek ohne Archiv: nach der Zahl gemeinsamer Wörter, danach reihum
 * aus allen Kategorien. So fehlt auch dann keine ganze Kategorie, wenn kein Wort passt.
 */
async function shortlist(
  tx: Transaction,
  orgId: string,
  text: string,
  withSize: boolean,
): Promise<{ offered: OfferedProduct[]; total: number }> {
  const where = and(
    eq(record.orgId, orgId),
    eq(record.kind, 'product'),
    eq(record.archived, false),
    withSize ? sql`${record.fields} -> 'size' <> 'null'::jsonb` : undefined,
  );
  const hits = searchWords(text.replace(/[^\p{L}\p{N}]+/gu, ' '))
    .filter((word) => word.length > 2)
    .reduce<SQL<number>>(
      (sum, word) => sql`${sum} + (${record.search} LIKE ${`%${word}%`})::int`,
      sql`0`,
    );
  const turn = sql`row_number() OVER (PARTITION BY ${record.category} ORDER BY ${record.name}, ${record.id})`;
  const rows = await tx
    .select({ id: record.id, fields: record.fields })
    .from(record)
    .where(where)
    .orderBy(desc(hits), turn, asc(record.id))
    .limit(MAX_OFFERED);
  const [all] = await tx.select({ total: count() }).from(record).where(where);
  return {
    offered: rows.map(({ id, fields }) => ({ id, fields: fields as ProductFields })),
    total: all?.total ?? 0,
  };
}
