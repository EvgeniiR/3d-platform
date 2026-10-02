import { readFile } from 'node:fs/promises';
import { describe, expect, it } from 'vitest';

import { CLOUD_PAYLOAD_MAX_BYTES } from '../../src/app/cloudLimits';
import { createInitialState, toDocumentState } from '../../src/app/store';
import { useTestDatabase } from '../testing/harness';
import { parseShareSubmission, sha256 } from './shareRecord';
import { publishShare, readShareSnapshot } from './store';

/**
 * The content of publications, addressed by hash (migration `0002`).
 *
 * What is checked is what cannot be seen through a route: the agreement of the number in the
 * `CHECK` with the client's limit, the match of the server's and the database's `sha256` (the
 * transfer of existing snapshots in the migration rests on it) and the ban on deleting a body
 * that a link still refers to.
 */
const database = useTestDatabase();

const initial = await readFile(new URL('../db/migrations/0001_initial.sql', import.meta.url), 'utf8');
const migration = await readFile(new URL('../db/migrations/0002_share_payloads.sql', import.meta.url), 'utf8');

function payloadLimits(source: string): number[] {
  const found = [...source.matchAll(/octet_length\(payload\) <= (\d+)/g)].map(([, value]) => Number(value));
  expect(found.length).toBeGreaterThan(0);
  return found;
}

async function createUser(): Promise<string> {
  const inserted = await database.db.query<{ id: string }>(
    'insert into users (email, email_verified)'
    + " values (gen_random_uuid()::text || '@example.test', true) returning id",
  );
  return inserted.rows[0].id;
}

/** One and the same document for all publications: a new one gets its own `documentId` each time. */
const DOCUMENT = toDocumentState(createInitialState());

function submission(shareId = 'kZ3rQ1pXbN7fH2sV') {
  return parseShareSubmission({
    format: 'stereometry-share',
    version: 1,
    shareId,
    createdAt: '2026-08-10T10:44:00.000Z',
    title: 'Сечение куба',
    payload: DOCUMENT,
  });
}

describe('0002_share_payloads.sql', () => {
  it('measures the body by the same limit as the first migration', () => {
    // The body moved to another table, but it is the same body: diverging `CHECK`s would mean
    // that a snapshot written yesterday does not pass into the storage today.
    const [reference] = payloadLimits(initial);
    for (const limit of payloadLimits(migration)) {
      expect(limit).toBe(reference);
      expect(CLOUD_PAYLOAD_MAX_BYTES).toBeLessThanOrEqual(limit);
    }
  });

  it('computes the content address the same way as the database', async () => {
    // The transfer of existing snapshots inside the migration rests on this match: there the
    // hash is computed by `sha256(convert_to(payload, 'UTF8'))`, and later the server computes it.
    const share = submission();
    const inDatabase = await database.db.query<{ same: boolean }>(
      "select sha256(convert_to($1::text, 'UTF8')) = $2 as same",
      [share.payload, share.payloadHash],
    );
    expect(inDatabase.rows).toEqual([{ same: true }]);
    expect(share.payloadHash).toEqual(sha256(share.payload));
  });

  it('does not allow deleting a body that a link still refers to', async () => {
    const ownerId = await createUser();
    const share = submission();
    expect(await publishShare(database.db, ownerId, share)).toBe('created');

    // The promise "the link will not stop working" is held by the schema, not only by the
    // absence of a delete endpoint: the cleanup of orphaned bodies cannot touch a live publication.
    await expect(
      database.db.query('delete from share_payloads where payload_hash = $1', [share.payloadHash]),
    ).rejects.toThrow();

    const stored = await readShareSnapshot(database.db, share.shareId);
    expect(stored?.payload).toBe(share.payload);
  });

  it('shares one body between snapshots and survives the deletion of the whole account', async () => {
    const ownerId = await createUser();
    const first = submission();
    await publishShare(database.db, ownerId, first);
    await publishShare(database.db, ownerId, submission('aB1cD2eF3gH4iJ5k'));

    const shared = await database.db.query<{ payloads: number }>(
      'select count(*)::int as payloads from share_payloads',
    );
    expect(shared.rows).toEqual([{ payloads: 1 }]);

    await database.db.query('delete from users where id = $1', [ownerId]);
    // Neither the snapshots nor the body go away with the account: a link handed to a class
    // cannot stop working for any reason (migration `0003`). The space occupied by
    // publications is not freed by anything — this is the named price of irrevocability.
    const left = await database.db.query(
      'select (select count(*) from shares)::int as shares,'
      + ' (select count(*) from shares where owner_id is null)::int as orphans,'
      + ' (select count(*) from share_payloads)::int as payloads',
    );
    expect(left.rows).toEqual([{ shares: 2, orphans: 2, payloads: 1 }]);

    const stored = await readShareSnapshot(database.db, first.shareId);
    expect(stored?.payload).toBe(first.payload);
  });
});
