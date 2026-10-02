import { describe, expect, it } from 'vitest';

import type { Database, Queryable, QueryResult } from '../db/database';
import type { DocumentRecord } from '../documents/record';
import { deleteScene, listScenes, writeDocument } from '../documents/store';
import { useTestDatabase } from '../testing/harness';
import { collectTombstones, TOMBSTONE_HORIZON_DAYS } from './tombstones';

/**
 * The tombstone collector is checked together with the incremental list, because they are one
 * thing: the point of collecting is not the freed space but that a device with a too old
 * cursor must learn that it is impossible to catch up on the changes piece by piece. Checking
 * the deletion of rows apart from `full: true` would mean checking half the mechanism.
 *
 * The records are created by the real `writeDocument`/`deleteScene`: the relation "`seq`
 * grows in the same order as `deleted_at`" holds the horizon, and forged rows would not check it.
 * The tombstone's age is the only thing the test substitutes directly: one cannot wait 90 days.
 */

const database = useTestDatabase();

async function createUser(): Promise<string> {
  const inserted = await database.db.query<{ id: string }>(
    'insert into users (email, email_verified)'
    + " values (gen_random_uuid()::text || '@example.test', true) returning id",
  );
  return inserted.rows[0]!.id;
}

function record(documentId: string, revision = 1): DocumentRecord {
  return {
    documentId,
    revision,
    createdAt: '2026-01-01T00:00:00.000Z',
    updatedAt: `2026-01-01T00:0${revision}:00.000Z`,
    source: 'test',
    title: documentId,
    // The content is indifferent to the collector: it looks only at `deleted_at`.
    payload: JSON.stringify({ documentId, revision }),
  };
}

function writeScene(userId: string, documentId: string, expected: number | 'create'): Promise<{ seq: number }> {
  return writeDocument(database.db, {
    userId,
    kind: 'scene',
    record: record(documentId),
    precondition: expected === 'create' ? { kind: 'create' } : { kind: 'update', seq: expected },
  });
}

function removeScene(userId: string, documentId: string, seq: number): Promise<{ seq: number }> {
  return deleteScene(database.db, { userId, documentId, seq });
}

/** Age a tombstone: the only way to check the horizon without living through 90 days. */
async function backdate(userId: string, documentId: string, days: number): Promise<void> {
  await database.db.query(
    `update documents set deleted_at = now() - ($3::int * interval '1 day')
      where user_id = $1 and document_id = $2 and deleted_at is not null`,
    [userId, documentId, days],
  );
}

async function horizonOf(userId: string): Promise<number> {
  const found = await database.db.query<{ tombstones_collected_seq: number }>(
    'select tombstones_collected_seq from users where id = $1',
    [userId],
  );
  return found.rows[0]!.tombstones_collected_seq;
}

async function documentIds(userId: string): Promise<string[]> {
  const rows = await database.db.query<{ document_id: string }>(
    'select document_id from documents where user_id = $1 order by seq',
    [userId],
  );
  return rows.rows.map((row) => row.document_id);
}

/**
 * The library on which the horizon is checked: two live scenes and one deletion between them.
 * The deletion's `seq` is 3, so a cursor of 3 and older already knows about the deletion, while a cursor of 2 does not.
 */
async function libraryWithDeletion(): Promise<{ userId: string; deletionSeq: number }> {
  const userId = await createUser();
  await writeScene(userId, 'scene_1', 'create');
  await writeScene(userId, 'scene_2', 'create');
  const deletion = await removeScene(userId, 'scene_1', 1);
  await writeScene(userId, 'scene_3', 'create');
  return { userId, deletionSeq: deletion.seq };
}

describe('tombstone collector', () => {
  it('collects tombstones older than the horizon and remembers up to which seq they are gone', async () => {
    const { userId, deletionSeq } = await libraryWithDeletion();
    await backdate(userId, 'scene_1', TOMBSTONE_HORIZON_DAYS + 1);

    const collection = await collectTombstones(database.db);

    expect(collection).toEqual({ collected: 1, batches: 1, truncated: false });
    // The row is gone entirely: the space is freed, not marked with one more flag.
    expect(await documentIds(userId)).toEqual(['scene_2', 'scene_3']);
    expect(await horizonOf(userId)).toBe(deletionSeq);
  });

  it('does not touch tombstones younger than the horizon and live scenes', async () => {
    const { userId } = await libraryWithDeletion();
    // Right at the boundary: a tombstone a day younger than the horizon is still needed by cursors.
    await backdate(userId, 'scene_1', TOMBSTONE_HORIZON_DAYS - 1);

    expect(await collectTombstones(database.db)).toEqual({ collected: 0, batches: 0, truncated: false });
    expect(await documentIds(userId)).toEqual(['scene_2', 'scene_1', 'scene_3']);
    expect(await horizonOf(userId)).toBe(0);

    // A fresh deletion that is not a minute old — all the more so.
    await removeScene(userId, 'scene_2', 2);
    expect((await collectTombstones(database.db)).collected).toBe(0);
    expect(await horizonOf(userId)).toBe(0);
  });

  it('does not collect a live draft, which is never deleted', async () => {
    const userId = await createUser();
    await writeDocument(database.db, {
      userId,
      kind: 'draft',
      record: record('draft_1'),
      precondition: { kind: 'create' },
    });

    expect((await collectTombstones(database.db, { horizonDays: 0 })).collected).toBe(0);
    expect(await documentIds(userId)).toEqual(['draft_1']);
  });

  it('goes in batches, not in one command, and stops by itself at the batch limit', async () => {
    const userId = await createUser();
    for (let index = 1; index <= 5; index += 1) {
      const written = await writeScene(userId, `scene_${index}`, 'create');
      await removeScene(userId, `scene_${index}`, written.seq);
      await backdate(userId, `scene_${index}`, TOMBSTONE_HORIZON_DAYS + index);
    }

    // The batch limit per run: the remainder is left to the database, and the run finishes.
    const limited = await collectTombstones(database.db, { batchRows: 2, maxBatches: 1 });
    expect(limited).toEqual({ collected: 2, batches: 1, truncated: true });

    const rest = await collectTombstones(database.db, { batchRows: 2 });
    expect(rest).toEqual({ collected: 3, batches: 2, truncated: false });
    expect(await documentIds(userId)).toEqual([]);
  });

  it('does not move the horizon of a user for whom nothing was collected', async () => {
    const first = await libraryWithDeletion();
    await backdate(first.userId, 'scene_1', TOMBSTONE_HORIZON_DAYS + 1);

    // For the second teacher the deletion is fresh: their cursors must stay usable.
    const second = await createUser();
    await writeScene(second, 'scene_a', 'create');
    await writeScene(second, 'scene_b', 'create');
    const deletion = await removeScene(second, 'scene_a', 1);

    expect((await collectTombstones(database.db)).collected).toBe(1);

    expect(await horizonOf(first.userId)).toBe(first.deletionSeq);
    expect(await horizonOf(second)).toBe(0);
    // The horizon is a per-user value: for the second the same `seq` keeps working.
    const changes = await listScenes(database.db, second, 1);
    expect(changes.full).toBe(false);
    expect(changes.deleted).toEqual([{ seq: deletion.seq, documentId: 'scene_a' }]);
  });
});

describe('incremental list after the collection', () => {
  it('keeps a cursor newer than the horizon incremental', async () => {
    const { userId, deletionSeq } = await libraryWithDeletion();
    await backdate(userId, 'scene_1', TOMBSTONE_HORIZON_DAYS + 1);
    await collectTombstones(database.db);

    // The cursor exactly at the deletion: the device has already accepted it, the collected tombstone is not needed.
    const changes = await listScenes(database.db, userId, deletionSeq);
    expect(changes.full).toBe(false);
    expect(changes.deleted).toEqual([]);
    expect(changes.changes.map((item) => item.documentId)).toEqual(['scene_3']);
  });

  it('gives a cursor older than the horizon the full list', async () => {
    const { userId, deletionSeq } = await libraryWithDeletion();
    await backdate(userId, 'scene_1', TOMBSTONE_HORIZON_DAYS + 1);
    await collectTombstones(database.db);

    // This is the very device for the sake of which the horizon was introduced: nobody will
    // tell it about the deletion of `scene_1` any more, and the only honest answer is the full list.
    const changes = await listScenes(database.db, userId, deletionSeq - 1);
    expect(changes.full).toBe(true);
    expect(changes.deleted).toEqual([]);
    expect(changes.changes.map((item) => item.documentId)).toEqual(['scene_2', 'scene_3']);
    expect(changes.seq).toBe(4);
  });

  it('gives the full list even if the horizon moved in the middle of a request', async () => {
    const { userId, deletionSeq } = await libraryWithDeletion();
    await backdate(userId, 'scene_1', TOMBSTONE_HORIZON_DAYS + 1);

    // The collector works in parallel with requests. Here it wedges in exactly at the
    // dangerous place: after reading the cursor and the horizon but before selecting the rows.
    // Without re-checking the horizon the answer would be `full: false` without a single
    // mention of the deletion — and the device would be left forever with a scene deleted on another device.
    let collected = false;
    const racing = hookedDatabase(database.db, async (sql) => {
      if (collected || !sql.includes('tombstones_collected_seq')) return;
      collected = true;
      await collectTombstones(database.db);
    });

    const changes = await listScenes(racing, userId, deletionSeq - 1);
    expect(collected).toBe(true);
    expect(changes.full).toBe(true);
    expect(changes.changes.map((item) => item.documentId)).toEqual(['scene_2', 'scene_3']);
  });
});

/** A database that lets the test intervene after every query — this is how the race is reproduced. */
function hookedDatabase(db: Database, afterQuery: (sql: string) => Promise<void>): Database {
  return {
    async query<Row extends object>(sql: string, params?: readonly unknown[]): Promise<QueryResult<Row>> {
      const result = await db.query<Row>(sql, params);
      await afterQuery(sql);
      return result;
    },
    exec: (sql: string) => db.exec(sql),
    transaction<T>(run: (tx: Queryable) => Promise<T>): Promise<T> {
      return db.transaction(run);
    },
    close: () => db.close(),
  };
}
