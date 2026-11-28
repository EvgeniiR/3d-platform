import { createHash } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import type { FastifyInstance } from 'fastify';
import { SAME_ORIGIN, TEACHER_EMAIL, appWithMail, cookieMap, countRows, signIn, startLogin, useFakeProviders } from '../testing/authFlow';
import { collectingMailer, createTestApp, useTestDatabase } from '../testing/harness';
import { oauthProviders, setOAuthProviders } from '../auth/oauthProviders';

/**
 * Sign-in through an identity provider as a whole, without a single call to the network.
 *
 * A fake provider is put into the provider registry (`testing/authFlow.ts`): it hands out a
 * profile by code and, like a real one, refuses to exchange a code a second time. Everything
 * else — routes, cookies, the database — is real here, so what is checked is exactly what our
 * server does around the provider's response: the `state` check, PKCE and that the identities
 * of different providers do not merge with each other.
 */

const database = useTestDatabase();
useFakeProviders();

describe('start of sign-in', () => {
  it('advertises email return subjects and only the configured providers without a session', async () => {
    const { app } = await appWithMail(database.db);
    const google = oauthProviders().get('google');
    setOAuthProviders({ get: (name) => (name === 'google' ? google : null) });

    const response = await app.inject({ method: 'GET', url: '/api/auth/capabilities' });
    expect(response.statusCode).toBe(200);
    expect(response.headers['cache-control']).toBe('no-store');
    expect(response.headers['set-cookie']).toBeUndefined();
    expect(response.json()).toEqual({
      emailReturnSubjects: ['stereometry', 'motion'],
      providers: ['google'],
      passwordAccountScope: true,
      authAccountResponse: true,
    });
  });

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
      expect([name, cookie?.httpOnly, cookie?.path, cookie?.maxAge, cookie?.sameSite?.toLowerCase()]).toEqual([
        name,
        true,
        '/api/auth',
        600,
        'lax',
      ]);
    }
  });

  it('marks the sign-in cookies Secure when the platform runs over https', async () => {
    const app = await createTestApp(database.db, { config: { publicOrigin: 'https://example.org' } });
    const started = await startLogin(app);
    expect(cookieMap(started.response).get('oauth_state')?.secure).toBe(true);
    expect(new URL(started.response.headers.location as string).searchParams.get('redirect_uri')).toBe(
      'https://example.org/api/auth/google/callback',
    );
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
    expect(await countRows(database.db, 'users')).toBe(1);
    expect(await countRows(database.db, 'identities')).toBe(1);
    expect(await countRows(database.db, 'sessions')).toBe(1);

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

  it.each([
    ['/motion/', 'error=access_denied', '/motion/?auth=cancelled'],
    ['/motion/?lang=en', 'error=temporarily_unavailable', '/motion/?lang=en&auth=failed'],
    ['/motion/', 'code=unknown', '/motion/?auth=failed'],
    ['/motion/', '', '/motion/?auth=failed'],
    ['/stereometry/?lang=en', 'error=access_denied', '/stereometry/?auth=cancelled'],
    ['/motion/?return=https://example.com/', 'error=access_denied', '/stereometry/?auth=cancelled'],
    ['//example.com/', 'error=access_denied', '/stereometry/?auth=cancelled'],
  ])('returns from a verified provider error or cancellation for %s and %s', async (next, providerQuery, location) => {
    const app = await createTestApp(database.db);
    const started = await startLogin(app, 'google', `?next=${encodeURIComponent(next)}`);
    const query = new URLSearchParams(providerQuery);
    query.set('state', started.state);
    const response = await app.inject({
      method: 'GET',
      url: `/api/auth/google/callback?${query}`,
      cookies: started.cookies,
    });
    expect(response.statusCode).toBe(302);
    expect(response.headers.location).toBe(location);
    expect(cookieMap(response).get('oauth_state')?.value).toBe('');
    expect(cookieMap(response).has('session')).toBe(false);
    expect(await countRows(database.db, 'users')).toBe(0);
  });

  it('records provider failures without logging codes, state, or provider error text', async () => {
    const logged: string[] = [];
    const app = await createTestApp(database.db, {
      logger: { level: 'info', stream: { write: (line: string) => void logged.push(line) } },
    });
    const started = await startLogin(app, 'google', '?next=%2Fmotion%2F');
    const callback = `/api/auth/google/callback?state=${encodeURIComponent(started.state)}`;
    const code = 'provider-code-placeholder';
    const error = 'provider-error-placeholder';
    const failedExchange = await app.inject({ method: 'GET', url: `${callback}&code=${code}`, cookies: started.cookies });
    const failedProvider = await app.inject({ method: 'GET', url: `${callback}&error=${error}`, cookies: started.cookies });

    expect(failedExchange.headers.location).toBe('/motion/?auth=failed');
    expect(failedProvider.headers.location).toBe('/motion/?auth=failed');
    expect(logged.join('')).toContain('/api/auth/google/callback');
    expect(logged.join('')).not.toContain(started.state);
    expect(logged.join('')).not.toContain(code);
    expect(logged.join('')).not.toContain(error);
  });

  it('rejects a forged state and leaves nothing behind', async () => {
    const app = await createTestApp(database.db);
    const started = await startLogin(app, 'google', '?next=%2Fmotion%2F');
    const response = await app.inject({
      method: 'GET',
      url: '/api/auth/google/callback?code=code-g&state=подделка',
      cookies: started.cookies,
    });

    expect(response.statusCode).toBe(302);
    expect(response.headers.location).toBe('/stereometry/?auth=failed');
    expect(cookieMap(response).has('session')).toBe(false);
    expect(await countRows(database.db, 'users')).toBe(0);
    expect(await countRows(database.db, 'sessions')).toBe(0);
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
    expect(await countRows(database.db, 'sessions')).toBe(0);
  });

  it('rejects a state with no cookie: an expired or foreign link', async () => {
    const app = await createTestApp(database.db);
    const response = await app.inject({
      method: 'GET',
      url: '/api/auth/google/callback?code=code-g&state=что-угодно',
    });
    expect(response.headers.location).toBe('/stereometry/?auth=failed');
    expect(await countRows(database.db, 'sessions')).toBe(0);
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
    expect(await countRows(database.db, 'sessions')).toBe(0);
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
    expect(await countRows(database.db, 'sessions')).toBe(1);
    expect(await countRows(database.db, 'users')).toBe(1);
  });

  it("calmly accepts the teacher's refusal of consent", async () => {
    const app = await createTestApp(database.db);
    const started = await startLogin(app);
    const response = await app.inject({
      method: 'GET',
      url: `/api/auth/google/callback?error=access_denied&state=${encodeURIComponent(started.state)}`,
      cookies: started.cookies,
    });

    expect(response.statusCode).toBe(302);
    expect(response.headers.location).toBe('/stereometry/?auth=cancelled');
    expect(await countRows(database.db, 'users')).toBe(0);
    expect(await countRows(database.db, 'sessions')).toBe(0);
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
    expect(await countRows(database.db, 'sessions')).toBe(0);
  });

  it('does not create a session when the code exchange failed', async () => {
    const app = await createTestApp(database.db);
    const { response, session } = await signIn(app, { code: 'code-которого-нет' });
    expect(response.headers.location).toBe('/stereometry/?auth=failed');
    expect(session).toBe('');
    expect(await countRows(database.db, 'users')).toBe(0);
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
    expect(await countRows(database.db, 'users')).toBe(2);
    expect(await countRows(database.db, 'identities')).toBe(2);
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
    expect(await countRows(database.db, 'users')).toBe(1);
    expect(await countRows(database.db, 'identities')).toBe(2);
  });

  it('a repeated sign-in by the same provider finds the same account', async () => {
    const app = await createTestApp(database.db);
    const first = await signIn(app, { code: 'code-g' });
    const firstMe = await app.inject({ method: 'GET', url: '/api/auth/me', cookies: { session: first.session } });

    const second = await signIn(app, { code: 'code-g2' });
    const secondMe = await app.inject({ method: 'GET', url: '/api/auth/me', cookies: { session: second.session } });

    expect(secondMe.json().uid).toBe(firstMe.json().uid);
    expect(await countRows(database.db, 'users')).toBe(1);
    expect(await countRows(database.db, 'identities')).toBe(1);
    expect(secondMe.json()).toMatchObject({ uid: firstMe.json().uid, providers: ['google'] });
  });

  it('rotates the session on sign-in: a cookie planted in advance stops working', async () => {
    const app = await createTestApp(database.db);
    const first = await signIn(app, { code: 'code-g' });
    expect((await app.inject({ method: 'GET', url: '/api/auth/me', cookies: { session: first.session } })).statusCode).toBe(200);

    // Signing in with an already present cookie is exactly what session fixation uses.
    const second = await signIn(app, { code: 'code-g2', session: first.session });
    expect(second.session).not.toBe('');
    expect(second.session).not.toBe(first.session);
    expect(await countRows(database.db, 'sessions')).toBe(1);

    const withOld = await app.inject({ method: 'GET', url: '/api/auth/me', cookies: { session: first.session } });
    expect(withOld.statusCode).toBe(401);
    const withNew = await app.inject({ method: 'GET', url: '/api/auth/me', cookies: { session: second.session } });
    expect(withNew.statusCode).toBe(200);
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
 * Adding a way to sign in from inside a session.
 *
 * Without this path a teacher whose provider does not verify the address lost the provider's
 * button forever: the address is taken by their own account, there is no link, merging on an
 * unverified address is forbidden — and every attempt would end with "signing in this way did not work".
 */
describe("linking a provider to one's own account", () => {
  const PASSWORD = 'сорок два кузнечика';

  it('a provider sign-in with an open session adds a way to sign in, not a second account', async () => {
    const mail = collectingMailer();
    const app = await createTestApp(database.db, { mailer: mail });

    // The account was created by a password on an address that Google does not vouch for.
    await app.inject({
      method: 'POST',
      url: '/api/auth/send-link',
      headers: SAME_ORIGIN,
      payload: { email: TEACHER_EMAIL },
    });
    const token = decodeURIComponent((mail.linkTo(TEACHER_EMAIL) ?? '').split('#reset=')[1] ?? '');
    const started = await app.inject({
      method: 'POST',
      url: '/api/auth/reset',
      headers: SAME_ORIGIN,
      payload: { token, password: PASSWORD },
    });
    const session = cookieMap(started).get('session')?.value ?? '';

    // «Через Google» from inside an open session, the provider does not verify the address.
    const linked = await signIn(app, { code: 'code-unverified', session });
    const me = await app.inject({ method: 'GET', url: '/api/auth/me', cookies: { session: linked.session } });

    expect(await countRows(database.db, 'users')).toBe(1);
    expect(me.json()).toMatchObject({ email: TEACHER_EMAIL, hasPassword: true, providers: ['google'] });

    // And now this provider can be used to sign in in the ordinary way, already without a session.
    const again = await signIn(app, { code: 'code-unverified-again' });
    const meAgain = await app.inject({ method: 'GET', url: '/api/auth/me', cookies: { session: again.session } });
    expect(meAgain.json().uid).toBe(me.json().uid);
    expect(await countRows(database.db, 'users')).toBe(1);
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
    const { app } = await appWithMail(database.db);
    const codes: number[] = [];
    for (let i = 0; i < 70; i += 1) {
      codes.push((await app.inject({ method: 'GET', url: '/api/auth/me' })).statusCode);
    }
    // All seventy are an ordinary "not signed in", not a single refusal by rate.
    expect(codes.every((code) => code === 401)).toBe(true);

    // And the guessing counter stayed untouched meanwhile.
    const link = await app.inject({
      method: 'POST',
      url: '/api/auth/send-link',
      headers: SAME_ORIGIN,
      payload: { email: 'after@example.com' },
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
      method: 'POST',
      url: '/api/auth/send-link',
      headers: SAME_ORIGIN,
      payload: { email: TEACHER_EMAIL },
    });
    const token = decodeURIComponent((mail.linkTo(TEACHER_EMAIL) ?? '').split('#reset=')[1] ?? '');
    const started = await app.inject({
      method: 'POST',
      url: '/api/auth/reset',
      headers: SAME_ORIGIN,
      payload: { token, password: PASSWORD },
    });
    const withPassword = cookieMap(started).get('session')?.value ?? '';
    const linked = await signIn(app, { code: 'code-g', session: withPassword });
    return { app, session: linked.session };
  }

  it('unlinks the provider, leaving the password working', async () => {
    const { app, session } = await accountWithBoth();

    const removed = await app.inject({
      method: 'DELETE',
      url: '/api/auth/google',
      headers: SAME_ORIGIN,
      cookies: { session },
    });
    expect(removed.statusCode).toBe(204);

    const me = await app.inject({ method: 'GET', url: '/api/auth/me', cookies: { session } });
    expect(me.json().providers).toEqual([]);
    expect(await countRows(database.db, 'identities')).toBe(0);

    // Password sign-in is intact, while signing in through Google creates a separate account.
    const entered = await app.inject({
      method: 'POST',
      url: '/api/auth/login',
      headers: SAME_ORIGIN,
      payload: { email: TEACHER_EMAIL, password: PASSWORD },
    });
    expect(entered.statusCode).toBe(204);
  });

  it('does not give up the last way to sign in', async () => {
    const app = await createTestApp(database.db);
    // The account was created by a provider: there is no password, there is one link.
    const google = await signIn(app, { code: 'code-g' });

    const refused = await app.inject({
      method: 'DELETE',
      url: '/api/auth/google',
      headers: SAME_ORIGIN,
      cookies: { session: google.session },
    });
    expect(refused.statusCode).toBe(409);
    expect(refused.json().error.code).toBe('last-way-in');
    expect(await countRows(database.db, 'identities')).toBe(1);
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
      method: 'DELETE',
      url: '/api/auth/google',
      headers: SAME_ORIGIN,
      cookies: { session: second.session },
    });
    expect(refused.statusCode).toBe(409);
    expect(await countRows(database.db, 'identities')).toBe(2);
  });
});
