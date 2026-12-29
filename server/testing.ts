import { readdirSync, readFileSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import { Database, Statement } from './database';
import { base64Url } from './http';

/** An empty database in memory with the real migrations, answering the way D1 does. */
export function testDatabase(): Database & { sql: DatabaseSync } {
  const sql = new DatabaseSync(':memory:');
  for (const file of readdirSync('migrations').sort()) {
    sql.exec(readFileSync(`migrations/${file}`, 'utf8'));
  }
  const prepare = (text: string, values: (string | number | null)[] = []): Statement => ({
    bind: (...bound) => prepare(text, bound),
    first: async <T>() => (sql.prepare(text).get(...values) as T | undefined) ?? null,
    all: async <T>() => ({ results: sql.prepare(text).all(...values) as T[] }),
    run: async () => ({ meta: { changes: Number(sql.prepare(text).run(...values).changes) } }),
  });
  return {
    sql,
    prepare,
    async batch(statements) {
      sql.exec('BEGIN');
      try {
        for (const statement of statements) await statement.run();
        sql.exec('COMMIT');
      } catch (error) {
        sql.exec('ROLLBACK');
        throw error;
      }
    },
  };
}

/** An ID token with these claims, as Google sends it but unsigned. */
export function idToken(claims: Record<string, unknown>): string {
  return `e30.${base64Url(new TextEncoder().encode(JSON.stringify(claims)))}.x`;
}
