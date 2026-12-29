import { Database } from './database';
import { clearLogin, finishLogin, GoogleKeys, startLogin } from './google';
import { HttpError, json, rawJson, redirect } from './http';
import { listSaves, MOST_BYTES_PER_SAVE, readSave, writeSave } from './saves';
import {
  clearSession,
  deleteAccount,
  readSession,
  renew,
  Session,
  signIn,
  signOut,
} from './sessions';

/** Set on the hosting side. Until all three are there, the app runs without accounts. */
export type Env = Partial<GoogleKeys> & { DB?: Database };
type ReadyEnv = Required<Env>;

const isReady = (env: Env): env is ReadyEnv =>
  !!(env.DB && env.GOOGLE_CLIENT_ID && env.GOOGLE_CLIENT_SECRET);

/** Answers everything under /api. */
export async function handle(request: Request, env: Env, now = Date.now()): Promise<Response> {
  try {
    return await route(request, env, now);
  } catch (error) {
    if (error instanceof HttpError) {
      return json({ error: error.code, ...error.details }, error.status);
    }
    // Most likely the database's free limit for the day. The app keeps working from the browser.
    console.error(error);
    return json({ error: 'unavailable' }, 503);
  }
}

async function route(request: Request, env: Env, now: number): Promise<Response> {
  const url = new URL(request.url);
  const path = url.pathname.replace(/^\/api\/?/, '').replace(/\/$/, '');
  const call = `${request.method} ${path}`;

  if (!isReady(env)) {
    if (call === 'GET me') return json({ available: false, user: null });
    throw new HttpError(503, 'not-set-up');
  }
  // Another site can make a browser send requests here, but not with this origin.
  if (request.method !== 'GET' && request.headers.get('Origin') !== url.origin) {
    throw new HttpError(403, 'wrong-origin');
  }

  if (call === 'GET auth/google') return startLogin(request, env);
  if (call === 'GET auth/google/callback') return finish(request, env, now);

  const session = await readSession(env.DB, request, now);
  if (call === 'GET me') return me(request, env.DB, session, now);
  if (!session) throw new HttpError(401, 'signed-out');

  if (call === 'POST signout') {
    await signOut(env.DB, session);
    return json({ ok: true }, 200, { 'Set-Cookie': clearSession });
  }
  if (call === 'DELETE account') {
    await deleteAccount(env.DB, session.userId);
    return json({ ok: true }, 200, { 'Set-Cookie': clearSession });
  }
  if (call === 'GET saves') return json({ saves: await listSaves(env.DB, session.userId) });

  const id = /^saves\/([\w-]{1,100})$/.exec(path)?.[1];
  if (id) return oneSave(request, env.DB, session.userId, id, now);
  throw new HttpError(404, 'not-found');
}

async function finish(request: Request, env: ReadyEnv, now: number): Promise<Response> {
  if (new URL(request.url).searchParams.get('error') === 'access_denied') {
    return redirect('/saves', [clearLogin]);
  }
  try {
    const account = await finishLogin(request, env, now);
    if (account) {
      return redirect('/saves?signin=done', [clearLogin, await signIn(env.DB, account, now)]);
    }
  } catch (error) {
    console.error(error);
  }
  return redirect('/saves?signin=failed', [clearLogin]);
}

async function me(
  request: Request,
  db: Database,
  session: Session | null,
  now: number,
): Promise<Response> {
  if (!session) return json({ available: true, user: null });
  const renewed = await renew(db, request, session, now);
  return json(
    { available: true, user: { id: session.userId, email: session.email } },
    200,
    renewed ? { 'Set-Cookie': renewed } : {},
  );
}

async function oneSave(
  request: Request,
  db: Database,
  userId: string,
  id: string,
  now: number,
): Promise<Response> {
  if (request.method === 'GET') {
    const { data, version } = await readSave(db, userId, id);
    return rawJson(data, { 'X-Save-Version': String(version) });
  }
  if (request.method !== 'PUT' && request.method !== 'DELETE') {
    throw new HttpError(405, 'wrong-method');
  }
  const seen = request.headers.get('X-Save-Version') ?? '';
  if (!/^\d{1,15}$/.test(seen)) throw new HttpError(400, 'version-missing');
  let data: string | null = null;
  if (request.method === 'PUT') {
    if (Number(request.headers.get('Content-Length')) > MOST_BYTES_PER_SAVE) {
      throw new HttpError(413, 'save-too-big');
    }
    // Kept as text: the app checks what it reads, as it does with backup files.
    data = await request.text();
    if (!data.startsWith('{')) throw new HttpError(400, 'not-a-save');
  }
  return json({ version: await writeSave(db, userId, id, Number(seen), data, now) });
}
