import { cookie, randomToken, readCookie, redirect, sha256 } from './http';

/** Signing in with Google: the OpenID Connect code flow, with state and PKCE. */

const LOGIN_COOKIE = '__Host-groundsman-login';
const LOGIN_SECONDS = 10 * 60;
const ISSUERS = ['https://accounts.google.com', 'accounts.google.com'];

export interface GoogleKeys {
  GOOGLE_CLIENT_ID: string;
  GOOGLE_CLIENT_SECRET: string;
}

export interface GoogleAccount {
  googleId: string;
  email: string;
}

export const clearLogin = cookie(LOGIN_COOKIE, '', 0);

const callbackUrl = (request: Request) => `${new URL(request.url).origin}/api/auth/google/callback`;

export async function startLogin(request: Request, keys: GoogleKeys): Promise<Response> {
  const state = randomToken();
  const verifier = randomToken();
  const url = new URL('https://accounts.google.com/o/oauth2/v2/auth');
  url.search = new URLSearchParams({
    client_id: keys.GOOGLE_CLIENT_ID,
    redirect_uri: callbackUrl(request),
    response_type: 'code',
    scope: 'openid email',
    state,
    code_challenge: await sha256(verifier),
    code_challenge_method: 'S256',
    prompt: 'select_account',
  }).toString();
  return redirect(url.toString(), [cookie(LOGIN_COOKIE, `${state}.${verifier}`, LOGIN_SECONDS)]);
}

/** Who came back from Google, or null when the answer can't be trusted. */
export async function finishLogin(
  request: Request,
  keys: GoogleKeys,
  now: number,
): Promise<GoogleAccount | null> {
  const params = new URL(request.url).searchParams;
  const code = params.get('code');
  const [state, verifier] = (readCookie(request, LOGIN_COOKIE) ?? '').split('.');
  if (!code || !state || !verifier || params.get('state') !== state) return null;

  const response = await fetch('https://oauth2.googleapis.com/token', {
    method: 'POST',
    body: new URLSearchParams({
      client_id: keys.GOOGLE_CLIENT_ID,
      client_secret: keys.GOOGLE_CLIENT_SECRET,
      code,
      code_verifier: verifier,
      grant_type: 'authorization_code',
      redirect_uri: callbackUrl(request),
    }),
  });
  if (!response.ok) return null;
  const { id_token: token } = (await response.json()) as { id_token?: string };
  const claims = token ? readClaims(token) : null;
  // The token comes straight from Google over TLS, which stands in for checking its signature.
  if (!claims || !ISSUERS.includes(claims['iss'] as string)) return null;
  if (claims['aud'] !== keys.GOOGLE_CLIENT_ID) return null;
  if (typeof claims['exp'] !== 'number' || claims['exp'] * 1000 < now) return null;
  const { sub, email } = claims;
  if (typeof sub !== 'string' || !sub || typeof email !== 'string') return null;
  return { googleId: sub, email };
}

function readClaims(token: string): Record<string, unknown> | null {
  try {
    const payload = token.split('.')[1].replace(/-/g, '+').replace(/_/g, '/');
    const bytes = Uint8Array.from(atob(payload), (c) => c.charCodeAt(0));
    return JSON.parse(new TextDecoder().decode(bytes));
  } catch {
    return null;
  }
}
