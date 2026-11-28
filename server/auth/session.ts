/**
 * The session: the only way to learn who sent a request.
 *
 * Whatever the teacher signed in with — a password, Google or Yandex ID — afterwards they are
 * recognized only by the session: neither the password nor the provider token is asked for
 * again, and they do not live in the browser. Hence two decisions that determine the rest.
 *
 * **The token is opaque and is not a JWT.** The client gets 256 random bits, and only their
 * `sha256` lies in the database. A leaked dump does not let anyone sign in as anybody: the
 * token cannot be recovered from the hash. The reverse side of JWT — the impossibility of
 * revoking what was issued before it expires — is not needed here and is not paid for with
 * anything.
 *
 * **The token lives in an httpOnly cookie, not in JavaScript.** The page is served from the
 * same origin as the API, so there are no cross-domain complications, and a script on the page
 * cannot reach the value at all — unlike the earlier model with a Firebase token in the
 * browser. `SameSite=Lax` cuts off cross-site mutating requests while leaving link navigation
 * working: the recipient of a snapshot link must be able to open it while signed in too.
 */

import { createHash, randomBytes, timingSafeEqual } from 'node:crypto';
import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';

import type { Queryable } from '../db/database';
import { ApiError, unauthenticated } from '../errors';

export const SESSION_COOKIE = 'session';

/** The session lifetime. Sliding: active work does not throw the teacher out in the middle of a lesson. */
export const SESSION_TTL_MS = 30 * 24 * 60 * 60 * 1000;

/** Extended no more than once a day — otherwise every request would be a database write. */
const SESSION_REFRESH_AFTER_MS = 24 * 60 * 60 * 1000;

const TOKEN_BYTES = 32;

function hashToken(token: string): Buffer {
  return createHash('sha256').update(token, 'utf8').digest();
}

/**
 * Creates a session and sets the cookie. Called only after the provider has confirmed the
 * identity: this module on its own authenticates nobody.
 */
async function createSession(db: Queryable, reply: FastifyReply, userId: string, secure: boolean): Promise<void> {
  const token = randomBytes(TOKEN_BYTES).toString('base64url');
  const expiresAt = new Date(Date.now() + SESSION_TTL_MS);

  await db.query('insert into sessions (token_hash, user_id, expires_at) values ($1, $2, $3)', [hashToken(token), userId, expiresAt]);

  setSessionCookie(reply, token, secure);
}

/** The one place that describes the session cookie attributes: issue and extension must match. */
function setSessionCookie(reply: FastifyReply, token: string, secure: boolean): void {
  reply.setCookie(SESSION_COOKIE, token, {
    httpOnly: true,
    secure,
    sameSite: 'lax',
    path: '/',
    expires: new Date(Date.now() + SESSION_TTL_MS),
  });
}

/**
 * Who sent the request, or `null`. An expired session is deleted on the spot: a scheduled
 * cleanup is needed for garbage, but one's own stale record is cheaper to remove at once.
 */
export async function readSession(db: Queryable, request: FastifyRequest): Promise<string | null> {
  const token = request.cookies[SESSION_COOKIE];
  if (!token) return null;

  const tokenHash = hashToken(token);
  const found = await db.query<{ user_id: string; expires_at: Date }>('select user_id, expires_at from sessions where token_hash = $1', [
    tokenHash,
  ]);
  const session = found.rows[0];
  if (!session) return null;

  if (session.expires_at.getTime() <= Date.now()) {
    await db.query('delete from sessions where token_hash = $1', [tokenHash]);
    return null;
  }

  // Sliding extension. It is written rarely, so an ordinary request stays a read.
  if (session.expires_at.getTime() - Date.now() < SESSION_TTL_MS - SESSION_REFRESH_AFTER_MS) {
    await db.query('update sessions set expires_at = $2 where token_hash = $1', [tokenHash, new Date(Date.now() + SESSION_TTL_MS)]);
    // Extending the lifetime only in the database is not enough: the cookie was issued for
    // thirty days from sign-in, and exactly thirty days later the browser would drop it itself
    // — for a teacher who works every day and whose database row has been extended by then. The
    // cookie itself is extended by the hook below: `readSession` is called from everywhere, and
    // dragging `reply` into all those places is pointless.
    (request as RequestWithRefresh)[REFRESHED] = token;
  }

  return session.user_id;
}

/** A flag "this session's cookie should be re-set", lives for one request. */
const REFRESHED = Symbol('session-refreshed');

interface RequestWithRefresh extends FastifyRequest {
  [REFRESHED]?: string;
}

/**
 * Sends the extended session cookie. Registered once per application: the rule is
 * cross-cutting, and a handler that was forgotten to be marked is a silently expired sign-in.
 */
export function registerSessionRefresh(app: FastifyInstance, secure: boolean): void {
  app.addHook('onSend', async (request, reply) => {
    const token = (request as RequestWithRefresh)[REFRESHED];
    if (token) setSessionCookie(reply, token, secure);
  });
}

/** The cookie authorizes the request; the optional check binds it to the account selected in the tab. */
export async function requireSession(
  db: Queryable,
  request: FastifyRequest,
  scope: 'ignore' | 'if-supplied' | 'required' = 'ignore',
): Promise<string> {
  const userId = await readSession(db, request);
  if (userId === null) throw unauthenticated();
  if (scope === 'ignore') return userId;

  const expected = request.headers['x-expected-account'];
  if (expected === undefined && scope === 'required') {
    throw new ApiError(428, 'account-scope-required', 'Обновите страницу, чтобы продолжить обмен с облаком.');
  }
  if (expected !== undefined && expected !== userId) {
    throw new ApiError(409, 'account-mismatch', 'Аккаунт в этой вкладке изменился. Работа сохранена на устройстве.');
  }
  return userId;
}

export function requireStorageSession(db: Queryable, request: FastifyRequest): Promise<string> {
  return requireSession(db, request, 'required');
}

/**
 * Sign-out. The cookie is cleared always, even if the record in the database was already gone:
 * otherwise the browser would keep carrying a dead token and the teacher would see themselves signed in.
 */
export async function destroySession(db: Queryable, request: FastifyRequest, reply: FastifyReply): Promise<void> {
  // The cookie has already been re-set by this request — so the extension flag is stale.
  // Without clearing it, the `onSend` hook would append a **second** `Set-Cookie` with the
  // just-deleted token, and the browser would apply exactly that one: a person who changed
  // their password would find themselves outside.
  delete (request as RequestWithRefresh)[REFRESHED];

  const token = request.cookies[SESSION_COOKIE];
  if (token) {
    await db.query('delete from sessions where token_hash = $1', [hashToken(token)]);
  }
  reply.clearCookie(SESSION_COOKIE, { path: '/' });
}

/**
 * Session rotation at sign-in: the old record is deleted before the new one is issued. Without
 * this, signing in with an already present cookie would leave the previous token valid — the
 * classic session fixation, where a value planted in advance keeps working after the victim signs in.
 */
export async function rotateSession(
  db: Queryable,
  request: FastifyRequest,
  reply: FastifyReply,
  userId: string,
  secure: boolean,
): Promise<void> {
  await destroySession(db, request, reply);
  await createSession(db, reply, userId, secure);
}

/**
 * Kills all of a user's sessions. Needed exactly where a password change means "access lost":
 * on recovery by the link from the letter. If the password was changed because a stranger got
 * into the account, then leaving their session alive means doing nothing — they would not even
 * notice that the password changed.
 */
export async function destroyAllSessions(db: Queryable, userId: string): Promise<void> {
  await db.query('delete from sessions where user_id = $1', [userId]);
}

/** Cleanup of the expired. Called on a schedule, not on a request path. */
export async function deleteExpiredSessions(db: Queryable): Promise<number> {
  const result = await db.query('delete from sessions where expires_at <= now()');
  return result.rowCount;
}

/**
 * Constant-time comparison of secrets — for `state` and other short values where comparing
 * with `===` leaks information about the matched prefix.
 */
export function safeEqual(a: string, b: string): boolean {
  const left = Buffer.from(a, 'utf8');
  const right = Buffer.from(b, 'utf8');
  if (left.length !== right.length) return false;
  return timingSafeEqual(left, right);
}
