import type pg from 'pg';

/**
 * Was nicht gesichert wird: Sitzungen, angeforderte Links und die Anmeldebremse. Nach einer
 * Wiederherstellung melden sich alle neu an, und eine beendete Sitzung lebt nicht wieder auf.
 */
export const NOT_BACKED_UP = ['auth.session', 'auth.verification', 'auth.rate_limit'];

/** Alle Tabellen, jede nach denen, auf die sie verweist. Neue Tabellen sind von selbst dabei. */
export async function tablesInOrder(client: pg.ClientBase): Promise<string[]> {
  const { rows: tables } = await client.query<{ name: string }>(
    `SELECT n.nspname || '.' || c.relname AS name
     FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace
     WHERE c.relkind IN ('r', 'p') AND n.nspname IN ('public', 'auth') ORDER BY 1`,
  );
  const { rows: links } = await client.query<{ child: string; parent: string }>(
    `SELECT cn.nspname || '.' || c.relname AS child, pn.nspname || '.' || p.relname AS parent
     FROM pg_constraint k
     JOIN pg_class c ON c.oid = k.conrelid JOIN pg_namespace cn ON cn.oid = c.relnamespace
     JOIN pg_class p ON p.oid = k.confrelid JOIN pg_namespace pn ON pn.oid = p.relnamespace
     WHERE k.contype = 'f' AND k.conrelid <> k.confrelid`,
  );
  const open = new Set(tables.map(({ name }) => name));
  const order: string[] = [];
  while (open.size > 0) {
    const next = [...open].filter(
      (name) => !links.some(({ child, parent }) => child === name && open.has(parent)),
    );
    if (next.length === 0) throw new Error(`Tabellen verweisen im Kreis: ${[...open].join(', ')}`);
    for (const name of next) {
      order.push(name);
      open.delete(name);
    }
  }
  return order.filter((name) => !NOT_BACKED_UP.includes(name));
}

export const quoted = (client: pg.ClientBase, table: string): string =>
  table
    .split('.')
    .map((part) => client.escapeIdentifier(part))
    .join('.');
