/**
 * A one-time link from a letter: "set a password" or "confirm the registration".
 *
 * Two kinds of token, one table. A **plain** token (recovery, an address that already has an
 * account, `send-link`) lets whoever holds the letter set a password. A **registration** token
 * additionally carries the password hash typed into the registration form and a binding to the
 * browser that submitted it. The invariant of D-029/D-065: a password typed by whoever filled
 * in a form takes effect only for someone who controls the mailbox **and** opens the link in
 * the browser that submitted the form. Opened anywhere else, the pending password is never
 * activated — the owner of the mailbox sets a new one.
 *
 * Built like a session and for the same reasons: 256 random bits go to the client, only
 * `sha256` lies in the database. It is consumed on use — a letter in a mailbox must not stay
 * a valid key forever.
 */

import { createHash, randomBytes } from 'node:crypto';

import type { Queryable } from '../db/database';

/**
 * An hour. A letter comes on a request that anyone who knows the address can send, so the
 * window in which the link is dangerous must be narrow. Missed it — ask again; that is
 * cheaper than a day of a valid key in someone else's mailbox.
 */
const TTL_MS = 60 * 60 * 1000;
/** The browser binding lives exactly as long as the token it belongs to. */
export const EMAIL_TOKEN_TTL_SECONDS = TTL_MS / 1000;

const TOKEN_BYTES = 32;

function hashToken(token: string): Buffer {
  return createHash('sha256').update(token, 'utf8').digest();
}

/** A fresh secret for a browser binding: 256 random bits, handed out only in a cookie. */
export function newBindingSecret(): string {
  return randomBytes(TOKEN_BYTES).toString('base64url');
}

/**
 * Issues a token and consumes the previous ones: there must be one valid link per account.
 * Otherwise pressing "send again" repeatedly would leave the old letter working too — thereby
 * doubling the number of keys with every attempt.
 */
export async function issueEmailToken(db: Queryable, userId: string): Promise<string> {
  return issue(db, userId, null);
}

/**
 * A registration token: the typed password (as a hash) waits in the token until the link is
 * opened in the browser that holds `bindingSecret`. The caller sets the secret as a cookie;
 * the database keeps only its hash.
 */
export async function issueRegistrationToken(
  db: Queryable,
  userId: string,
  passwordHash: string,
  bindingSecret: string,
): Promise<string> {
  return issue(db, userId, { passwordHash, bindingHash: hashToken(bindingSecret) });
}

async function issue(
  db: Queryable,
  userId: string,
  pending: { passwordHash: string; bindingHash: Buffer } | null,
): Promise<string> {
  const token = randomBytes(TOKEN_BYTES).toString('base64url');
  await db.query('delete from email_tokens where user_id = $1', [userId]);
  await db.query(
    'insert into email_tokens (token_hash, user_id, expires_at, pending_password_hash, binding_hash)'
    + ' values ($1, $2, $3, $4, $5)',
    [hashToken(token), userId, new Date(Date.now() + TTL_MS), pending?.passwordHash ?? null, pending?.bindingHash ?? null],
  );
  return token;
}

/**
 * Consumes the token and returns the owner. `null` — there is no such token or it has expired;
 * for the caller it is one and the same outcome, and it must not be told apart outwardly.
 *
 * Deletion and checking go in one query: between "found" and "deleted" two simultaneous
 * visits to one link could both succeed, and a password reset twice is no longer a one-time
 * link.
 *
 * A pending password of a registration token is discarded with the row: this is the path of
 * someone who types a password of their own, and it supersedes the one from the form.
 */
export async function consumeEmailToken(db: Queryable, token: string): Promise<string | null> {
  const found = await db.query<{ user_id: string }>(
    'delete from email_tokens where token_hash = $1 and expires_at > now() returning user_id',
    [hashToken(token)],
  );
  return found.rows[0]?.user_id ?? null;
}

export interface EmailTokenPeek {
  readonly userId: string;
  /** Whether the token carries a password from a registration form. */
  readonly registration: boolean;
}

/** Reads a valid token without consuming it. `null` — unknown or expired, as for `consumeEmailToken`. */
export async function peekEmailToken(db: Queryable, token: string): Promise<EmailTokenPeek | null> {
  const found = await db.query<{ user_id: string; registration: boolean }>(
    'select user_id, pending_password_hash is not null as registration'
    + ' from email_tokens where token_hash = $1 and expires_at > now()',
    [hashToken(token)],
  );
  const row = found.rows[0];
  return row ? { userId: row.user_id, registration: row.registration } : null;
}

/**
 * Consumes a registration token for the browser that holds the binding secret, returning the
 * pending password hash. `null` — the token is unknown, expired, plain, or the secret does not
 * match; none of these consumes anything. The comparison is between two sha256 digests inside
 * the one `delete`, so it is atomic with the consumption and leaks nothing through timing.
 */
export async function consumeRegistrationToken(
  db: Queryable,
  token: string,
  bindingSecret: string,
): Promise<{ userId: string; passwordHash: string } | null> {
  const found = await db.query<{ user_id: string; pending_password_hash: string }>(
    'delete from email_tokens where token_hash = $1 and expires_at > now()'
    + ' and pending_password_hash is not null and binding_hash = $2'
    + ' returning user_id, pending_password_hash',
    [hashToken(token), hashToken(bindingSecret)],
  );
  const row = found.rows[0];
  return row ? { userId: row.user_id, passwordHash: row.pending_password_hash } : null;
}
