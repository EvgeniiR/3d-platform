/**
 * Storing publications: writing, reading by link and the owner's list.
 *
 * The snapshot body is addressed by `sha256` and lies in `share_payloads` (migration `0002`),
 * and `shares` refers to it: one and the same scene published several times in a row — the
 * ordinary course of events — takes the space once. The same hash also answers the question
 * "did exactly the same content arrive" without lifting a megabyte of text from the database.
 */

import type { Database, Queryable } from '../db/database';
import type { PublishedShare } from '../../src/app/share';
import type { ShareSubmission } from './shareRecord';

/** A snapshot as it lies in the database: `payload` is the canonical record, not an object. */
export interface StoredShare {
  readonly shareId: string;
  readonly title: string;
  readonly createdAt: string;
  readonly payload: string;
}

/**
 * The outcome of a write. `created` — a snapshot with this address now exists and contains
 * exactly what was sent; an exact repeat by the same owner lands here too: the record is
 * immutable, so "already written exactly this" and "wrote it just now" are indistinguishable
 * in their consequences, and a lost response must not look like a collision. `taken` — the
 * address is occupied by something else.
 */
export type PublishOutcome = 'created' | 'taken';

export async function publishShare(
  db: Database,
  ownerId: string,
  share: ShareSubmission,
): Promise<PublishOutcome> {
  return db.transaction(async (tx) => {
    // The comparison is before the write, not after: otherwise on the path "the address is
    // taken by someone else's" a body that nobody refers to would be left in `share_payloads`.
    const existing = await sameShare(tx, ownerId, share);
    if (existing !== null) return existing ? 'created' : 'taken';

    await tx.query(
      'insert into share_payloads (payload_hash, payload) values ($1, $2) on conflict do nothing',
      [share.payloadHash, share.payload],
    );
    const inserted = await tx.query(
      'insert into shares (share_id, owner_id, title, payload_hash, created_at)'
      + ' values ($1, $2, $3, $4, $5) on conflict do nothing returning share_id',
      [share.shareId, ownerId, share.title, share.payloadHash, share.createdAt],
    );
    if (inserted.rows.length === 1) return 'created';

    // Zero rows here means a race of two simultaneous requests: the row was taken between the
    // comparison and the insert. The same comparison as above decides.
    return (await sameShare(tx, ownerId, share)) ? 'created' : 'taken';
  });
}

/**
 * `true` — the row already exists and it is exactly the same fact; `false` — it exists but a
 * different one (someone else's included); `null` — there is no row. The comparison is
 * entirely in SQL: someone else's snapshot is not lifted into the server's memory, let alone sent outward.
 */
async function sameShare(
  tx: Queryable,
  ownerId: string,
  share: ShareSubmission,
): Promise<boolean | null> {
  // `is not distinct from` instead of `=` for the owner: after an account is deleted the
  // snapshot has `owner_id is null` (migration `0003`), and comparing with `null` by `=` would
  // give not `false` but `null`, and "the address is taken by an anonymized snapshot" would
  // stop differing from "there is no row".
  const found = await tx.query<{ same: boolean }>(
    'select (owner_id is not distinct from $2 and title = $3 and created_at = $4 and payload_hash = $5) as same'
    + ' from shares where share_id = $1',
    [share.shareId, ownerId, share.title, share.createdAt, share.payloadHash],
  );
  return found.rows.length === 0 ? null : found.rows[0].same;
}

/** Reading by a known address. The owner is not asked: the endpoint is public. */
export async function readShareSnapshot(db: Queryable, shareId: string): Promise<StoredShare | null> {
  const found = await db.query<{ share_id: string; title: string; created_at: string; payload: string }>(
    'select s.share_id, s.title, s.created_at, p.payload from shares s'
    + ' join share_payloads p on p.payload_hash = s.payload_hash where s.share_id = $1',
    [shareId],
  );
  const row = found.rows[0];
  if (!row) return null;
  return { shareId: row.share_id, title: row.title, createdAt: row.created_at, payload: row.payload };
}

/**
 * The owner's list. The restriction by owner stands in the query itself, not as a filter
 * after the selection: a random `shareId` protects a snapshot only as long as the collection
 * cannot be enumerated. `payload` is not in the list at all.
 *
 * A deleted account's snapshot (`owner_id is null`, migration `0003`) does not get here under
 * any argument: `null = $1` is never true. It is still read by link.
 */
export async function listOwnShares(db: Queryable, ownerId: string): Promise<PublishedShare[]> {
  const found = await db.query<{ share_id: string; title: string; created_at: string }>(
    'select share_id, title, created_at from shares where owner_id = $1 order by created_at desc',
    [ownerId],
  );
  return found.rows.map((row) => ({ shareId: row.share_id, title: row.title, createdAt: row.created_at }));
}
