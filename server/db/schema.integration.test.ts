import { readFile } from 'node:fs/promises';
import { describe, expect, it } from 'vitest';
import { checkedCloudDocumentId, checkedCloudShareId } from '../../src/app/cloudLimits';
import { createTestDatabase, createUser, useTestDatabase } from '../testing/harness';
import { PgliteDatabase } from '../testing/pgliteDatabase';
import { migrate } from './migrate';

/**
 * Checking the schema on real PostgreSQL (PGlite — the same engine in WASM). What matters here
 * is not that the SQL is written but that it really forbids: constraints, partial indexes and
 * triggers are checked by execution, not by reading the file.
 */
const database = useTestDatabase();

/**
 * A publication is two inserts: the body is addressed by `sha256` and lives in
 * `share_payloads` (migration `0002`), and `shares` refers to it. One and the same scene
 * published several times takes the space once.
 */
async function insertShare(ownerId: string, shareId: string, payload = '{"format":"stereometry-document"}'): Promise<void> {
  await database.db.query(
    "insert into share_payloads (payload_hash, payload) values (sha256(convert_to($1::text, 'UTF8')), $1)" + ' on conflict do nothing',
    [payload],
  );
  await database.db.query(
    'insert into shares (share_id, owner_id, title, payload_hash, created_at)' +
      " values ($1, $2, $3, sha256(convert_to($4::text, 'UTF8')), $5)",
    [shareId, ownerId, 'Сечение куба', payload, '2026-08-10T10:44:00.000Z'],
  );
}

const DOCUMENT_COLUMNS = 'user_id, kind, document_id, seq, title, revision, created_at, updated_at, source, payload';
const DOCUMENT_VALUES = '$1, $2, $3, $4, $5, $6, $7, $8, $9, $10';

async function insertDocument(userId: string, overrides: Record<string, unknown> = {}): Promise<void> {
  const row = {
    kind: 'scene',
    documentId: 'scene_1',
    seq: 1,
    title: 'Сечение куба',
    revision: 1,
    createdAt: '2026-08-10T09:12:03.114Z',
    updatedAt: '2026-08-10T09:12:03.114Z',
    source: 'user',
    payload: '{"format":"stereometry-document"}',
    ...overrides,
  };
  await database.db.query(`insert into documents (${DOCUMENT_COLUMNS}) values (${DOCUMENT_VALUES})`, [
    userId,
    row.kind,
    row.documentId,
    row.seq,
    row.title,
    row.revision,
    row.createdAt,
    row.updatedAt,
    row.source,
    row.payload,
  ]);
}

describe('migrations', () => {
  it('are applied once and a repeated start does nothing', async () => {
    const applied = await database.db.query<{ version: string }>('select version from schema_migrations');
    expect(applied.rows.map((row) => row.version)).toEqual([
      '0001_initial.sql',
      '0002_share_payloads.sql',
      '0003_shares_outlive_accounts.sql',
      '0004_tombstone_horizon.sql',
      '0005_catalog.sql',
      '0006_taskbook_discussion.sql',
      '0007_taskbook_favorites.sql',
      '0008_telemetry.sql',
      '0009_active_browsers.sql',
      '0010_telemetry_visitors.sql',
      '0011_registration_tokens.sql',
      '0012_project_analytics.sql',
      '0013_language_analytics.sql',
      '0014_guide_workspace_analytics.sql',
      '0015_lesson_analytics.sql',
    ]);
    expect(await migrate(database.db)).toEqual([]);
  });

  it('apply the whole catalog in order on a clean database', async () => {
    const fresh = await createTestDatabase();
    try {
      // The catalog has already been applied inside `createTestDatabase`, so the result is checked:
      // the schema is there, and a repeated call finds no work.
      const tables = await fresh.query<{ tablename: string }>(
        "select tablename from pg_tables where schemaname = 'public' order by tablename",
      );
      expect(tables.rows.map((row) => row.tablename)).toEqual([
        'catalog_publications',
        'catalog_view_receipts',
        'documents',
        'email_tokens',
        'identities',
        'schema_migrations',
        'sessions',
        'share_payloads',
        'shares',
        'taskbook_comments',
        'taskbook_favorites',
        'taskbook_targets',
        'taskbook_votes',
        'telemetry_action_browsers',
        'telemetry_daily',
        'telemetry_language_change_browsers',
        'telemetry_project_started',
        'telemetry_visitors',
        'users',
      ]);
    } finally {
      await fresh.close();
    }
    // A separate PostgreSQL instance in WASM starts in seconds — the vitest default is too little.
  });
});

describe('email tokens', () => {
  it('keep a pending password only together with its browser binding', async () => {
    const userId = await createUser(database.db);
    const insert = (pending: string | null, binding: string | null) =>
      database.db.query(
        'insert into email_tokens (token_hash, user_id, expires_at, pending_password_hash, binding_hash)' +
          " values (sha256(gen_random_uuid()::text::bytea), $1, now() + interval '1 hour', $2, decode($3, 'hex'))",
        [userId, pending, binding],
      );
    await expect(insert('scrypt$hash', null)).rejects.toThrow();
    await expect(insert(null, '00')).rejects.toThrow();
    await insert(null, null);
    await insert('scrypt$hash', '00');
  });
});

describe('anonymous telemetry schema', () => {
  it('preserves Stereometry totals and audience when upgrading the existing recording', async () => {
    const original = await PgliteDatabase.createInMemory();
    const apply = async (migration: string) => original.exec(await readFile(new URL(`./migrations/${migration}`, import.meta.url), 'utf8'));
    try {
      await apply('0008_telemetry.sql');
      await apply('0009_active_browsers.sql');
      await apply('0010_telemetry_visitors.sql');
      await original.exec(`
        insert into telemetry_daily (day, event, count) values
          (current_date - 2, 'application-opened', 70), (current_date - 2, 'scene-edited', 30),
          (current_date - 2, 'solution-prepared', 12),
          (current_date - 1, 'share-created', 5);
        insert into telemetry_visitors (day, browser_hash, country, region)
          values (current_date - 2, sha256('returning'::bytea), 'RU', 'Moscow');
      `);
      await apply('0012_project_analytics.sql');
      expect((await original.query('select project, event, count from telemetry_daily order by day, event')).rows).toEqual([
        { project: 'stereometry', event: 'application-opened', count: 70 },
        { project: 'stereometry', event: 'legacy-scene-edited', count: 30 },
        { project: 'stereometry', event: 'legacy-solution-prepared', count: 12 },
        { project: 'stereometry', event: 'legacy-share-created', count: 5 },
      ]);
      expect(
        (
          await original.query(
            `select project, country, region, browser_hash = sha256('returning'::bytea) as retained from telemetry_visitors`,
          )
        ).rows,
      ).toEqual([{ project: 'stereometry', country: 'RU', region: 'Moscow', retained: true }]);
      expect((await original.query('select * from telemetry_action_browsers')).rows).toEqual([]);
    } finally {
      await original.close();
    }
  });

  it('stores only daily event totals and refuses an unrecognised event', async () => {
    const columns = await database.db.query<{ column_name: string }>(
      "select column_name from information_schema.columns where table_name = 'telemetry_daily' order by ordinal_position",
    );
    expect(columns.rows.map((row) => row.column_name)).toEqual(['day', 'event', 'count', 'project']);

    await expect(
      database.db.query("insert into telemetry_daily (day, event, count) values (current_date, 'unrecognised', 1)"),
    ).rejects.toThrow();
  });

  it('keeps a visitor as a hash, a day, and at most a country and region', async () => {
    const columns = await database.db.query<{ column_name: string }>(
      "select column_name from information_schema.columns where table_name = 'telemetry_visitors' order by ordinal_position",
    );
    expect(columns.rows.map((row) => row.column_name)).toEqual(['day', 'browser_hash', 'country', 'region', 'project']);
    const hash = `'\\x${'00'.repeat(32)}'::bytea`;
    for (const values of [
      "current_date, '\\x00'::bytea, null, null",
      `current_date, ${hash}, 'ru', null`,
      `current_date, ${hash}, null, 'Moscow'`,
      `current_date, ${hash}, 'RU', ''`,
    ]) {
      await expect(
        database.db.query(`insert into telemetry_visitors (day, browser_hash, country, region) values (${values})`),
      ).rejects.toThrow();
    }
    await database.db.query(
      `insert into telemetry_visitors (day, browser_hash, country, region) values (current_date, ${hash}, 'RU', 'Moscow')`,
    );
  });
});

/**
 * A discrepancy of drivers more dangerous than the others: one implementation of `Database`
 * works in tests, the other in production. `pg` returns `int8` as a string by default, PGlite
 * as a number, so both implementations declare the `int8` parsing explicitly
 * (`db/pgDatabase.ts`, `testing/pgliteDatabase.ts`) rather than fixing it at the spot in every reader of `seq`.
 */
describe('value parsing', () => {
  it('returns bigint as a number, not a string', async () => {
    const userId = await createUser(database.db);
    await insertDocument(userId);
    const row = await database.db.query<{ doc_seq: number; documents: number; bytes: number }>(
      'select u.doc_seq, count(d.*) as documents, coalesce(sum(octet_length(d.payload)), 0) as bytes' +
        ' from users u left join documents d on d.user_id = u.id where u.id = $1 group by u.doc_seq',
      [userId],
    );
    const values = row.rows[0];
    // `doc_seq` is a `bigint` column, `count` and `sum` are `int8` expressions: all three the same way.
    expect([typeof values.doc_seq, typeof values.documents, typeof values.bytes]).toEqual(['number', 'number', 'number']);
    expect(values.documents).toBe(1);
  });
});

describe('documents', () => {
  it('keeps a single live draft per user', async () => {
    const userId = await createUser(database.db);
    await insertDocument(userId, { kind: 'draft', documentId: 'draft_1' });
    await expect(insertDocument(userId, { kind: 'draft', documentId: 'draft_2' })).rejects.toThrow();

    // Replacing the draft is deleting the old row and inserting a new one: the draft's documentId changes.
    await database.db.transaction(async (tx) => {
      await tx.query('delete from documents where user_id = $1 and kind = $2', [userId, 'draft']);
      await tx.query(`insert into documents (${DOCUMENT_COLUMNS}) values (${DOCUMENT_VALUES})`, [
        userId,
        'draft',
        'draft_2',
        2,
        'Черновик',
        1,
        '2026-08-10T09:12:03.114Z',
        '2026-08-10T09:12:03.114Z',
        'user',
        '{}',
      ]);
    });
    const drafts = await database.db.query('select document_id from documents where kind = $1', ['draft']);
    expect(drafts.rows).toEqual([{ document_id: 'draft_2' }]);
  });

  it('does not prevent two users from each having their own draft', async () => {
    const first = await createUser(database.db);
    const second = await createUser(database.db);
    await insertDocument(first, { kind: 'draft', documentId: 'draft_1' });
    await insertDocument(second, { kind: 'draft', documentId: 'draft_1' });
    const drafts = await database.db.query('select count(*)::int as n from documents where kind = $1', ['draft']);
    expect(drafts.rows).toEqual([{ n: 2 }]);
  });

  it('requires a payload on a live row and forbids it on a tombstone', async () => {
    const userId = await createUser(database.db);
    await expect(insertDocument(userId, { payload: null })).rejects.toThrow(/payload_present_unless_deleted/);

    await insertDocument(userId);
    await expect(database.db.query('update documents set deleted_at = now() where user_id = $1', [userId])).rejects.toThrow(
      /payload_present_unless_deleted/,
    );

    await database.db.query('update documents set deleted_at = now(), payload = null, seq = seq + 1 where user_id = $1', [userId]);
    const tombstone = await database.db.query('select payload from documents where user_id = $1', [userId]);
    expect(tombstone.rows).toEqual([{ payload: null }]);
  });

  it('measures the limits in UTF-8 bytes, not in characters', async () => {
    const userId = await createUser(database.db);
    // 1024 Cyrillic characters are exactly 2048 bytes, the title limit.
    await insertDocument(userId, { title: 'я'.repeat(1024) });
    await expect(insertDocument(userId, { documentId: 'scene_2', title: 'я'.repeat(1025) })).rejects.toThrow();
    await expect(insertDocument(userId, { documentId: 'scene_3', createdAt: 'я'.repeat(33) })).rejects.toThrow();
  });

  it('rejects a revision out of range', async () => {
    const userId = await createUser(database.db);
    await expect(insertDocument(userId, { revision: 0 })).rejects.toThrow();
    await expect(insertDocument(userId, { revision: 2_147_483_648 })).rejects.toThrow();
  });

  it('decides about documentId the same way as the client check', async () => {
    const userId = await createUser(database.db);
    for (const candidate of ['a', 'A9_-', 'x'.repeat(128), 'x'.repeat(129), '', 'сцена', 'a b', 'a/b', 'a\nb']) {
      const accepted = await database.db
        .query<{ ok: boolean }>('select $1::text ~ $2 as ok', [candidate, '^[A-Za-z0-9_-]{1,128}$'])
        .then((result) => result.rows[0].ok);
      expect([candidate, accepted]).toEqual([candidate, allowed(checkedCloudDocumentId, candidate)]);
      if (accepted) await insertDocument(userId, { documentId: candidate });
      else await expect(insertDocument(userId, { documentId: candidate })).rejects.toThrow();
    }
  });
});

describe('shares', () => {
  it('does not allow an UPDATE of a published snapshot', async () => {
    const ownerId = await createUser(database.db);
    await insertShare(ownerId, 'kZ3rQ1pXbN7fH2sV');
    await expect(database.db.query('update shares set title = $1 where share_id = $2', ['Другое', 'kZ3rQ1pXbN7fH2sV'])).rejects.toThrow(
      /immutable/,
    );
  });

  it('decides about shareId the same way as the client check', async () => {
    const ownerId = await createUser(database.db);
    for (const candidate of ['kZ3rQ1pXbN7fH2sV', 'kZ3rQ1pXbN7fH2s', 'kZ3rQ1pXbN7fH2sVx', 'a/bcdefghijklmno']) {
      const insert = insertShare(ownerId, candidate);
      if (allowed(checkedCloudShareId, candidate)) await insert;
      else await expect(insert).rejects.toThrow();
    }
  });
});

describe('users', () => {
  it('takes the library and sessions with the account, but not the published links', async () => {
    const userId = await createUser(database.db);
    await insertDocument(userId);
    await database.db.query(
      "insert into sessions (token_hash, user_id, expires_at) values (sha256('t'::bytea), $1, now() + interval '1 day')",
      [userId],
    );
    await insertShare(userId, 'kZ3rQ1pXbN7fH2sV');

    await database.db.query('delete from users where id = $1', [userId]);

    const left = await database.db.query(
      'select (select count(*) from documents)::int as documents,' +
        ' (select count(*) from sessions)::int as sessions,' +
        ' (select count(*) from shares)::int as shares,' +
        ' (select count(*) from share_payloads)::int as payloads',
    );
    // The library and sessions are the teacher's personal data and go with them. A publication
    // does not go: a link handed to a class cannot stop working for any reason, so `owner_id`
    // is nulled (`on delete set null`, migration `0003`). The space occupied by publications is
    // not freed by anything — this is the named price of irrevocability.
    expect(left.rows).toEqual([{ documents: 0, sessions: 0, shares: 1, payloads: 1 }]);

    const orphan = await database.db.query('select owner_id, title from shares');
    expect(orphan.rows).toEqual([{ owner_id: null, title: 'Сечение куба' }]);
  });

  it('lets an anonymized snapshot neither be resurrected under a new owner nor change', async () => {
    const userId = await createUser(database.db);
    await insertShare(userId, 'kZ3rQ1pXbN7fH2sV');
    await database.db.query('delete from users where id = $1', [userId]);

    // Nulling the owner is the only `UPDATE` that the immutability trigger lets through, and only
    // in one direction. Assigning someone else's snapshot is impossible.
    const other = await createUser(database.db);
    await expect(database.db.query('update shares set owner_id = $1', [other])).rejects.toThrow(/immutable/);
    await expect(database.db.query('update shares set title = $1', ['Другое'])).rejects.toThrow(/immutable/);
  });
});

function allowed(check: (value: string) => string, candidate: string): boolean {
  try {
    check(candidate);
    return true;
  } catch {
    return false;
  }
}
