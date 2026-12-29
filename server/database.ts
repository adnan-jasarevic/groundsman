/** The part of Cloudflare's D1 the API uses, so tests can run it on plain SQLite. */
export interface Statement {
  bind(...values: (string | number | null)[]): Statement;
  first<T>(): Promise<T | null>;
  all<T>(): Promise<{ results: T[] }>;
  run(): Promise<{ meta: { changes: number } }>;
}

export interface Database {
  prepare(sql: string): Statement;
  /** Runs the statements in one transaction. */
  batch(statements: Statement[]): Promise<unknown>;
}
