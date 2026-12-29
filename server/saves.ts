import { Database } from './database';
import { HttpError } from './http';

/** A row holds 2 MB at most, and the free database 500 MB for everyone together. */
export const MOST_BYTES_PER_SAVE = 1_000_000;
export const MOST_BYTES_PER_ACCOUNT = 10_000_000;
/** Counts deleted saves too, as they keep a row. */
export const MOST_SAVES = 500;

export interface SaveInfo {
  id: string;
  version: number;
  updatedAt: number;
  deleted: boolean;
}

export async function listSaves(db: Database, userId: string): Promise<SaveInfo[]> {
  const { results } = await db
    .prepare(
      `SELECT id, version, updated_at AS updatedAt, data IS NULL AS deleted
       FROM saves WHERE user_id = ? ORDER BY updated_at, id`,
    )
    .bind(userId)
    .all<Omit<SaveInfo, 'deleted'> & { deleted: number }>();
  return results.map((row) => ({ ...row, deleted: row.deleted === 1 }));
}

export async function readSave(
  db: Database,
  userId: string,
  id: string,
): Promise<{ data: string; version: number }> {
  const row = await db
    .prepare('SELECT data, version FROM saves WHERE user_id = ? AND id = ?')
    .bind(userId, id)
    .first<{ data: string | null; version: number }>();
  if (!row || row.data === null) throw new HttpError(404, 'not-found');
  return { data: row.data, version: row.version };
}

/**
 * Stores a save, or deletes it when `data` is null, if the account still has
 * the version the device last saw (0 for a save it hasn't got). Otherwise
 * another device was first: nothing is written, and the app sorts it out.
 */
export async function writeSave(
  db: Database,
  userId: string,
  id: string,
  seen: number,
  data: string | null,
  now: number,
): Promise<number> {
  const size = data === null ? 0 : new TextEncoder().encode(data).length;
  if (size > MOST_BYTES_PER_SAVE) throw new HttpError(413, 'save-too-big');
  if (data !== null) await checkRoom(db, userId, id, size);
  const statement =
    seen === 0
      ? db
          .prepare(
            `INSERT INTO saves (data, size, updated_at, user_id, id, version)
             VALUES (?, ?, ?, ?, ?, 1) ON CONFLICT DO NOTHING`,
          )
          .bind(data, size, now, userId, id)
      : db
          .prepare(
            `UPDATE saves SET data = ?, size = ?, updated_at = ?, version = version + 1
             WHERE user_id = ? AND id = ? AND version = ?`,
          )
          .bind(data, size, now, userId, id, seen);
  const { meta } = await statement.run();
  if (meta.changes > 0) return seen + 1;
  const current = await db
    .prepare('SELECT version, data IS NULL AS deleted FROM saves WHERE user_id = ? AND id = ?')
    .bind(userId, id)
    .first<{ version: number; deleted: number }>();
  throw new HttpError(409, 'conflict', {
    version: current?.version ?? 0,
    deleted: current?.deleted === 1,
  });
}

async function checkRoom(db: Database, userId: string, id: string, size: number): Promise<void> {
  const others = await db
    .prepare(
      `SELECT COUNT(*) AS saves, COALESCE(SUM(size), 0) AS bytes
       FROM saves WHERE user_id = ? AND id <> ?`,
    )
    .bind(userId, id)
    .first<{ saves: number; bytes: number }>();
  if (!others) return;
  if (others.saves >= MOST_SAVES || others.bytes + size > MOST_BYTES_PER_ACCOUNT) {
    throw new HttpError(413, 'account-full');
  }
}
