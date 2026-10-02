/**
 * A one-time link from a letter: "set a password".
 *
 * One for both cases — creating an account and recovery — because the case is in fact one:
 * the password is set by whoever received the letter. There is no separate "confirm the
 * address" link and must not be (D-065): by following it the mailbox owner would legitimize a
 * password set by anyone before them.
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

const TOKEN_BYTES = 32;

function hashToken(token: string): Buffer {
  return createHash('sha256').update(token, 'utf8').digest();
}

/**
 * Issues a token and consumes the previous ones: there must be one valid link per account.
 * Otherwise pressing "send again" repeatedly would leave the old letter working too — thereby
 * doubling the number of keys with every attempt.
 */
export async function issueEmailToken(db: Queryable, userId: string): Promise<string> {
  const token = randomBytes(TOKEN_BYTES).toString('base64url');
  await db.query('delete from email_tokens where user_id = $1', [userId]);
  await db.query(
    'insert into email_tokens (token_hash, user_id, expires_at) values ($1, $2, $3)',
    [hashToken(token), userId, new Date(Date.now() + TTL_MS)],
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
 */
export async function consumeEmailToken(db: Queryable, token: string): Promise<string | null> {
  const found = await db.query<{ user_id: string }>(
    'delete from email_tokens where token_hash = $1 and expires_at > now() returning user_id',
    [hashToken(token)],
  );
  return found.rows[0]?.user_id ?? null;
}
