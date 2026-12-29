/** Talks to the optional account's API. Only used by people who sign in, and on the Saves screen. */

export type SyncFailure =
  /** No connection. */
  | 'offline'
  /** The API can't answer: not set up here, or over its limit for today. */
  | 'unavailable'
  | 'signed-out'
  /** Another device was first. */
  | 'conflict'
  | 'not-found'
  | 'save-too-big'
  | 'account-full'
  /** The API won't take this save. */
  | 'refused';

export class SyncError extends Error {
  constructor(readonly kind: SyncFailure) {
    super(kind);
  }
}

export interface RemoteSave {
  id: string;
  /** Goes up by one with every change, so a device can tell that it missed one. */
  version: number;
  updatedAt: number;
  deleted: boolean;
}

export interface AccountAnswer {
  available: boolean;
  user: { id: string; email: string } | null;
}

const TIMEOUT = 20_000;
const VERSION = 'X-Save-Version';

async function call(method: string, path: string, init: RequestInit = {}): Promise<Response> {
  let response: Response;
  try {
    response = await fetch(`/api/${path}`, {
      method,
      cache: 'no-store',
      credentials: 'same-origin',
      signal: AbortSignal.timeout(TIMEOUT),
      ...init,
    });
  } catch {
    throw new SyncError('offline');
  }
  // Where there is no API, the web page itself answers.
  if (!response.headers.get('Content-Type')?.startsWith('application/json')) {
    throw new SyncError('unavailable');
  }
  if (response.ok) return response;
  throw new SyncError(await failure(response));
}

async function failure(response: Response): Promise<SyncFailure> {
  switch (response.status) {
    case 401:
      return 'signed-out';
    case 404:
      return 'not-found';
    case 409:
      return 'conflict';
    case 413: {
      const body = await response.json().catch(() => null);
      return body?.error === 'account-full' ? 'account-full' : 'save-too-big';
    }
    default:
      return response.status >= 500 ? 'unavailable' : 'refused';
  }
}

/** Reads the answer. One that is cut short counts as no connection. */
async function body<T>(response: Response): Promise<T> {
  try {
    return (await response.json()) as T;
  } catch {
    throw new SyncError('offline');
  }
}

export async function fetchAccount(): Promise<AccountAnswer> {
  return body(await call('GET', 'me'));
}

export async function listRemote(): Promise<RemoteSave[]> {
  return (await body<{ saves: RemoteSave[] }>(await call('GET', 'saves'))).saves;
}

export async function download(id: string): Promise<{ text: string; version: number }> {
  const response = await call('GET', `saves/${encodeURIComponent(id)}`);
  const version = Number(response.headers.get(VERSION));
  try {
    return { text: await response.text(), version };
  } catch {
    throw new SyncError('offline');
  }
}

/** `seen` is the version this device last had, 0 for none. Returns the new one. */
export async function upload(id: string, seen: number, text: string): Promise<number> {
  const response = await call('PUT', `saves/${encodeURIComponent(id)}`, {
    body: text,
    headers: { [VERSION]: String(seen), 'Content-Type': 'application/json' },
  });
  return (await body<{ version: number }>(response)).version;
}

export async function deleteRemote(id: string, seen: number): Promise<void> {
  await call('DELETE', `saves/${encodeURIComponent(id)}`, { headers: { [VERSION]: String(seen) } });
}

export async function endSession(): Promise<void> {
  await call('POST', 'signout');
}

export async function deleteAccount(): Promise<void> {
  await call('DELETE', 'account');
}
