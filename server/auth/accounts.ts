/**
 * An account: an email address and the ways to sign in to it.
 *
 * Identity here is a **verified email address**, not a record at a provider. A teacher signs
 * in with a password, Google or Yandex ID and must land in the same library: the address is
 * the only thing these three paths have in common.
 *
 * Hence the main rule of the module, on which the whole security of sign-in depends: **only
 * verified is merged with verified**. Our address counts as verified if the link from the
 * letter was followed; a provider's address, if the provider called it checked. Merging on an
 * unverified address is a known way of taking over an account: it is enough to create an
 * account on someone else's email at a provider that does not check it and sign in to someone
 * else's library. An unverified address gives no rights to anything, the address itself included.
 */

import type { Database, Queryable } from '../db/database';
import { normalizeEmail } from './email';
import type { ProviderName, ProviderProfile } from './oauthProviders';

export interface AccountUser {
  readonly uid: string;
  readonly email: string;
  readonly emailVerified: boolean;
  /** Whether a password is set. An account created by a provider sign-in has none. */
  readonly hasPassword: boolean;
  /** Linked external ways to sign in — for display in the account window. */
  readonly providers: readonly ProviderName[];
}

export interface AccountRecord {
  readonly id: string;
  readonly email: string;
  readonly emailVerified: boolean;
  readonly passwordHash: string | null;
}

interface AccountRow {
  readonly id: string;
  readonly email: string;
  readonly email_verified: boolean;
  readonly password_hash: string | null;
}

function toRecord(row: AccountRow): AccountRecord {
  return {
    id: row.id,
    email: row.email,
    emailVerified: row.email_verified,
    passwordHash: row.password_hash,
  };
}

export async function findByEmail(db: Queryable, email: string): Promise<AccountRecord | null> {
  const found = await db.query<AccountRow>(
    'select id, email, email_verified, password_hash from users where lower(email) = lower($1)',
    [normalizeEmail(email)],
  );
  const row = found.rows[0];
  return row ? toRecord(row) : null;
}

export async function findById(db: Queryable, userId: string): Promise<AccountRecord | null> {
  const found = await db.query<AccountRow>(
    'select id, email, email_verified, password_hash from users where id = $1',
    [userId],
  );
  const row = found.rows[0];
  return row ? toRecord(row) : null;
}

/**
 * Creates an account for an address. It has no password and no verification yet: both will
 * appear when the mailbox owner follows the link from the letter. Until then one cannot sign
 * in with such an account, and it has no rights to the address.
 *
 * `null` — the address is taken; the decision what to answer is made by the route, and it is
 * the same for a taken and a free address (otherwise the form turns into a way to check
 * whether a person has an account here).
 */
export async function createPasswordAccount(db: Queryable, email: string): Promise<string | null> {
  // `on conflict` instead of a check before the insert: between the `select` and the `insert`
  // a parallel request manages to take the address — a double click on the button is enough —
  // and then the uniqueness violation would surface as `500 “could not reach the cloud”`
  // ("could not reach the cloud"). The uniqueness condition is given by an expression
  // (`users_email` on `lower(email)`), so the conflict is named by the same expression.
  const created = await db.query<{ id: string }>(
    'insert into users (email, email_verified) values ($1, false)'
    + ' on conflict (lower(email)) do nothing returning id',
    [normalizeEmail(email)],
  );
  return created.rows[0]?.id ?? null;
}

/**
 * Sign-in through a provider. Returns the identifier of the account the teacher landed in.
 *
 * Four cases, and the order among them is essential:
 *
 * 1. This provider record is already linked — a sign-in to one's own account, nothing changes.
 * 1a. The record is free, and the request came with a valid session — the teacher adds a way to
 *    sign in to **their own** account. There is no need and no means to check the address here:
 *    the proof is given by the session and the consent at the provider, not by an email match.
 * 2. The provider called the address verified, and we have such an address. If that account is
 *    verified too — we link to it: both proofs of ownership are genuine, it is one person. If
 *    that account is **not** verified, the address is held by someone who did not prove
 *    ownership; the real owner takes it, and the other person's password is reset to nothing —
 *    otherwise a password set up on someone else's email would remain a second key to the library.
 * 3. Otherwise — a new account.
 *
 * A provider that did not verify the address merges with nothing and does not get into a
 * taken address: only the third case is left for it, and with a taken address — a refusal on
 * uniqueness, which the route shows as the impossibility of signing in this way.
 */
export async function findOrCreateOAuthUser(
  db: Database,
  provider: ProviderName,
  profile: ProviderProfile,
  sessionUserId: string | null = null,
): Promise<string> {
  return db.transaction(async (tx) => {
    const linked = await tx.query<{ user_id: string }>(
      'select user_id from identities where provider = $1 and provider_user_id = $2',
      [provider, profile.providerUserId],
    );
    const existingIdentity = linked.rows[0];
    if (existingIdentity) return existingIdentity.user_id;

    // The teacher is already inside the account and adds a way to sign in. The address is
    // irrelevant here: ownership of the account is proved by the session, ownership of the
    // provider record only by the consent just given. This is the only way to link a provider
    // that does not confirm the address — without it such a teacher would lose the “With Google”
    // button forever.
    if (sessionUserId !== null) {
      await tx.query(
        'insert into identities (provider, provider_user_id, user_id) values ($1, $2, $3)',
        [provider, profile.providerUserId, sessionUserId],
      );
      return sessionUserId;
    }

    const email = normalizeEmail(profile.email);
    const sameAddress = profile.emailVerified ? await findByEmail(tx, email) : null;

    if (sameAddress) {
      // The address is taken by whoever proved ownership: everything the previous holder could
      // sign in with ceases to exist. The own record is added after the cleanup.
      await claimUnverifiedAccount(tx, sameAddress.id);
      await tx.query(
        'insert into identities (provider, provider_user_id, user_id) values ($1, $2, $3)',
        [provider, profile.providerUserId, sameAddress.id],
      );
      return sameAddress.id;
    }

    const created = await tx.query<{ id: string }>(
      'insert into users (email, email_verified) values ($1, $2) returning id',
      [email, profile.emailVerified],
    );
    const userId = created.rows[0].id;
    await tx.query(
      'insert into identities (provider, provider_user_id, user_id) values ($1, $2, $3)',
      [provider, profile.providerUserId, userId],
    );
    return userId;
  });
}

/**
 * The address passes to whoever proved ownership.
 *
 * Called in both places where an unproven holder of an address is displaced by the real
 * owner: on sign-in through a provider that verified the address, and on following the link
 * from the letter. Everything the previous holder could sign in with is taken away — the
 * password and the linked provider records: they were created on someone else's mailbox, and
 * nobody proved ownership of them.
 *
 * To leave even one such way would mean leaving a stranger a key to the library, that is, to
 * do nothing. That is exactly what the hole was: confirming the address by the real owner used
 * to **legitimize** the password of whoever took the address first.
 *
 * For an already verified account it does nothing: the proof of ownership is there and there
 * is nothing to take away. There is deliberately no separate function "just mark the address
 * verified": the confirmation appears exactly at this moment — when the mailbox owner follows
 * a link and a password takes effect, whether typed after the link or, in the browser that
 * registered, before it.
 */
export async function claimUnverifiedAccount(db: Queryable, userId: string): Promise<void> {
  const claimed = await db.query<{ id: string }>(
    'update users set email_verified = true, password_hash = null where id = $1 and email_verified = false returning id',
    [userId],
  );
  if (claimed.rows.length === 0) return;

  await db.query('delete from identities where user_id = $1', [userId]);
}

/**
 * Sets a new password. It does not touch sessions: their fate is decided by the caller, and
 * decided differently — on recovery other sessions must die, on an ordinary password change
 * the teacher must not lose their current session.
 */
export async function setPassword(db: Queryable, userId: string, passwordHash: string): Promise<void> {
  await db.query('update users set password_hash = $2 where id = $1', [userId, passwordHash]);
}

/**
 * Removes abandoned account stubs.
 *
 * Registering, or asking for a link, with an unfamiliar address creates a `users` row in
 * advance — without a password, without verification and without links. If the link is never followed it remains
 * forever, and anyone who knows someone else's address can create such rows. After a day the
 * stub loses its meaning: the link lives an hour, and later it can no longer be used to sign in.
 *
 * Only what cannot be used in any way is deleted: the address is not verified, there is no
 * password, no links. An account that has at least one door is never touched, even an empty
 * one — a library may be behind it.
 *
 * The two further conditions are defensive, and both are about the age of the row. `created_at`
 * is the time of creation, not of the last request: a repeated "send me the link" reuses the
 * same row, and a three-day-old stub with a fresh letter would otherwise vanish together with
 * a token issued a minute ago. While an unconsumed token exists, the stub is not abandoned.
 * Documents do not appear in an account that cannot be signed in to — but if such a state
 * nevertheless arises from a bug somewhere else, the cleanup must not bring it to a loss of work.
 */
export async function deleteAbandonedAccounts(db: Queryable, olderThanMs: number): Promise<number> {
  const deleted = await db.query<{ id: string }>(
    'delete from users where email_verified = false and password_hash is null'
    + ' and created_at < $1'
    + ' and not exists (select 1 from identities where identities.user_id = users.id)'
    + ' and not exists (select 1 from email_tokens where email_tokens.user_id = users.id)'
    + ' and not exists (select 1 from documents where documents.user_id = users.id)'
    + ' returning id',
    [new Date(Date.now() - olderThanMs)],
  );
  return deleted.rows.length;
}

/**
 * Unlinks a way to sign in. `false` — it was not linked anyway.
 *
 * Refuses if it is the last way to sign in: an account without a password and without a single
 * link is unreachable, while the library remains in it. Recovery by letter would formally
 * return access, but promising that silently, after taking the last key, is not acceptable.
 */
export async function unlinkProvider(
  db: Database,
  userId: string,
  provider: ProviderName,
): Promise<'unlinked' | 'not-linked' | 'last-way-in'> {
  return db.transaction(async (tx) => {
    // Locking the account row for the time of the count: without it two simultaneous requests
    // for different providers would both see "more than one way" and both go through, leaving
    // the account without a single sign-in.
    await tx.query('select id from users where id = $1 for update', [userId]);

    const account = await findById(tx, userId);
    const linked = await tx.query<{ provider: ProviderName }>(
      'select provider from identities where user_id = $1',
      [userId],
    );
    if (!linked.rows.some((identity) => identity.provider === provider)) return 'not-linked';

    // What **will remain** is counted, not how many rows there were. One account may have two
    // records of one provider — one can link both a work and a personal one — and the
    // deletion removes them at once. Counting by the number of rows would see two ways to sign
    // in here and would allow removing the last one.
    const remaining = linked.rows.filter((identity) => identity.provider !== provider).length
      + (account?.passwordHash != null ? 1 : 0);
    if (remaining === 0) return 'last-way-in';

    await tx.query('delete from identities where user_id = $1 and provider = $2', [userId, provider]);
    return 'unlinked';
  });
}

/**
 * The profile for `GET /api/auth/me` in the form of `AuthUser` (`src/auth/authService.ts`).
 * `null` — the session refers to a deleted user; for the caller it is a `401`.
 */
export async function readAccountUser(db: Queryable, userId: string): Promise<AccountUser | null> {
  const found = await db.query<AccountRow>(
    'select id, email, email_verified, password_hash from users where id = $1',
    [userId],
  );
  const row = found.rows[0];
  if (!row) return null;

  const linked = await db.query<{ provider: ProviderName }>(
    'select provider from identities where user_id = $1 order by created_at',
    [userId],
  );
  return {
    uid: row.id,
    email: row.email,
    emailVerified: row.email_verified,
    hasPassword: row.password_hash !== null,
    providers: linked.rows.map((identity) => identity.provider),
  };
}
