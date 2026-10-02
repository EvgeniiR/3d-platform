/**
 * The tombstone collector.
 *
 * Deleting a scene does not remove the row: `payload` is cleared, `deleted_at` is set, `seq`
 * is advanced (`server/documents/store.ts`). Without this the incremental pull would not tell
 * "deleted on another device" from "unchanged". The price is rows that would otherwise pile up
 * forever: for an active teacher it is hundreds of dead records a year, each of which takes
 * part in the `seq > $1` selection on every exchange.
 *
 * The contract (`docs/backend-api.md`) names the horizon: a tombstone older than 90 days is
 * collected. What matters here is not the freed space but the **consequence**: a device whose
 * cursor is older than the horizon can no longer learn of a deletion, because the record of it
 * no longer exists. To such a device the server must answer `full: true` — only the full list
 * gives the client the right to treat the absence of a scene as proof of deletion.
 *
 * So that the server can notice this, the collector leaves a trace: the largest `seq` of the
 * collected tombstones — `users.tombstones_collected_seq`. It cannot be derived from the
 * remaining rows: the absence of a tombstone looks the same both when there were no deletions
 * and when they were collected. The mark lies with the user, because `seq` is the user's
 * counter, and a collection for one has nothing to do with another's horizon.
 *
 * The collection order is by ascending `deleted_at`, that is from the oldest. Within one user
 * this is exactly the order by `seq`: both are set in one deletion transaction, and `seq` is
 * monotonic. So "the largest collected `seq`" literally means "everything up to it is
 * collected for this user", with no holes.
 */

import type { Database } from '../db/database';

/** The horizon from the contract: a tombstone younger than 90 days is needed by cursors and is not collected. */
export const TOMBSTONE_HORIZON_DAYS = 90;

/**
 * The batch size. The maintenance has no right to interfere with a lesson: deleting by one big
 * command would hold locks on all affected rows until the end of the transaction, and a
 * teacher's write that landed on the same page would wait for all of it. A batch of five
 * hundred rows is a transaction of a few milliseconds; between batches the connection returns to the pool.
 */
export const TOMBSTONE_BATCH_ROWS = 500;

/**
 * The limit of batches per run. Needed not for performance but for finishability: a run must
 * finish some day, even if something unforeseen returns to the selection rows that are not
 * deleted. The remainder is collected by the next start — the horizon does not shift by a second because of it.
 */
export const TOMBSTONE_MAX_BATCHES = 200;

export interface TombstoneOptions {
  /** The age of a tombstone from which it is collected. By default — the contract horizon. */
  readonly horizonDays?: number;
  readonly batchRows?: number;
  readonly maxBatches?: number;
}

export interface TombstoneCollection {
  readonly collected: number;
  readonly batches: number;
  /** The run hit the batch limit and stopped by itself; the remainder goes to the next start. */
  readonly truncated: boolean;
}

interface RemovedRow {
  user_id: string;
  seq: number;
}

/**
 * Collects tombstones older than the horizon in batches and advances the horizon mark of the
 * affected users. Returns how many rows were collected: the caller writes that to the log, and
 * a test checks the result by it without waiting for the timer.
 */
export async function collectTombstones(
  db: Database,
  options: TombstoneOptions = {},
): Promise<TombstoneCollection> {
  const horizonDays = options.horizonDays ?? TOMBSTONE_HORIZON_DAYS;
  const batchRows = options.batchRows ?? TOMBSTONE_BATCH_ROWS;
  const maxBatches = options.maxBatches ?? TOMBSTONE_MAX_BATCHES;

  let collected = 0;
  let batches = 0;
  while (batches < maxBatches) {
    const removed = await collectBatch(db, horizonDays, batchRows);
    if (removed === 0) return { collected, batches, truncated: false };
    collected += removed;
    batches += 1;
    // A partial batch means there are no more old tombstones: an extra query is not needed.
    if (removed < batchRows) return { collected, batches, truncated: false };
  }
  return { collected, batches, truncated: true };
}

/**
 * One batch is one transaction. Deleting the rows and shifting the horizon must be atomic: a
 * run interrupted between them would leave the tombstones already deleted and the horizon
 * the old one, and a device with an old cursor would get `full: false` instead of the full
 * list, that is it would keep a deleted scene forever. The reverse order is harmless (an
 * extra full list), the direct one is not.
 */
async function collectBatch(db: Database, horizonDays: number, batchRows: number): Promise<number> {
  return db.transaction(async (tx) => {
    // Addressing by `ctid`: the subquery selects exactly `batchRows` physical rows, so the
    // transaction size is bounded and does not depend on how much garbage has piled up.
    const removed = await tx.query<RemovedRow>(
      `delete from documents
        where ctid in (
          select ctid from documents
           where kind = 'scene' and deleted_at is not null
             and deleted_at < now() - ($1::int * interval '1 day')
           order by deleted_at
           limit $2
        )
       returning user_id, seq`,
      [horizonDays, batchRows],
    );
    if (removed.rows.length === 0) return 0;

    // The division by users is done here, not in SQL: there are few rows in a batch, and the
    // query stays one statement instead of grouping inside `delete … returning`.
    const highest = new Map<string, number>();
    for (const row of removed.rows) {
      const seen = highest.get(row.user_id);
      if (seen === undefined || row.seq > seen) highest.set(row.user_id, row.seq);
    }

    // `greatest` instead of assignment: the horizon only grows. Batches go from old tombstones
    // to new ones, but relying on that in SQL would make the correctness of the horizon depend
    // on the order of the selection.
    await tx.query(
      `update users u
          set tombstones_collected_seq = greatest(u.tombstones_collected_seq, v.seq)
         from (select unnest($1::uuid[]) as id, unnest($2::bigint[]) as seq) v
        where u.id = v.id`,
      [[...highest.keys()], [...highest.values()]],
    );

    return removed.rows.length;
  });
}
