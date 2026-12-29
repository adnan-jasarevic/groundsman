import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { Env, handle } from './api';
import { sha256 } from './http';
import { MOST_BYTES_PER_ACCOUNT, MOST_BYTES_PER_SAVE } from './saves';
import { idToken, testDatabase } from './testing';

const SITE = 'https://groundsman.test';
const NOW = Date.UTC(2027, 0, 10);
const DAY = 86_400_000;

let db: ReturnType<typeof testDatabase>;
let env: Env;
let now: number;

/** A browser: keeps its cookies and sends them back. */
class Browser {
  readonly cookies = new Map<string, string>();

  async send(method: string, path: string, init: { body?: string; headers?: object } = {}) {
    const headers = new Headers({
      Cookie: [...this.cookies].map(([k, v]) => `${k}=${v}`).join('; '),
      ...(method === 'GET' ? {} : { Origin: SITE }),
      ...init.headers,
    });
    const url = new URL(path, SITE);
    const response = await handle(new Request(url, { method, headers, body: init.body }), env, now);
    for (const line of response.headers.getSetCookie()) {
      const [, name, value, rest] = /^([^=]+)=([^;]*);(.*)$/.exec(line)!;
      if (rest.includes('Max-Age=0')) this.cookies.delete(name);
      else this.cookies.set(name, value);
    }
    return response;
  }

  put(id: string, version: number, body: string) {
    return this.send('PUT', `/api/saves/${id}`, {
      body,
      headers: { 'X-Save-Version': String(version) },
    });
  }

  delete(id: string, version: number) {
    return this.send('DELETE', `/api/saves/${id}`, {
      headers: { 'X-Save-Version': String(version) },
    });
  }

  async saves() {
    return (await (await this.send('GET', '/api/saves')).json()).saves;
  }

  async me() {
    return (await this.send('GET', '/api/me')).json();
  }

  /** Goes to Google and comes back as this account. */
  async signIn(sub: string, claims: Record<string, unknown> = {}) {
    const start = await this.send('GET', '/api/auth/google');
    const google = new URL(start.headers.get('Location')!);
    googleAnswers({
      iss: 'https://accounts.google.com',
      aud: 'client',
      exp: now / 1000 + 3600,
      sub,
      email: `${sub}@example.com`,
      ...claims,
    });
    const state = google.searchParams.get('state')!;
    return this.send('GET', `/api/auth/google/callback?code=abc&state=${state}`);
  }
}

function googleAnswers(claims: Record<string, unknown>, status = 200) {
  const answer = vi.fn(async (...request: [string, RequestInit]) => {
    void request;
    return new Response(JSON.stringify({ id_token: idToken(claims) }), { status });
  });
  vi.stubGlobal('fetch', answer);
  return answer;
}

beforeEach(() => {
  db = testDatabase();
  env = { DB: db, GOOGLE_CLIENT_ID: 'client', GOOGLE_CLIENT_SECRET: 'secret' };
  now = NOW;
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe('without its settings', () => {
  it('says there are no accounts, and does nothing else', async () => {
    env = {};
    const browser = new Browser();
    expect(await browser.me()).toEqual({ available: false, user: null });
    expect((await browser.send('GET', '/api/auth/google')).status).toBe(503);
    expect((await browser.send('GET', '/api/saves')).status).toBe(503);
  });
});

describe('signing in', () => {
  it('sends the browser to Google, asking only for the email', async () => {
    const response = await new Browser().send('GET', '/api/auth/google');
    const url = new URL(response.headers.get('Location')!);
    expect(response.status).toBe(302);
    expect(url.origin).toBe('https://accounts.google.com');
    expect(url.searchParams.get('scope')).toBe('openid email');
    expect(url.searchParams.get('redirect_uri')).toBe(`${SITE}/api/auth/google/callback`);
    expect(response.headers.get('Set-Cookie')).toMatch(/HttpOnly; Secure; SameSite=Lax/);
  });

  it('proves to Google that the same browser came back', async () => {
    const browser = new Browser();
    const start = await browser.send('GET', '/api/auth/google');
    const asked = new URL(start.headers.get('Location')!).searchParams;
    const fetched = googleAnswers({});
    await browser.send('GET', `/api/auth/google/callback?code=abc&state=${asked.get('state')}`);
    const sent = fetched.mock.calls[0][1].body as URLSearchParams;
    expect(await sha256(sent.get('code_verifier')!)).toBe(asked.get('code_challenge'));
  });

  it('signs in, and keeps one account per person', async () => {
    const laptop = new Browser();
    const phone = new Browser();
    expect((await laptop.signIn('ann')).headers.get('Location')).toBe('/saves?signin=done');
    await phone.signIn('ann', { email: 'new@example.com' });
    expect(await laptop.me()).toEqual({
      available: true,
      user: { id: expect.any(String), email: 'new@example.com' },
    });
    expect(db.sql.prepare('SELECT COUNT(*) AS n FROM users').get()).toEqual({ n: 1 });
  });

  it('stores no token that could be used to sign in', async () => {
    const browser = new Browser();
    await browser.signIn('ann');
    const token = [...browser.cookies.values()][0];
    const rows = db.sql.prepare('SELECT * FROM sessions').all();
    expect(token).toHaveLength(43);
    expect(JSON.stringify(rows)).not.toContain(token);
  });

  it.each([
    ['another app', { aud: 'other' }],
    ['another issuer', { iss: 'https://evil.example' }],
    ['the past', { exp: NOW / 1000 - 1 }],
    ['nobody', { sub: '' }],
  ])('refuses a token for %s', async (_, claims) => {
    const browser = new Browser();
    const response = await browser.signIn('ann', claims);
    expect(response.headers.get('Location')).toBe('/saves?signin=failed');
    expect((await browser.me()).user).toBeNull();
  });

  it('refuses an answer this browser never asked for', async () => {
    const fetched = googleAnswers({});
    const browser = new Browser();
    await browser.send('GET', '/api/auth/google');
    for (const path of ['?code=abc&state=guess', '?code=abc', '?state=undefined']) {
      const response = await browser.send('GET', `/api/auth/google/callback${path}`);
      expect(response.headers.get('Location')).toBe('/saves?signin=failed');
    }
    expect(fetched).not.toHaveBeenCalled();
  });

  it('goes back quietly when someone cancels at Google', async () => {
    const response = await new Browser().send(
      'GET',
      '/api/auth/google/callback?error=access_denied',
    );
    expect(response.headers.get('Location')).toBe('/saves');
  });

  it('ends after 90 days away, and is renewed for someone who comes back sooner', async () => {
    const regular = new Browser();
    const away = new Browser();
    await regular.signIn('ann');
    await away.signIn('bob');
    now = NOW + 40 * DAY;
    await regular.me();
    now = NOW + 100 * DAY;
    expect((await regular.me()).user).not.toBeNull();
    expect((await away.me()).user).toBeNull();
  });

  it('signs out this browser only', async () => {
    const laptop = new Browser();
    const phone = new Browser();
    await laptop.signIn('ann');
    await phone.signIn('ann');
    const before = new Map(laptop.cookies);
    await laptop.send('POST', '/api/signout');
    before.forEach((value, name) => laptop.cookies.set(name, value));
    expect((await laptop.me()).user).toBeNull();
    expect((await phone.me()).user).not.toBeNull();
  });
});

describe('saves', () => {
  let ann: Browser;
  beforeEach(async () => {
    ann = new Browser();
    await ann.signIn('ann');
  });

  it('come back on another device just as they were sent', async () => {
    const text = '{"save":{"name":"Örebro"},"plans":null}';
    expect(await (await ann.put('s-1', 0, text)).json()).toEqual({ version: 1 });
    const phone = new Browser();
    await phone.signIn('ann');
    expect(await phone.saves()).toEqual([
      { id: 's-1', version: 1, updatedAt: NOW, deleted: false },
    ]);
    const response = await phone.send('GET', '/api/saves/s-1');
    expect(await response.text()).toBe(text);
    expect(response.headers.get('X-Save-Version')).toBe('1');
  });

  it('are never overwritten by a device that missed a change', async () => {
    await ann.put('s-1', 0, '{"n":1}');
    await ann.put('s-1', 1, '{"n":2}');
    for (const seen of [0, 1, 7]) {
      const late = await ann.put('s-1', seen, '{"n":"late"}');
      expect(late.status).toBe(409);
      expect(await late.json()).toEqual({ error: 'conflict', version: 2, deleted: false });
    }
    expect((await ann.delete('s-1', 1)).status).toBe(409);
    expect(await (await ann.send('GET', '/api/saves/s-1')).text()).toBe('{"n":2}');
  });

  it('stay deleted for devices that still have them, but can be put back', async () => {
    await ann.put('s-1', 0, '{"n":1}');
    expect(await (await ann.delete('s-1', 1)).json()).toEqual({ version: 2 });
    expect((await ann.send('GET', '/api/saves/s-1')).status).toBe(404);
    expect(await ann.saves()).toMatchObject([{ id: 's-1', version: 2, deleted: true }]);
    expect(await (await ann.put('s-1', 1, '{"n":2}')).json()).toMatchObject({ deleted: true });
    expect((await ann.put('s-1', 2, '{"n":2}')).status).toBe(200);
    expect(await ann.saves()).toMatchObject([{ id: 's-1', version: 3, deleted: false }]);
  });

  it('belong to one account, even with the same id', async () => {
    await ann.put('s-1', 0, '{"of":"ann"}');
    const bob = new Browser();
    await bob.signIn('bob');
    expect(await bob.saves()).toEqual([]);
    expect((await bob.send('GET', '/api/saves/s-1')).status).toBe(404);
    expect((await bob.delete('s-1', 1)).status).toBe(409);
    await bob.put('s-1', 0, '{"of":"bob"}');
    expect(await (await ann.send('GET', '/api/saves/s-1')).text()).toBe('{"of":"ann"}');
  });

  it('are turned away when they are too big', async () => {
    const big = `{"x":"${'x'.repeat(MOST_BYTES_PER_SAVE)}"}`;
    expect(await (await ann.put('s-1', 0, big)).json()).toEqual({ error: 'save-too-big' });
    const wide = `{"x":"${'é'.repeat(MOST_BYTES_PER_SAVE / 2)}"}`;
    expect((await ann.put('s-1', 0, wide)).status).toBe(413);
  });

  it('stop at the room an account has, though the ones there can still change', async () => {
    await ann.put('s-1', 0, '{}');
    await ann.put('s-2', 0, '{}');
    db.sql.prepare("UPDATE saves SET size = ? WHERE id = 's-1'").run(MOST_BYTES_PER_ACCOUNT - 2);
    expect(await (await ann.put('s-3', 0, '{"n":1}')).json()).toEqual({ error: 'account-full' });
    expect((await ann.put('s-1', 1, '{"n":1}')).status).toBe(200);
    expect((await ann.put('s-3', 0, '{"n":1}')).status).toBe(200);
  });

  it('need a version, a save and a proper id', async () => {
    expect((await ann.send('PUT', '/api/saves/s-1', { body: '{}' })).status).toBe(400);
    expect((await ann.put('s-1', 0, 'hello')).status).toBe(400);
    expect((await ann.put('a%20b', 0, '{}')).status).toBe(404);
    expect((await ann.send('POST', '/api/saves/s-1')).status).toBe(405);
  });
});

describe('safety', () => {
  it('needs signing in for anything stored', async () => {
    const browser = new Browser();
    expect((await browser.saves()) ?? null).toBeNull();
    expect((await browser.put('s-1', 0, '{}')).status).toBe(401);
    expect((await browser.send('DELETE', '/api/account')).status).toBe(401);
  });

  it('refuses changes sent from another site', async () => {
    const browser = new Browser();
    await browser.signIn('ann');
    const headers = { Origin: 'https://evil.example' };
    expect((await browser.send('DELETE', '/api/account', { headers })).status).toBe(403);
    expect((await browser.me()).user).not.toBeNull();
  });

  it('deletes an account with everything in it, and leaves the others', async () => {
    const ann = new Browser();
    const bob = new Browser();
    await ann.signIn('ann');
    await bob.signIn('bob');
    await ann.put('s-1', 0, '{}');
    await bob.put('s-1', 0, '{}');
    await ann.send('DELETE', '/api/account');
    for (const table of ['users', 'sessions', 'saves']) {
      expect(db.sql.prepare(`SELECT COUNT(*) AS n FROM ${table}`).get()).toEqual({ n: 1 });
    }
    expect(await bob.saves()).toHaveLength(1);
  });

  it('says it is unavailable when the database refuses, without saying why', async () => {
    const browser = new Browser();
    await browser.signIn('ann');
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
    vi.spyOn(db, 'prepare').mockImplementation(() => {
      throw new Error('D1 daily limit');
    });
    const response = await browser.send('GET', '/api/saves');
    expect(response.status).toBe(503);
    expect(await response.json()).toEqual({ error: 'unavailable' });
  });
});
