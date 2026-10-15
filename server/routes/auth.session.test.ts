import { createHash } from 'node:crypto';
import { describe, expect, it } from 'vitest';

import { SAME_ORIGIN, cookieMap, countRows, signIn, startLogin, useFakeProviders } from '../testing/authFlow';
import { collectingMailer, createTestApp, useTestDatabase } from '../testing/harness';

/** The session cookie: its state, what sign-out removes and how an extension and a session change interact. */

const database = useTestDatabase();
useFakeProviders();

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
    await database.db.query('insert into sessions (token_hash, user_id, expires_at) values ($1, $2, $3)', [
      createHash('sha256').update(token, 'utf8').digest(),
      user.rows[0].id,
      new Date(Date.now() - 1000),
    ]);

    const response = await app.inject({ method: 'GET', url: '/api/auth/me', cookies: { session: token } });
    expect(response.statusCode).toBe(401);
    expect(response.json().error.code).toBe('unauthenticated');
    expect(await countRows(database.db, 'sessions')).toBe(0);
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
    expect(await countRows(database.db, 'sessions')).toBe(0);
    expect((await app.inject({ method: 'GET', url: '/api/auth/me', cookies: { session } })).statusCode).toBe(401);
    // Sign-out does not touch the account: the teacher's local data survives signing out and in.
    expect(await countRows(database.db, 'users')).toBe(1);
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
    expect(await countRows(database.db, 'sessions')).toBe(1);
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
    expect(await countRows(database.db, 'sessions')).toBe(1);

    const own = await app.inject({
      method: 'POST',
      url: '/api/auth/logout',
      cookies: { session },
      headers: { 'sec-fetch-site': 'same-origin' },
    });
    expect(own.statusCode).toBe(204);
    expect(await countRows(database.db, 'sessions')).toBe(0);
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
    await database.db.query('update sessions set expires_at = $2 where token_hash = $1', [
      createHash('sha256').update(session, 'utf8').digest(),
      new Date(Date.now() + 20 * 24 * 60 * 60 * 1000),
    ]);
  }

  it('after a password change gives exactly one cookie, and it works', async () => {
    const mail = collectingMailer();
    const app = await createTestApp(database.db, { mailer: mail });

    await app.inject({ method: 'POST', url: '/api/auth/send-link', headers: SAME_ORIGIN, payload: { email: EMAIL } });
    const token = decodeURIComponent((mail.linkTo(EMAIL) ?? '').split('#reset=')[1] ?? '');
    const started = await app.inject({
      method: 'POST',
      url: '/api/auth/reset',
      headers: SAME_ORIGIN,
      payload: { token, password: PASSWORD },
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

    const issued = (changed.cookies as unknown as { name: string; value: string }[]).filter((cookie) => cookie.name === 'session');
    expect(issued).toHaveLength(1);
    expect((await app.inject({ method: 'GET', url: '/api/auth/me', cookies: { session: issued[0].value } })).statusCode).toBe(200);
  });

  it('sign-out does not return an extended cookie of a dead session', async () => {
    const mail = collectingMailer();
    const app = await createTestApp(database.db, { mailer: mail });

    await app.inject({ method: 'POST', url: '/api/auth/send-link', headers: SAME_ORIGIN, payload: { email: EMAIL } });
    const token = decodeURIComponent((mail.linkTo(EMAIL) ?? '').split('#reset=')[1] ?? '');
    const started = await app.inject({
      method: 'POST',
      url: '/api/auth/reset',
      headers: SAME_ORIGIN,
      payload: { token, password: PASSWORD },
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
