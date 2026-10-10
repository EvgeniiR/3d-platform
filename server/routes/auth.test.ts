import { createHash } from 'node:crypto';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import type { FastifyInstance, LightMyRequestResponse } from 'fastify';

import {
  setOAuthProviders,
  type OAuthProvider,
  type ProviderName,
  type ProviderProfile,
} from '../auth/oauthProviders';
import { collectingMailer, createTestApp, useTestDatabase } from '../testing/harness';

/**
 * Sign-in as a whole, without a single call to the network.
 *
 * A fake provider is put into the provider registry: it hands out a profile by code and, like a
 * real one, refuses to exchange a code a second time. Everything else — routes, cookies, the
 * database — is real here, so what is checked is exactly what our server does around the
 * provider's response: the `state` check, PKCE, session rotation and that the identities of
 * different providers do not merge with each other.
 */

const database = useTestDatabase();

const TEACHER_EMAIL = 'teacher@example.com';

const GOOGLE_TEACHER: ProviderProfile = {
  providerUserId: 'google-1',
  email: TEACHER_EMAIL,
  emailVerified: true,
};

/** Another provider and another person: a different address, nothing to merge with. */
const YANDEX_TEACHER: ProviderProfile = {
  providerUserId: 'yandex-1',
  email: 'another@example.com',
  emailVerified: true,
};

/** The same Google account on a repeated sign-in: the code is one-time, the profile is the same. */
const GOOGLE_TEACHER_AGAIN: ProviderProfile = GOOGLE_TEACHER;

/** The same address as the teacher with a password, but the provider did not verify it. */
const GOOGLE_UNVERIFIED: ProviderProfile = {
  providerUserId: 'google-2',
  email: TEACHER_EMAIL,
  emailVerified: false,
};

/** Yandex with the teacher's address: a check of merging verified with verified. */
const YANDEX_SAME_ADDRESS: ProviderProfile = {
  providerUserId: 'yandex-2',
  email: TEACHER_EMAIL,
  emailVerified: true,
};

function fakeProvider(name: ProviderName, profiles: Record<string, ProviderProfile>): OAuthProvider {
  const used = new Set<string>();
  return {
    name,
    authorizationUrl: ({ state, codeChallenge, redirectUri }) => {
      const url = new URL(`https://provider.test/${name}/authorize`);
      url.searchParams.set('state', state);
      url.searchParams.set('code_challenge', codeChallenge);
      url.searchParams.set('code_challenge_method', 'S256');
      url.searchParams.set('redirect_uri', redirectUri);
      return url.toString();
    },
    fetchProfile: async ({ code, codeVerifier }) => {
      if (codeVerifier.length < 43) throw new Error('PKCE: code_verifier did not reach the exchange');
      // A real provider exchanges a code exactly once: a repeat is a refusal, not a second sign-in.
      if (used.has(code)) throw new Error('the code has already been exchanged');
      used.add(code);
      const profile = profiles[code];
      if (!profile) throw new Error('unknown code');
      return profile;
    },
  };
}

beforeEach(() => {
  // The registry is built once per test: the provider must remember already exchanged codes,
  // while one rebuilt on every call would forget them and let a repeat through.
  const providers: Record<ProviderName, OAuthProvider | null> = {
    google: fakeProvider('google', {
      'code-g': GOOGLE_TEACHER,
      'code-g2': GOOGLE_TEACHER_AGAIN,
      'code-unverified': GOOGLE_UNVERIFIED,
      'code-unverified-again': GOOGLE_UNVERIFIED,
      'code-second-google': { providerUserId: 'google-9', email: 'personal@example.com', emailVerified: true },
    }),
    yandex: fakeProvider('yandex', { 'code-y': YANDEX_TEACHER, 'code-y-same': YANDEX_SAME_ADDRESS }),
  };
  setOAuthProviders({ get: (name) => providers[name] });
});

afterEach(() => {
  setOAuthProviders(null);
});

interface InjectedCookie {
  readonly name: string;
  readonly value: string;
  readonly path?: string;
  readonly maxAge?: number;
  readonly httpOnly?: boolean;
  readonly secure?: boolean;
  readonly sameSite?: string;
  readonly expires?: Date;
}

function cookieMap(response: LightMyRequestResponse): Map<string, InjectedCookie> {
  const map = new Map<string, InjectedCookie>();
  for (const cookie of response.cookies as unknown as InjectedCookie[]) map.set(cookie.name, cookie);
  return map;
}

interface StartedLogin {
  readonly response: LightMyRequestResponse;
  readonly state: string;
  readonly verifier: string;
  readonly cookies: Record<string, string>;
}

async function startLogin(app: FastifyInstance, provider = 'google', query = ''): Promise<StartedLogin> {
  const response = await app.inject({ method: 'GET', url: `/api/auth/${provider}${query}` });
  const jar = cookieMap(response);
  const cookies: Record<string, string> = {};
  for (const [name, cookie] of jar) {
    if (cookie.value !== '') cookies[name] = cookie.value;
  }
  return {
    response,
    state: jar.get('oauth_state')?.value ?? '',
    verifier: jar.get('oauth_verifier')?.value ?? '',
    cookies,
  };
}

/** A full sign-in: the start, the return from the provider, the received session cookie. */
async function signIn(
  app: FastifyInstance,
  options: { provider?: string; code?: string; session?: string } = {},
): Promise<{ response: LightMyRequestResponse; session: string }> {
  const provider = options.provider ?? 'google';
  const started = await startLogin(app, provider);
  const cookies = { ...started.cookies };
  if (options.session) cookies.session = options.session;
  const response = await app.inject({
    method: 'GET',
    url: `/api/auth/${provider}/callback?code=${options.code ?? 'code-g'}&state=${encodeURIComponent(started.state)}`,
    cookies,
  });
  return { response, session: cookieMap(response).get('session')?.value ?? '' };
}

async function countRows(table: 'users' | 'sessions' | 'identities'): Promise<number> {
  const result = await database.db.query<{ n: number }>(`select count(*)::int as n from ${table}`);
  return result.rows[0].n;
}

const SAME_ORIGIN = { origin: 'http://localhost:5173' };

describe('start of sign-in', () => {
  it('leads to the provider and leaves one-time state and PKCE cookies', async () => {
    const app = await createTestApp(database.db);
    const started = await startLogin(app);

    expect(started.response.statusCode).toBe(302);
    const location = new URL(started.response.headers.location as string);
    expect(location.origin).toBe('https://provider.test');
    expect(location.searchParams.get('state')).toBe(started.state);
    expect(location.searchParams.get('redirect_uri')).toBe('http://localhost:5173/api/auth/google/callback');

    // The hash of the verifier goes into the address, while the verifier itself stays in the
    // browser: an intercepted code cannot be exchanged without it.
    const challenge = createHash('sha256').update(started.verifier).digest('base64url');
    expect(location.searchParams.get('code_challenge')).toBe(challenge);
    expect(location.searchParams.get('code_challenge_method')).toBe('S256');
    expect(location.search).not.toContain(started.verifier);
    expect(started.verifier.length).toBeGreaterThanOrEqual(43);

    const jar = cookieMap(started.response);
    for (const name of ['oauth_state', 'oauth_verifier']) {
      const cookie = jar.get(name);
      expect([name, cookie?.httpOnly, cookie?.path, cookie?.maxAge, cookie?.sameSite?.toLowerCase()])
        .toEqual([name, true, '/api/auth', 600, 'lax']);
    }
  });

  it('marks the sign-in cookies Secure when the platform runs over https', async () => {
    const app = await createTestApp(database.db, { config: { publicOrigin: 'https://example.org' } });
    const started = await startLogin(app);
    expect(cookieMap(started.response).get('oauth_state')?.secure).toBe(true);
    expect(new URL(started.response.headers.location as string).searchParams.get('redirect_uri'))
      .toBe('https://example.org/api/auth/google/callback');
  });

  it('rejects an unknown provider and does not start a sign-in', async () => {
    const app = await createTestApp(database.db);
    const response = await app.inject({ method: 'GET', url: '/api/auth/facebook' });
    expect(response.statusCode).toBe(400);
    expect(response.json().error.code).toBe('unknown-provider');
    expect(cookieMap(response).has('oauth_state')).toBe(false);
  });

  it('rejects an unknown provider on the return too', async () => {
    const app = await createTestApp(database.db);
    const response = await app.inject({ method: 'GET', url: '/api/auth/facebook/callback?code=x&state=y' });
    expect(response.statusCode).toBe(400);
    expect(response.json().error.code).toBe('unknown-provider');
  });

  it('remembers a return only to its own path', async () => {
    const app = await createTestApp(database.db);
    const good = await startLogin(app, 'google', '?next=%2Fscenes%2F9e7c');
    expect(good.cookies.oauth_next).toBe('/scenes/9e7c');

    for (const hostile of ['//evil.example', 'https://evil.example/', '/\\evil.example']) {
      const started = await startLogin(app, 'google', `?next=${encodeURIComponent(hostile)}`);
      expect([hostile, started.cookies.oauth_next]).toEqual([hostile, undefined]);
    }
  });
});

describe('return from the provider', () => {
  it('creates an account, sets a session and leads to the platform', async () => {
    const app = await createTestApp(database.db);
    const { response, session } = await signIn(app);

    expect(response.statusCode).toBe(302);
    expect(response.headers.location).toBe('/stereometry/');
    expect(session).not.toBe('');
    expect(await countRows('users')).toBe(1);
    expect(await countRows('identities')).toBe(1);
    expect(await countRows('sessions')).toBe(1);

    const me = await app.inject({ method: 'GET', url: '/api/auth/me', cookies: { session } });
    expect(me.statusCode).toBe(200);
    // The whole profile the platform knows about the signed-in person: the identifier and the provider.
    // The whole profile the platform knows about the signed-in person: the address and the ways to sign in to it.
    expect(me.json()).toEqual({
      uid: expect.any(String),
      email: TEACHER_EMAIL,
      emailVerified: true,
      hasPassword: false,
      providers: ['google'],
    });
  });

  it('returns to the saved path and clears the sign-in cookies on success', async () => {
    const app = await createTestApp(database.db);
    const started = await startLogin(app, 'google', '?next=%2Fscenes%2F9e7c');
    const response = await app.inject({
      method: 'GET',
      url: `/api/auth/google/callback?code=code-g&state=${encodeURIComponent(started.state)}`,
      cookies: started.cookies,
    });

    expect(response.headers.location).toBe('/scenes/9e7c');
    const jar = cookieMap(response);
    for (const name of ['oauth_state', 'oauth_verifier', 'oauth_next']) {
      expect([name, jar.get(name)?.value]).toEqual([name, '']);
    }
  });

  it('rejects a forged state and leaves nothing behind', async () => {
    const app = await createTestApp(database.db);
    const started = await startLogin(app);
    const response = await app.inject({
      method: 'GET',
      url: '/api/auth/google/callback?code=code-g&state=подделка',
      cookies: started.cookies,
    });

    expect(response.statusCode).toBe(302);
    expect(response.headers.location).toBe('/stereometry/?auth=failed');
    expect(cookieMap(response).has('session')).toBe(false);
    expect(await countRows('users')).toBe(0);
    expect(await countRows('sessions')).toBe(0);
    // The cookies of the started sign-in are cleared: repeating the forgery with the same state will not work.
    expect(cookieMap(response).get('oauth_state')?.value).toBe('');
  });

  it('rejects a return without state', async () => {
    const app = await createTestApp(database.db);
    const started = await startLogin(app);
    const response = await app.inject({
      method: 'GET',
      url: '/api/auth/google/callback?code=code-g',
      cookies: started.cookies,
    });
    expect(response.headers.location).toBe('/stereometry/?auth=failed');
    expect(await countRows('sessions')).toBe(0);
  });

  it('rejects a state with no cookie: an expired or foreign link', async () => {
    const app = await createTestApp(database.db);
    const response = await app.inject({
      method: 'GET',
      url: '/api/auth/google/callback?code=code-g&state=что-угодно',
    });
    expect(response.headers.location).toBe('/stereometry/?auth=failed');
    expect(await countRows('sessions')).toBe(0);
  });

  it('answers with the contract code on the state check when asked for JSON', async () => {
    const app = await createTestApp(database.db);
    const started = await startLogin(app);
    const response = await app.inject({
      method: 'GET',
      url: '/api/auth/google/callback?code=code-g&state=подделка',
      cookies: started.cookies,
      headers: { accept: 'application/json' },
    });
    expect(response.statusCode).toBe(400);
    expect(response.json().error.code).toBe('oauth-state');
    expect(await countRows('sessions')).toBe(0);
  });

  it('does not exchange a code a second time', async () => {
    const app = await createTestApp(database.db);
    const started = await startLogin(app);
    const url = `/api/auth/google/callback?code=code-g&state=${encodeURIComponent(started.state)}`;
    const first = await app.inject({ method: 'GET', url, cookies: started.cookies });
    expect(first.headers.location).toBe('/stereometry/');

    // The same address and the same cookies once more: the provider refuses a repeated
    // exchange, and no second session appears.
    const replay = await app.inject({ method: 'GET', url, cookies: started.cookies });
    expect(replay.statusCode).toBe(302);
    expect(replay.headers.location).toBe('/stereometry/?auth=failed');
    expect(cookieMap(replay).has('session')).toBe(false);
    expect(await countRows('sessions')).toBe(1);
    expect(await countRows('users')).toBe(1);
  });

  it('calmly accepts the teacher\'s refusal of consent', async () => {
    const app = await createTestApp(database.db);
    const started = await startLogin(app);
    const response = await app.inject({
      method: 'GET',
      url: `/api/auth/google/callback?error=access_denied&state=${encodeURIComponent(started.state)}`,
      cookies: started.cookies,
    });

    expect(response.statusCode).toBe(302);
    expect(response.headers.location).toBe('/stereometry/?auth=cancelled');
    expect(await countRows('users')).toBe(0);
    expect(await countRows('sessions')).toBe(0);
    expect(cookieMap(response).get('oauth_verifier')?.value).toBe('');
  });

  it('treats any other provider error as a failed sign-in', async () => {
    const app = await createTestApp(database.db);
    const started = await startLogin(app);
    const response = await app.inject({
      method: 'GET',
      url: `/api/auth/google/callback?error=server_error&state=${encodeURIComponent(started.state)}`,
      cookies: started.cookies,
    });
    expect(response.headers.location).toBe('/stereometry/?auth=failed');
    expect(await countRows('sessions')).toBe(0);
  });

  it('does not create a session when the code exchange failed', async () => {
    const app = await createTestApp(database.db);
    const { response, session } = await signIn(app, { code: 'code-которого-нет' });
    expect(response.headers.location).toBe('/stereometry/?auth=failed');
    expect(session).toBe('');
    expect(await countRows('users')).toBe(0);
  });
});

describe('accounts', () => {
  it('different addresses at two providers are two independent accounts', async () => {
    const app = await createTestApp(database.db);
    const google = await signIn(app, { provider: 'google', code: 'code-g' });
    const yandex = await signIn(app, { provider: 'yandex', code: 'code-y' });

    const googleMe = await app.inject({ method: 'GET', url: '/api/auth/me', cookies: { session: google.session } });
    const yandexMe = await app.inject({ method: 'GET', url: '/api/auth/me', cookies: { session: yandex.session } });

    expect(googleMe.json().uid).not.toBe(yandexMe.json().uid);
    expect(await countRows('users')).toBe(2);
    expect(await countRows('identities')).toBe(2);
  });

  it('one verified address at two providers is one account with two ways to sign in', async () => {
    const app = await createTestApp(database.db);
    const google = await signIn(app, { provider: 'google', code: 'code-g' });
    const yandex = await signIn(app, { provider: 'yandex', code: 'code-y-same' });

    const googleMe = await app.inject({ method: 'GET', url: '/api/auth/me', cookies: { session: google.session } });
    const yandexMe = await app.inject({ method: 'GET', url: '/api/auth/me', cookies: { session: yandex.session } });

    // This is what the address became the identity for: the teacher gets into their library by any path.
    expect(yandexMe.json().uid).toBe(googleMe.json().uid);
    expect(yandexMe.json().providers).toEqual(['google', 'yandex']);
    expect(await countRows('users')).toBe(1);
    expect(await countRows('identities')).toBe(2);
  });

  it('a repeated sign-in by the same provider finds the same account', async () => {
    const app = await createTestApp(database.db);
    const first = await signIn(app, { code: 'code-g' });
    const firstMe = await app.inject({ method: 'GET', url: '/api/auth/me', cookies: { session: first.session } });

    const second = await signIn(app, { code: 'code-g2' });
    const secondMe = await app.inject({ method: 'GET', url: '/api/auth/me', cookies: { session: second.session } });

    expect(secondMe.json().uid).toBe(firstMe.json().uid);
    expect(await countRows('users')).toBe(1);
    expect(await countRows('identities')).toBe(1);
    expect(secondMe.json()).toMatchObject({ uid: firstMe.json().uid, providers: ['google'] });
  });

  it('rotates the session on sign-in: a cookie planted in advance stops working', async () => {
    const app = await createTestApp(database.db);
    const first = await signIn(app, { code: 'code-g' });
    expect((await app.inject({ method: 'GET', url: '/api/auth/me', cookies: { session: first.session } })).statusCode)
      .toBe(200);

    // Signing in with an already present cookie is exactly what session fixation uses.
    const second = await signIn(app, { code: 'code-g2', session: first.session });
    expect(second.session).not.toBe('');
    expect(second.session).not.toBe(first.session);
    expect(await countRows('sessions')).toBe(1);

    const withOld = await app.inject({ method: 'GET', url: '/api/auth/me', cookies: { session: first.session } });
    expect(withOld.statusCode).toBe(401);
    const withNew = await app.inject({ method: 'GET', url: '/api/auth/me', cookies: { session: second.session } });
    expect(withNew.statusCode).toBe(200);
  });
});

describe('session state', () => {
  it('answers 401 without a cookie — this is the expected response at startup', async () => {
    const app = await createTestApp(database.db);
    const response = await app.inject({ method: 'GET', url: '/api/auth/me' });
    expect(response.statusCode).toBe(401);
    expect(response.json().error.code).toBe('unauthenticated');
  });

  it('answers 401 for a stale session and removes the dead record', async () => {
    const app = await createTestApp(database.db);
    const user = await database.db.query<{ id: string }>(
      "insert into users (email, email_verified) values ('expired@example.com', true) returning id",
    );
    const token = 'протухший-токен';
    await database.db.query(
      'insert into sessions (token_hash, user_id, expires_at) values ($1, $2, $3)',
      [createHash('sha256').update(token, 'utf8').digest(), user.rows[0].id, new Date(Date.now() - 1000)],
    );

    const response = await app.inject({ method: 'GET', url: '/api/auth/me', cookies: { session: token } });
    expect(response.statusCode).toBe(401);
    expect(response.json().error.code).toBe('unauthenticated');
    expect(await countRows('sessions')).toBe(0);
  });

  it('answers 401 for an unknown token', async () => {
    const app = await createTestApp(database.db);
    const response = await app.inject({ method: 'GET', url: '/api/auth/me', cookies: { session: 'нет-такого' } });
    expect(response.statusCode).toBe(401);
  });
});

describe('sign-out', () => {
  it('clears the cookie and deletes the session record', async () => {
    const app = await createTestApp(database.db);
    const { session } = await signIn(app);

    const response = await app.inject({
      method: 'POST',
      url: '/api/auth/logout',
      cookies: { session },
      headers: SAME_ORIGIN,
    });

    expect(response.statusCode).toBe(204);
    expect(response.body).toBe('');
    expect(cookieMap(response).get('session')?.value).toBe('');
    expect(await countRows('sessions')).toBe(0);
    expect((await app.inject({ method: 'GET', url: '/api/auth/me', cookies: { session } })).statusCode).toBe(401);
    // Sign-out does not touch the account: the teacher's local data survives signing out and in.
    expect(await countRows('users')).toBe(1);
  });

  it('is idempotent: without a cookie and with an invalid one still 204', async () => {
    const app = await createTestApp(database.db);
    const withoutCookie = await app.inject({ method: 'POST', url: '/api/auth/logout', headers: SAME_ORIGIN });
    expect(withoutCookie.statusCode).toBe(204);

    const withDeadCookie = await app.inject({
      method: 'POST',
      url: '/api/auth/logout',
      cookies: { session: 'нет-такого' },
      headers: SAME_ORIGIN,
    });
    expect(withDeadCookie.statusCode).toBe(204);
  });

  /**
   * The origin check stands as an application hook on all mutating methods
   * (`server/requestOrigin.ts`), and the return from the provider must survive it: it is a
   * `GET`, a navigation made by the provider itself — it has neither the platform's `Origin`
   * nor `Sec-Fetch-Site: same-origin` and cannot have them.
   */
  it('completes a sign-in by the provider return without a single origin header', async () => {
    const app = await createTestApp(database.db);
    const started = await startLogin(app);
    const response = await app.inject({
      method: 'GET',
      url: `/api/auth/google/callback?code=code-g&state=${encodeURIComponent(started.state)}`,
      cookies: started.cookies,
      // There are deliberately no origin headers: that is how this request comes from a browser.
      headers: { 'sec-fetch-site': 'cross-site' },
    });

    expect(response.statusCode).toBe(302);
    expect(cookieMap(response).get('session')?.value).toBeTruthy();
    expect(await countRows('sessions')).toBe(1);
  });

  it('accepts sign-out by Sec-Fetch-Site and rejects a request from a foreign page', async () => {
    const app = await createTestApp(database.db);
    const { session } = await signIn(app);

    const foreign = await app.inject({
      method: 'POST',
      url: '/api/auth/logout',
      cookies: { session },
      headers: { origin: 'https://evil.example' },
    });
    expect(foreign.statusCode).toBe(403);
    expect(foreign.json().error.code).toBe('forbidden-origin');
    expect(await countRows('sessions')).toBe(1);

    const own = await app.inject({
      method: 'POST',
      url: '/api/auth/logout',
      cookies: { session },
      headers: { 'sec-fetch-site': 'same-origin' },
    });
    expect(own.statusCode).toBe(204);
    expect(await countRows('sessions')).toBe(0);
  });
});

describe('unconfigured provider', () => {
  it('answers with a refusal per the contract, not an internal error', async () => {
    // A registry without a single configured provider — a platform where only a password was set up.
    setOAuthProviders({ get: () => null });
    const app = await createTestApp(database.db);
    const response = await app.inject({ method: 'GET', url: '/api/auth/yandex' });

    // A provider not set up in the environment is a predictable state of the deployment:
    // there is no way to sign in here, nothing to retry, the internal failure counter does not move.
    expect(response.statusCode).toBe(400);
    expect(response.json().error.code).toBe('unknown-provider');
    expect(response.json().error.message).toContain('Яндекс ID');
    expect(cookieMap(response).has('oauth_state')).toBe(false);
  });

  it('does not crash without environment variables but names them in the log', async () => {
    // The real registry, built from the environment: there are no provider variables in tests.
    setOAuthProviders(null);
    const logged: string[] = [];
    const app = await createTestApp(database.db, {
      logger: { level: 'warn', stream: { write: (line: string) => void logged.push(line) } },
    });

    const response = await app.inject({ method: 'GET', url: '/api/auth/google' });
    expect(response.statusCode).toBe(400);
    expect(response.json().error.code).toBe('unknown-provider');
    // The names of the server's variables do not go outward — only into the log for the administrator.
    expect(response.body).not.toContain('OAUTH_GOOGLE_CLIENT_ID');
    expect(logged.join('\n')).toContain('OAUTH_GOOGLE_CLIENT_ID');
    expect(logged.join('\n')).toContain('OAUTH_GOOGLE_CLIENT_SECRET');
  });

  it('brings up a provider from the environment variables and leads to its consent page', async () => {
    process.env.OAUTH_GOOGLE_CLIENT_ID = 'client-id-из-окружения';
    process.env.OAUTH_GOOGLE_CLIENT_SECRET = 'секрет-который-не-уходит-в-браузер';
    setOAuthProviders(null);
    try {
      const app = await createTestApp(database.db);
      const started = await startLogin(app);

      const location = new URL(started.response.headers.location as string);
      expect(location.origin + location.pathname).toBe('https://accounts.google.com/o/oauth2/v2/auth');
      expect(location.searchParams.get('client_id')).toBe('client-id-из-окружения');
      expect(location.searchParams.get('response_type')).toBe('code');
      expect(location.searchParams.get('code_challenge_method')).toBe('S256');
      expect(location.searchParams.get('state')).toBe(started.state);
      // The application secret lives only on the server: it is not in the consent address.
      expect(started.response.headers.location).not.toContain('секрет-который-не-уходит-в-браузер');
    } finally {
      delete process.env.OAUTH_GOOGLE_CLIENT_ID;
      delete process.env.OAUTH_GOOGLE_CLIENT_SECRET;
    }
  });
});

/**
 * Password sign-in as a whole: creating an account, confirming the address, signing in, recovery.
 *
 * Letters are collected in memory — not for isolation from the network (there is none in the
 * run anyway), but because the link from the letter is the only way to get the token: it goes
 * outward nowhere else, and the test goes by the same path as the teacher.
 */
describe('password sign-in', () => {
  const PASSWORD = 'сорок два кузнечика';
  const EMAIL = 'ivanova@example.com';

  async function appWithMail(): Promise<{ app: FastifyInstance; mail: ReturnType<typeof collectingMailer> }> {
    const mail = collectingMailer();
    return { app: await createTestApp(database.db, { mailer: mail }), mail };
  }

  function post(app: FastifyInstance, url: string, payload: unknown): Promise<LightMyRequestResponse> {
    return app.inject({ method: 'POST', url, payload: payload as object, headers: SAME_ORIGIN });
  }

  /** The token from the last letter: it comes only in the link and nowhere else. */
  function tokenFrom(mail: ReturnType<typeof collectingMailer>, email = EMAIL): string {
    return decodeURIComponent((mail.linkTo(email) ?? '').split('#reset=')[1] ?? '');
  }

  /** Creating an account as a whole: the address, the letter, the password by the link. Returns the session. */
  async function register(
    app: FastifyInstance,
    mail: ReturnType<typeof collectingMailer>,
    email = EMAIL,
    password = PASSWORD,
  ): Promise<string> {
    await post(app, '/api/auth/send-link', { email });
    const done = await post(app, '/api/auth/reset', { token: tokenFrom(mail, email), password });
    return cookieMap(done).get('session')?.value ?? '';
  }

  it('creates an account by an address, and the password is set by the link from the letter', async () => {
    const { app, mail } = await appWithMail();

    await post(app, '/api/auth/send-link', { email: EMAIL });
    expect(mail.lastTo(EMAIL)?.subject).toBe('MathPlatform · Стереометрия: задайте пароль');
    // Until the link is followed the account exists, but one cannot sign in with it by any means.
    expect((await post(app, '/api/auth/login', { email: EMAIL, password: PASSWORD })).statusCode).toBe(401);

    const done = await post(app, '/api/auth/reset', { token: tokenFrom(mail), password: PASSWORD });
    expect(done.statusCode).toBe(204);

    const session = cookieMap(done).get('session')?.value ?? '';
    const me = await app.inject({ method: 'GET', url: '/api/auth/me', cookies: { session } });
    expect(me.json()).toEqual({
      uid: expect.any(String),
      email: EMAIL,
      emailVerified: true,
      hasPassword: true,
      providers: [],
    });
  });

  it('answers the same for a taken address, creates no second account and does not touch the password', async () => {
    const { app, mail } = await appWithMail();
    await register(app, mail);

    const second = await post(app, '/api/auth/send-link', { email: EMAIL });
    // The answer is indistinguishable from what a new address gets: otherwise the form shows
    // whether there is such an account here. The only difference is the subject of the letter, which the mailbox owner sees.
    expect(second.statusCode).toBe(204);
    expect(mail.lastTo(EMAIL)?.subject).toBe('MathPlatform · Стереометрия: восстановление доступа');
    expect(await countRows('users')).toBe(1);
    // Until the new link is followed, the previous password works.
    expect((await post(app, '/api/auth/login', { email: EMAIL, password: PASSWORD })).statusCode).toBe(204);
  });

  it('a wrong password and a nonexistent address answer the same', async () => {
    const { app, mail } = await appWithMail();
    await register(app, mail);

    const wrongPassword = await post(app, '/api/auth/login', { email: EMAIL, password: 'не тот пароль совсем' });
    const noAccount = await post(app, '/api/auth/login', { email: 'никого@example.com', password: PASSWORD });

    expect(wrongPassword.statusCode).toBe(401);
    expect(noAccount.statusCode).toBe(401);
    expect(wrongPassword.json()).toEqual(noAccount.json());
  });

  it('rejects a malformed address before any sending, and a short password at setting', async () => {
    const { app, mail } = await appWithMail();

    expect((await post(app, '/api/auth/send-link', { email: 'не адрес' })).json().error.code).toBe('bad-email');
    expect(mail.letters).toHaveLength(0);
    expect(await countRows('users')).toBe(0);

    await post(app, '/api/auth/send-link', { email: EMAIL });
    const token = tokenFrom(mail);
    expect((await post(app, '/api/auth/reset', { token, password: 'слово' })).json().error.code)
      .toBe('weak-password');
    // The link did not burn from a failed attempt: the password is checked before the token is consumed.
    expect((await post(app, '/api/auth/reset', { token, password: PASSWORD })).statusCode).toBe(204);
  });

  it('recovery: a letter, a new password and the death of all previous sessions', async () => {
    const { app, mail } = await appWithMail();
    const oldSession = await register(app, mail);

    await post(app, '/api/auth/send-link', { email: EMAIL });
    expect(mail.lastTo(EMAIL)?.subject).toBe('MathPlatform · Стереометрия: восстановление доступа');
    const token = tokenFrom(mail);

    const reset = await post(app, '/api/auth/reset', { token, password: 'новый длинный пароль' });
    expect(reset.statusCode).toBe(204);

    // The previous session is dead: a password is recovered exactly when a stranger got into the account.
    expect((await app.inject({ method: 'GET', url: '/api/auth/me', cookies: { session: oldSession } })).statusCode)
      .toBe(401);
    // A new one is issued at once, a repeated sign-in is not needed.
    expect(cookieMap(reset).get('session')?.value).toBeTruthy();
    expect((await post(app, '/api/auth/login', { email: EMAIL, password: 'новый длинный пароль' })).statusCode).toBe(204);
    expect((await post(app, '/api/auth/login', { email: EMAIL, password: PASSWORD })).statusCode).toBe(401);
  });

  it('for an unfamiliar address creates an account and sends the same link — no difference from outside', async () => {
    const { app, mail } = await appWithMail();
    const response = await post(app, '/api/auth/send-link', { email: 'никого@example.com' });
    expect(response.statusCode).toBe(204);
    expect(mail.lastTo('никого@example.com')?.subject).toBe('MathPlatform · Стереометрия: задайте пароль');
    // One cannot sign in with this account until the link is followed: it has no password.
    expect((await post(app, '/api/auth/login', { email: 'никого@example.com', password: PASSWORD })).statusCode)
      .toBe(401);
  });

  it('the recovery link is one-time', async () => {
    const { app, mail } = await appWithMail();
    await register(app, mail);
    await post(app, '/api/auth/send-link', { email: EMAIL });
    const token = tokenFrom(mail);

    expect((await post(app, '/api/auth/reset', { token, password: 'первый новый пароль' })).statusCode).toBe(204);
    expect((await post(app, '/api/auth/reset', { token, password: 'второй новый пароль' })).json().error.code)
      .toBe('reset-token');
  });

  it('changing the password from inside a session requires the previous one', async () => {
    const { app, mail } = await appWithMail();
    const session = await register(app, mail);

    const wrong = await app.inject({
      method: 'POST',
      url: '/api/auth/password',
      payload: { current: 'не тот пароль совсем', next: 'какой-то новый пароль' },
      headers: SAME_ORIGIN,
      cookies: { session },
    });
    expect(wrong.statusCode).toBe(403);

    const right = await app.inject({
      method: 'POST',
      url: '/api/auth/password',
      payload: { current: PASSWORD, next: 'какой-то новый пароль' },
      headers: SAME_ORIGIN,
      cookies: { session },
    });
    expect(right.statusCode).toBe(204);
    // The work is not interrupted: a new cookie is issued in exchange right away. And the
    // previous token is dead — a password is changed exactly when the session leaked to someone else's computer.
    const renewed = cookieMap(right).get('session')?.value ?? '';
    expect(renewed).not.toBe(session);
    expect((await app.inject({ method: 'GET', url: '/api/auth/me', cookies: { session: renewed } })).statusCode)
      .toBe(200);
    expect((await app.inject({ method: 'GET', url: '/api/auth/me', cookies: { session } })).statusCode).toBe(401);
  });
});

/**
 * Registration with a password: the typed password waits in the token and takes effect only in
 * the browser that submitted the form (D-029, D-065).
 */
describe('registration', () => {
  const PASSWORD = 'сорок два кузнечика';
  const EMAIL = 'novikova@example.com';
  const CONFIRM_SUBJECT = 'MathPlatform · Стереометрия: подтвердите адрес';
  const EXISTS_SUBJECT = 'MathPlatform · Стереометрия: аккаунт уже существует';

  async function appWithMail(): Promise<{ app: FastifyInstance; mail: ReturnType<typeof collectingMailer> }> {
    const mail = collectingMailer();
    return { app: await createTestApp(database.db, { mailer: mail }), mail };
  }

  function post(
    app: FastifyInstance,
    url: string,
    payload: unknown,
    cookies: Record<string, string> = {},
    headers: Record<string, string> = {},
  ): Promise<LightMyRequestResponse> {
    return app.inject({ method: 'POST', url, payload: payload as object, headers: { ...SAME_ORIGIN, ...headers }, cookies });
  }

  function tokenFrom(mail: ReturnType<typeof collectingMailer>, marker: '#confirm=' | '#reset=', email = EMAIL): string {
    return decodeURIComponent((mail.linkTo(email) ?? '').split(marker)[1] ?? '');
  }

  function bindingOf(response: LightMyRequestResponse): string {
    return cookieMap(response).get('register_binding')?.value ?? '';
  }

  async function pendingRows(): Promise<number> {
    const result = await database.db.query<{ n: number }>(
      'select count(*)::int as n from email_tokens where pending_password_hash is not null',
    );
    return result.rows[0].n;
  }

  it('sends a confirmation letter, sets the browser binding and leaves the account without a password', async () => {
    const { app, mail } = await appWithMail();

    const response = await post(app, '/api/auth/register', { email: EMAIL, password: PASSWORD });
    expect(response.statusCode).toBe(204);
    expect(mail.lastTo(EMAIL)?.subject).toBe(CONFIRM_SUBJECT);
    expect(mail.linkTo(EMAIL)).toContain('#confirm=');

    const binding = cookieMap(response).get('register_binding');
    expect(binding).toMatchObject({ httpOnly: true, sameSite: 'Lax', path: '/api/auth', maxAge: 3600 });
    expect(binding?.value.length).toBeGreaterThanOrEqual(43);

    // Until the link is opened the typed password works nowhere, and the account row holds no hash.
    expect((await post(app, '/api/auth/login', { email: EMAIL, password: PASSWORD })).statusCode).toBe(401);
    const stored = await database.db.query<{ password_hash: string | null; email_verified: boolean }>(
      'select password_hash, email_verified from users',
    );
    expect(stored.rows).toEqual([{ password_hash: null, email_verified: false }]);
  });

  it('English requests get the English confirmation letter with the language in the link', async () => {
    const { app, mail } = await appWithMail();
    await post(app, '/api/auth/register', { email: EMAIL, password: PASSWORD }, {}, { 'accept-language': 'en' });
    expect(mail.lastTo(EMAIL)?.subject).toBe('MathPlatform · Solid geometry: confirm your email address');
    expect(mail.linkTo(EMAIL)).toContain('?lang=en#confirm=');
  });

  it('the link in the same browser verifies the address and signs in with the typed password', async () => {
    const { app, mail } = await appWithMail();
    const registered = await post(app, '/api/auth/register', { email: EMAIL, password: PASSWORD });
    const token = tokenFrom(mail, '#confirm=');

    const confirmed = await post(app, '/api/auth/confirm', { token }, { register_binding: bindingOf(registered) });
    expect(confirmed.statusCode).toBe(204);
    const session = cookieMap(confirmed).get('session')?.value ?? '';
    expect(session).toBeTruthy();
    // The binding is spent with the token.
    expect(cookieMap(confirmed).get('register_binding')?.value).toBe('');

    const me = await app.inject({ method: 'GET', url: '/api/auth/me', cookies: { session } });
    expect(me.json()).toMatchObject({ email: EMAIL, emailVerified: true, hasPassword: true });
    expect((await post(app, '/api/auth/login', { email: EMAIL, password: PASSWORD })).statusCode).toBe(204);
    expect(await pendingRows()).toBe(0);
  });

  it('the confirmation link is one-time', async () => {
    const { app, mail } = await appWithMail();
    const registered = await post(app, '/api/auth/register', { email: EMAIL, password: PASSWORD });
    const token = tokenFrom(mail, '#confirm=');
    const cookies = { register_binding: bindingOf(registered) };

    expect((await post(app, '/api/auth/confirm', { token }, cookies)).statusCode).toBe(204);
    const again = await post(app, '/api/auth/confirm', { token }, cookies);
    expect(again.statusCode).toBe(400);
    expect(again.json().error.code).toBe('reset-token');
  });

  it('rejects an unknown token and a request without one', async () => {
    const { app } = await appWithMail();
    for (const payload of [{ token: 'unknown' }, {}, { token: 7 }]) {
      const response = await post(app, '/api/auth/confirm', payload, { register_binding: 'whatever' });
      expect([response.statusCode, response.json().error.code]).toEqual([400, 'reset-token']);
    }
  });

  it('opened elsewhere it keeps the token and the typed password is never applied; a password set by the link wins', async () => {
    const { app, mail } = await appWithMail();
    await post(app, '/api/auth/register', { email: EMAIL, password: PASSWORD });
    const token = tokenFrom(mail, '#confirm=');

    // Another browser: no cookie at all, and a cookie that does not match.
    for (const cookies of [{}, { register_binding: 'a-secret-of-some-other-browser' }] as Record<string, string>[]) {
      const elsewhere = await post(app, '/api/auth/confirm', { token }, cookies);
      expect([elsewhere.statusCode, elsewhere.json().error.code]).toEqual([409, 'confirm-elsewhere']);
      expect(cookieMap(elsewhere).get('session')).toBeUndefined();
    }
    // Nothing was consumed or applied.
    expect(await pendingRows()).toBe(1);
    expect((await post(app, '/api/auth/login', { email: EMAIL, password: PASSWORD })).statusCode).toBe(401);

    // The mailbox owner sets their own password by the same token.
    const reset = await post(app, '/api/auth/reset', { token, password: 'пароль владельца ящика' });
    expect(reset.statusCode).toBe(204);
    expect(await pendingRows()).toBe(0);
    expect((await post(app, '/api/auth/login', { email: EMAIL, password: 'пароль владельца ящика' })).statusCode).toBe(204);
    expect((await post(app, '/api/auth/login', { email: EMAIL, password: PASSWORD })).statusCode).toBe(401);
  });

  it('an address that is already verified: same answer, no pending password, a letter that offers recovery', async () => {
    const { app, mail } = await appWithMail();
    const fresh = await post(app, '/api/auth/register', { email: 'fresh@example.com', password: PASSWORD });

    // An account with a password and a verified address.
    await post(app, '/api/auth/send-link', { email: EMAIL });
    await post(app, '/api/auth/reset', { token: tokenFrom(mail, '#reset='), password: 'прежний пароль хозяина' });

    const again = await post(app, '/api/auth/register', { email: EMAIL, password: PASSWORD });
    expect(mail.lastTo(EMAIL)?.subject).toBe(EXISTS_SUBJECT);
    expect(mail.linkTo(EMAIL)).toContain('#reset=');

    // The response for an existing address is indistinguishable from that for a new one.
    expect(again.statusCode).toBe(fresh.statusCode);
    expect(again.body).toBe(fresh.body);
    const shape = (response: LightMyRequestResponse) => {
      const cookie = cookieMap(response).get('register_binding');
      return [cookie?.httpOnly, cookie?.sameSite, cookie?.path, cookie?.maxAge, cookie?.value.length];
    };
    expect(shape(again)).toEqual(shape(fresh));

    // The typed password is nowhere: not applied and not stored. Only the unverified fresh
    // address keeps a pending hash.
    expect((await post(app, '/api/auth/login', { email: EMAIL, password: PASSWORD })).statusCode).toBe(401);
    expect((await post(app, '/api/auth/login', { email: EMAIL, password: 'прежний пароль хозяина' })).statusCode).toBe(204);
    expect(await pendingRows()).toBe(1);

    // Even with the cookie it came with, the letter's token does not confirm anything.
    const token = tokenFrom(mail, '#reset=');
    const confirm = await post(app, '/api/auth/confirm', { token }, { register_binding: bindingOf(again) });
    expect([confirm.statusCode, confirm.json().error.code]).toEqual([409, 'confirm-elsewhere']);
    expect((await post(app, '/api/auth/login', { email: EMAIL, password: PASSWORD })).statusCode).toBe(401);
  });

  it('an address held by an unverified account is registered again with a new token', async () => {
    const { app, mail } = await appWithMail();
    const first = await post(app, '/api/auth/register', { email: EMAIL, password: 'первый пароль' });
    const firstToken = tokenFrom(mail, '#confirm=');
    const second = await post(app, '/api/auth/register', { email: EMAIL, password: PASSWORD });
    const secondToken = tokenFrom(mail, '#confirm=');

    expect(await countRows('users')).toBe(1);
    // Issuing a token replaces the earlier one.
    expect((await post(app, '/api/auth/confirm', { token: firstToken }, { register_binding: bindingOf(first) })).statusCode)
      .toBe(400);
    expect((await post(app, '/api/auth/confirm', { token: secondToken }, { register_binding: bindingOf(second) })).statusCode)
      .toBe(204);
    expect((await post(app, '/api/auth/login', { email: EMAIL, password: PASSWORD })).statusCode).toBe(204);
  });

  it('the pending password is not applied if the address became verified in the meantime', async () => {
    const { app, mail } = await appWithMail();
    const registered = await post(app, '/api/auth/register', { email: TEACHER_EMAIL, password: PASSWORD });
    const token = tokenFrom(mail, '#confirm=', TEACHER_EMAIL);

    // The real owner signs in with a provider that verified the address and takes it over.
    expect((await signIn(app)).session).toBeTruthy();

    const confirm = await post(app, '/api/auth/confirm', { token }, { register_binding: bindingOf(registered) });
    expect([confirm.statusCode, confirm.json().error.code]).toEqual([409, 'confirm-elsewhere']);
    expect((await post(app, '/api/auth/login', { email: TEACHER_EMAIL, password: PASSWORD })).statusCode).toBe(401);
  });

  it('checks the address and the length of the password before any account or letter', async () => {
    const { app, mail } = await appWithMail();

    expect((await post(app, '/api/auth/register', { email: 'не адрес', password: PASSWORD })).json().error.code)
      .toBe('bad-email');
    const short = await post(app, '/api/auth/register', { email: EMAIL, password: 'пять5' });
    expect([short.statusCode, short.json().error.code]).toEqual([400, 'weak-password']);
    expect(short.json().error.message).toBe('Пароль должен быть не короче 6 символов.');
    const english = await post(app, '/api/auth/register', { email: EMAIL, password: 'пять5' }, {}, { 'accept-language': 'en' });
    expect(english.json().error.message).toBe('Use a password of 6 to 200 characters.');
    expect(mail.letters).toHaveLength(0);
    expect(await countRows('users')).toBe(0);

    // Six characters of any kind are enough.
    expect((await post(app, '/api/auth/register', { email: EMAIL, password: 'шесть6' })).statusCode).toBe(204);
  });

  it('sign-in never checks the strength: an old long password works and a short wrong one is just wrong', async () => {
    const { app, mail } = await appWithMail();
    await post(app, '/api/auth/send-link', { email: EMAIL });
    await post(app, '/api/auth/reset', { token: tokenFrom(mail, '#reset='), password: 'старый пароль из десяти и более знаков' });

    expect((await post(app, '/api/auth/login', { email: EMAIL, password: 'старый пароль из десяти и более знаков' })).statusCode)
      .toBe(204);
    expect((await post(app, '/api/auth/login', { email: EMAIL, password: 'ab' })).statusCode).toBe(401);
  });

  it('registration and confirmation are under the common ceiling', async () => {
    const { app } = await appWithMail();
    const codes: number[] = [];
    // A weak password is refused before `scrypt`, so many requests fit into an ordinary test; the
    // ceiling counts them all the same, since it stands before the body is read.
    for (let i = 0; i < 59; i += 1) {
      codes.push((await post(app, '/api/auth/register', { email: `teacher-${i}@example.com`, password: 'x' })).statusCode);
    }
    expect(new Set(codes)).toEqual(new Set([400]));
    // The 60th still passes, the 61st meets the ceiling — counted over both paths together.
    expect((await post(app, '/api/auth/confirm', { token: 'unknown' })).statusCode).toBe(400);
    const refused = await post(app, '/api/auth/confirm', { token: 'unknown' });
    expect([refused.statusCode, refused.json().error.code]).toEqual([429, 'rate-limited']);
    expect(refused.json().error.message).toBe('Слишком много попыток входа. Попробуйте через несколько минут.');
  });
});

describe('password and providers together', () => {
  const PASSWORD = 'сорок два кузнечика';

  /** An account with a verified address and a password: the address, the letter, the password by the link. */
  async function registerWithLetter(
    app: FastifyInstance,
    mail: ReturnType<typeof collectingMailer>,
    email: string,
    password: string,
  ): Promise<void> {
    await app.inject({ method: 'POST', url: '/api/auth/send-link', headers: SAME_ORIGIN, payload: { email } });
    const token = decodeURIComponent((mail.linkTo(email) ?? '').split('#reset=')[1] ?? '');
    await app.inject({
      method: 'POST', url: '/api/auth/reset', headers: SAME_ORIGIN, payload: { token, password },
    });
  }

  it('signing in by a provider leads to the account with the same verified address', async () => {
    const mail = collectingMailer();
    const app = await createTestApp(database.db, { mailer: mail });

    await registerWithLetter(app, mail, TEACHER_EMAIL, PASSWORD);

    const google = await signIn(app, { code: 'code-g' });
    const me = await app.inject({ method: 'GET', url: '/api/auth/me', cookies: { session: google.session } });

    expect(await countRows('users')).toBe(1);
    expect(me.json()).toMatchObject({ email: TEACHER_EMAIL, hasPassword: true, providers: ['google'] });
  });

  it('the address is taken by whoever proved ownership: the password on an unverified address is reset', async () => {
    const mail = collectingMailer();
    const app = await createTestApp(database.db, { mailer: mail });

    // Someone created an account on another person's address — and did not see the letter
    // further, so could not set a password: the record hangs with no way to sign in.
    await app.inject({
      method: 'POST', url: '/api/auth/send-link', headers: SAME_ORIGIN, payload: { email: TEACHER_EMAIL },
    });

    // The real owner signs in through Google, which verified the address.
    const google = await signIn(app, { code: 'code-g' });
    const me = await app.inject({ method: 'GET', url: '/api/auth/me', cookies: { session: google.session } });

    expect(await countRows('users')).toBe(1);
    expect(me.json()).toMatchObject({ email: TEACHER_EMAIL, emailVerified: true, hasPassword: false });
    // The other person's password ceased to exist together with the attempt to take the address.
    const login = await app.inject({
      method: 'POST', url: '/api/auth/login', headers: SAME_ORIGIN,
      payload: { email: TEACHER_EMAIL, password: PASSWORD },
    });
    expect(login.statusCode).toBe(401);
  });

  it('a provider with an unverified address does not enter someone else\'s account', async () => {
    const mail = collectingMailer();
    const app = await createTestApp(database.db, { mailer: mail });

    await registerWithLetter(app, mail, TEACHER_EMAIL, PASSWORD);

    // Google did not vouch for the address — so it cannot be merged with someone else's account.
    const attempt = await signIn(app, { code: 'code-unverified' });
    expect(attempt.session).toBe('');
    expect(attempt.response.headers.location).toBe('/stereometry/?auth=failed');
    expect(await countRows('users')).toBe(1);
    expect(await countRows('identities')).toBe(0);
  });
});

/**
 * The extension of the session cookie must not argue with its change.
 *
 * The `onSend` hook sends the extended cookie if the session has not been refreshed for a long
 * time. A handler that issued a new session in the same request must clear this flag:
 * otherwise the response contains two `Set-Cookie`s, and the browser applies the last one —
 * with a token just deleted from the database.
 */
describe('cookie extension and session change', () => {
  const PASSWORD = 'сорок два кузнечика';
  const EMAIL = 'renewal@example.com';

  /** Ages the session: the extension fires when more than a day remains until the end of the term. */
  async function ageSession(session: string): Promise<void> {
    const { createHash } = await import('node:crypto');
    await database.db.query(
      'update sessions set expires_at = $2 where token_hash = $1',
      [createHash('sha256').update(session, 'utf8').digest(), new Date(Date.now() + 20 * 24 * 60 * 60 * 1000)],
    );
  }

  it('after a password change gives exactly one cookie, and it works', async () => {
    const mail = collectingMailer();
    const app = await createTestApp(database.db, { mailer: mail });

    await app.inject({ method: 'POST', url: '/api/auth/send-link', headers: SAME_ORIGIN, payload: { email: EMAIL } });
    const token = decodeURIComponent((mail.linkTo(EMAIL) ?? '').split('#reset=')[1] ?? '');
    const started = await app.inject({
      method: 'POST', url: '/api/auth/reset', headers: SAME_ORIGIN, payload: { token, password: PASSWORD },
    });
    const session = cookieMap(started).get('session')?.value ?? '';
    await ageSession(session);

    const changed = await app.inject({
      method: 'POST',
      url: '/api/auth/password',
      headers: SAME_ORIGIN,
      cookies: { session },
      payload: { current: PASSWORD, next: 'ещё один длинный пароль' },
    });

    const issued = (changed.cookies as unknown as { name: string; value: string }[])
      .filter((cookie) => cookie.name === 'session');
    expect(issued).toHaveLength(1);
    expect((await app.inject({ method: 'GET', url: '/api/auth/me', cookies: { session: issued[0].value } })).statusCode)
      .toBe(200);
  });

  it('sign-out does not return an extended cookie of a dead session', async () => {
    const mail = collectingMailer();
    const app = await createTestApp(database.db, { mailer: mail });

    await app.inject({ method: 'POST', url: '/api/auth/send-link', headers: SAME_ORIGIN, payload: { email: EMAIL } });
    const token = decodeURIComponent((mail.linkTo(EMAIL) ?? '').split('#reset=')[1] ?? '');
    const started = await app.inject({
      method: 'POST', url: '/api/auth/reset', headers: SAME_ORIGIN, payload: { token, password: PASSWORD },
    });
    const session = cookieMap(started).get('session')?.value ?? '';
    await ageSession(session);

    const out = await app.inject({ method: 'POST', url: '/api/auth/logout', headers: SAME_ORIGIN, cookies: { session } });
    expect(out.statusCode).toBe(204);
    expect((await app.inject({ method: 'GET', url: '/api/auth/me', cookies: { session } })).statusCode).toBe(401);
    for (const cookie of out.cookies as unknown as { name: string; value: string }[]) {
      if (cookie.name === 'session') expect(cookie.value).toBe('');
    }
  });
});

/**
 * Rate limits on sign-in: two different ones, and each closes what the other does not.
 */
describe('sign-in attempt limits', () => {
  it('guessing one account is cut off while a neighbor on the shared network keeps working', async () => {
    const app = await createTestApp(database.db);
    const attempt = (email: string): Promise<LightMyRequestResponse> => app.inject({
      method: 'POST', url: '/api/auth/login', headers: SAME_ORIGIN,
      payload: { email, password: 'какой-то неверный пароль' },
    });

    const codes: number[] = [];
    for (let i = 0; i < 12; i += 1) codes.push((await attempt('one@example.com')).statusCode);
    expect(codes.slice(0, 10).every((code) => code === 401)).toBe(true);
    expect(codes.slice(10)).toEqual([429, 429]);

    // The same request address, another account: a whole classroom sits behind a school NAT,
    // and one teacher's misses must not close sign-in to the rest.
    expect((await attempt('two@example.com')).statusCode).toBe(401);
  });

  it('the common ceiling by request address stops guessing across a list of other people\'s addresses', async () => {
    const app = await createTestApp(database.db);
    const codes: number[] = [];
    // Each time a new address — the per-account limit does not see such guessing by construction.
    // It is checked on `/forgot`: it is under the same ceiling but does not compute `scrypt`, so
    // six dozen requests fit into an ordinary test, not into a minute of waiting.
    for (let i = 0; i < 62; i += 1) {
      const response = await app.inject({
        method: 'POST', url: '/api/auth/send-link', headers: SAME_ORIGIN,
        payload: { email: `teacher-${i}@example.com` },
      });
      codes.push(response.statusCode);
    }
    expect(codes.slice(0, 60).every((code) => code === 204)).toBe(true);
    expect(codes.slice(60)).toEqual([429, 429]);
  });
});

/**
 * Adding a way to sign in from inside a session.
 *
 * Without this path a teacher whose provider does not verify the address lost the provider's
 * button forever: the address is taken by their own account, there is no link, merging on an
 * unverified address is forbidden — and every attempt would end with "signing in this way did not work".
 */
describe('linking a provider to one\'s own account', () => {
  const PASSWORD = 'сорок два кузнечика';

  it('a provider sign-in with an open session adds a way to sign in, not a second account', async () => {
    const mail = collectingMailer();
    const app = await createTestApp(database.db, { mailer: mail });

    // The account was created by a password on an address that Google does not vouch for.
    await app.inject({
      method: 'POST', url: '/api/auth/send-link', headers: SAME_ORIGIN, payload: { email: TEACHER_EMAIL },
    });
    const token = decodeURIComponent((mail.linkTo(TEACHER_EMAIL) ?? '').split('#reset=')[1] ?? '');
    const started = await app.inject({
      method: 'POST', url: '/api/auth/reset', headers: SAME_ORIGIN, payload: { token, password: PASSWORD },
    });
    const session = cookieMap(started).get('session')?.value ?? '';

    // «Через Google» from inside an open session, the provider does not verify the address.
    const linked = await signIn(app, { code: 'code-unverified', session });
    const me = await app.inject({ method: 'GET', url: '/api/auth/me', cookies: { session: linked.session } });

    expect(await countRows('users')).toBe(1);
    expect(me.json()).toMatchObject({ email: TEACHER_EMAIL, hasPassword: true, providers: ['google'] });

    // And now this provider can be used to sign in in the ordinary way, already without a session.
    const again = await signIn(app, { code: 'code-unverified-again' });
    const meAgain = await app.inject({ method: 'GET', url: '/api/auth/me', cookies: { session: again.session } });
    expect(meAgain.json().uid).toBe(me.json().uid);
    expect(await countRows('users')).toBe(1);
  });
});

/**
 * The common ceiling must not touch what is not guessing.
 *
 * The client requests `/me` on every page open, `/logout` on every sign-out. A class behind a
 * school NAT would exhaust the counter in a break, and the teacher would see "could not check
 * the sign-in" with a live session.
 */
describe('scope of the common ceiling', () => {
  it('the sign-in check does not spend the guessing counter and does not refuse', async () => {
    const app = await createTestApp(database.db);
    const codes: number[] = [];
    for (let i = 0; i < 70; i += 1) {
      codes.push((await app.inject({ method: 'GET', url: '/api/auth/me' })).statusCode);
    }
    // All seventy are an ordinary "not signed in", not a single refusal by rate.
    expect(codes.every((code) => code === 401)).toBe(true);

    // And the guessing counter stayed untouched meanwhile.
    const link = await app.inject({
      method: 'POST', url: '/api/auth/send-link', headers: SAME_ORIGIN, payload: { email: 'after@example.com' },
    });
    expect(link.statusCode).toBe(204);
  });
});

/**
 * Unlinking a way to sign in is the only defence against the irreversibility of linking.
 */
describe('unlinking a provider', () => {
  const PASSWORD = 'сорок два кузнечика';

  /** An account with a password and a linked Google. */
  async function accountWithBoth(): Promise<{ app: FastifyInstance; session: string }> {
    const mail = collectingMailer();
    const app = await createTestApp(database.db, { mailer: mail });
    await app.inject({
      method: 'POST', url: '/api/auth/send-link', headers: SAME_ORIGIN, payload: { email: TEACHER_EMAIL },
    });
    const token = decodeURIComponent((mail.linkTo(TEACHER_EMAIL) ?? '').split('#reset=')[1] ?? '');
    const started = await app.inject({
      method: 'POST', url: '/api/auth/reset', headers: SAME_ORIGIN, payload: { token, password: PASSWORD },
    });
    const withPassword = cookieMap(started).get('session')?.value ?? '';
    const linked = await signIn(app, { code: 'code-g', session: withPassword });
    return { app, session: linked.session };
  }

  it('unlinks the provider, leaving the password working', async () => {
    const { app, session } = await accountWithBoth();

    const removed = await app.inject({
      method: 'DELETE', url: '/api/auth/google', headers: SAME_ORIGIN, cookies: { session },
    });
    expect(removed.statusCode).toBe(204);

    const me = await app.inject({ method: 'GET', url: '/api/auth/me', cookies: { session } });
    expect(me.json().providers).toEqual([]);
    expect(await countRows('identities')).toBe(0);

    // Password sign-in is intact, while signing in through Google creates a separate account.
    const entered = await app.inject({
      method: 'POST', url: '/api/auth/login', headers: SAME_ORIGIN,
      payload: { email: TEACHER_EMAIL, password: PASSWORD },
    });
    expect(entered.statusCode).toBe(204);
  });

  it('does not give up the last way to sign in', async () => {
    const app = await createTestApp(database.db);
    // The account was created by a provider: there is no password, there is one link.
    const google = await signIn(app, { code: 'code-g' });

    const refused = await app.inject({
      method: 'DELETE', url: '/api/auth/google', headers: SAME_ORIGIN, cookies: { session: google.session },
    });
    expect(refused.statusCode).toBe(409);
    expect(refused.json().error.code).toBe('last-way-in');
    expect(await countRows('identities')).toBe(1);
  });
});

/**
 * The ceiling cannot be bypassed by writing the same path differently.
 *
 * The router decodes the address when matching a route, while the raw `request.url` stays with
 * percent codes: a text comparison would let `/api/auth/%6Cogin` past the counter, though the
 * sign-in handler runs and computes `scrypt` all the same.
 */
describe('ceiling and path spelling', () => {
  it('an encoded path counts as the same route', async () => {
    const app = await createTestApp(database.db);
    const codes: number[] = [];
    for (let i = 0; i < 62; i += 1) {
      const response = await app.inject({
        method: 'POST',
        // `%73` is `s`: for the router it is the same `send-link`, for a string comparison — a
        // different path. It is checked on it, not on sign-in, so that six dozen requests do not
        // compute as many `scrypt`s and fit into an ordinary test.
        url: '/api/auth/%73end-link',
        headers: SAME_ORIGIN,
        payload: { email: `teacher-${i}@example.com` },
      });
      codes.push(response.statusCode);
    }
    expect(codes.slice(-2)).toEqual([429, 429]);
  });
});

/**
 * Two accounts of one provider for one person — a work one and a personal one. Unlinking
 * removes both records at once, so they cannot be counted as two ways to sign in.
 */
describe('unlinking with two records of one provider', () => {
  it('does not leave the account without a single way to sign in', async () => {
    const app = await createTestApp(database.db);
    const first = await signIn(app, { code: 'code-g' });
    // A second google account of the same person, linked from inside a session. The return from
    // the provider always changes the session, so from here on the new cookie is the working one.
    const second = await signIn(app, { code: 'code-second-google', session: first.session });

    const me = await app.inject({ method: 'GET', url: '/api/auth/me', cookies: { session: second.session } });
    expect(me.json().providers).toEqual(['google', 'google']);
    expect(me.json().hasPassword).toBe(false);

    const refused = await app.inject({
      method: 'DELETE', url: '/api/auth/google', headers: SAME_ORIGIN, cookies: { session: second.session },
    });
    expect(refused.statusCode).toBe(409);
    expect(await countRows('identities')).toBe(2);
  });
});
