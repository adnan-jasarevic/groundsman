import { Database } from './database';
import { GoogleAccount } from './google';
import { cookie, randomToken, readCookie, sha256 } from './http';

const SESSION_COOKIE = '__Host-groundsman-session';
const DAY = 86_400_000;
const SESSION_DAYS = 90;
/** Renewed only now and then, to spare database writes. */
const RENEW_BELOW_DAYS = 60;

export interface Session {
  id: string;
  userId: string;
  email: string;
  expiresAt: number;
}

export const clearSession = cookie(SESSION_COOKIE, '', 0);

const sessionCookie = (token: string) => cookie(SESSION_COOKIE, token, (SESSION_DAYS * DAY) / 1000);

/** Finds or makes the account, and returns the cookie that signs this browser in. */
export async function signIn(db: Database, account: GoogleAccount, now: number): Promise<string> {
  const user = await db
    .prepare(
      `INSERT INTO users (id, google_id, email, created_at) VALUES (?, ?, ?, ?)
       ON CONFLICT (google_id) DO UPDATE SET email = excluded.email RETURNING id`,
    )
    .bind(crypto.randomUUID(), account.googleId, account.email, now)
    .first<{ id: string }>();
  if (!user) throw new Error('No account was made');
  const token = randomToken();
  await db.batch([
    db.prepare('DELETE FROM sessions WHERE expires_at < ?').bind(now),
    db
      .prepare('INSERT INTO sessions (id, user_id, expires_at) VALUES (?, ?, ?)')
      .bind(await sha256(token), user.id, now + SESSION_DAYS * DAY),
  ]);
  return sessionCookie(token);
}

export async function readSession(
  db: Database,
  request: Request,
  now: number,
): Promise<Session | null> {
  const token = readCookie(request, SESSION_COOKIE);
  if (!token) return null;
  return db
    .prepare(
      `SELECT s.id, s.user_id AS userId, u.email, s.expires_at AS expiresAt
       FROM sessions s JOIN users u ON u.id = s.user_id WHERE s.id = ? AND s.expires_at >= ?`,
    )
    .bind(await sha256(token), now)
    .first<Session>();
}

/** Keeps someone who still uses the app signed in. Returns the new cookie when it's time for one. */
export async function renew(
  db: Database,
  request: Request,
  session: Session,
  now: number,
): Promise<string | null> {
  const token = readCookie(request, SESSION_COOKIE);
  if (!token || session.expiresAt - now > RENEW_BELOW_DAYS * DAY) return null;
  await db
    .prepare('UPDATE sessions SET expires_at = ? WHERE id = ?')
    .bind(now + SESSION_DAYS * DAY, session.id)
    .run();
  return sessionCookie(token);
}

export async function signOut(db: Database, session: Session): Promise<void> {
  await db.prepare('DELETE FROM sessions WHERE id = ?').bind(session.id).run();
}

/** Deletes the account with everything stored for it. */
export async function deleteAccount(db: Database, userId: string): Promise<void> {
  await db.batch([
    db.prepare('DELETE FROM saves WHERE user_id = ?').bind(userId),
    db.prepare('DELETE FROM sessions WHERE user_id = ?').bind(userId),
    db.prepare('DELETE FROM users WHERE id = ?').bind(userId),
  ]);
}
