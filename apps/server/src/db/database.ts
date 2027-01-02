import { sql } from 'drizzle-orm';
import { drizzle } from 'drizzle-orm/node-postgres';
import pg from 'pg';
import * as schema from './schema';

/** Wer fragt und wofür. Die Zeilensperre der Datenbank richtet sich allein danach. */
export interface Scope {
  userId?: string | undefined;
  orgId?: string | undefined;
  invitationHash?: string | undefined;
  shareHash?: string | undefined;
}

const connect = (pool: pg.Pool) => drizzle(pool, { schema });
export type Transaction = Parameters<Parameters<ReturnType<typeof connect>['transaction']>[0]>[0];

/** Einziger Weg der Fachmodule zur Datenbank. Ohne Angabe eines Bereichs gibt es keinen Zugriff. */
export class Database {
  private readonly pool: pg.Pool;
  private readonly db: ReturnType<typeof connect>;

  constructor(url: string) {
    this.pool = new pg.Pool({ connectionString: url });
    // Ohne Empfänger würde ein Verbindungsabbruch im Leerlauf den Server beenden.
    this.pool.on('error', (error) => console.error('Datenbankverbindung:', error.message));
    this.db = connect(this.pool);
  }

  within<T>(scope: Scope, work: (tx: Transaction) => Promise<T>): Promise<T> {
    return this.db.transaction(async (tx) => {
      // `true` begrenzt die Angaben auf diese Transaktion. Die nächste Anfrage sieht sie nicht.
      await tx.execute(sql`SELECT
        set_config('app.user_id', ${scope.userId ?? ''}, true),
        set_config('app.org_id', ${scope.orgId ?? ''}, true),
        set_config('app.invitation_hash', ${scope.invitationHash ?? ''}, true),
        set_config('app.share_hash', ${scope.shareHash ?? ''}, true)`);
      return work(tx);
    });
  }

  async ping(): Promise<void> {
    await this.pool.query('SELECT 1');
  }

  close(): Promise<void> {
    return this.pool.end();
  }
}
