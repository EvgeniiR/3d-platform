import { randomBytes } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import type { Database, Queryable, QueryResult } from '../db/database';
import { createSession, createUser, useTestDatabase } from '../testing/harness';
import { type MaintenanceLogger, runMaintenance, startMaintenance } from './maintenance';
import { TOMBSTONE_HORIZON_DAYS } from './tombstones';
import { VISITOR_RETENTION_DAYS } from '../telemetry';

/**
 * The maintenance is checked by a direct call, not by waiting for the timer: the schedule
 * exists separately from the work for exactly this reason. The schedule itself is checked
 * separately — but on a database that does nothing, so that the test measures the repeatability
 * of runs, not the speed of PostgreSQL.
 */

const database = useTestDatabase();

const SILENT = { info: () => undefined, error: () => undefined };

interface LogLine {
  readonly details: Record<string, unknown>;
  readonly message: string;
}

interface RecordingLogger extends MaintenanceLogger {
  readonly lines: LogLine[];
  readonly errors: LogLine[];
}

function recordingLogger(): RecordingLogger {
  const lines: LogLine[] = [];
  const errors: LogLine[] = [];
  return {
    lines,
    errors,
    info: (details, message) => {
      lines.push({ details, message });
    },
    error: (details, message) => {
      errors.push({ details, message });
    },
  };
}

async function sessionCount(): Promise<number> {
  const found = await database.db.query<{ count: number }>('select count(*) as count from sessions');
  return found.rows[0]!.count;
}

const HOUR_MS = 60 * 60 * 1000;

describe('maintenance run', () => {
  it('removes expired sessions and keeps the live ones', async () => {
    const userId = await createUser(database.db);
    await createSession(database.db, userId, { expiresAt: new Date(Date.now() - HOUR_MS) });
    await createSession(database.db, userId, { expiresAt: new Date(Date.now() - 30 * 24 * HOUR_MS) });
    await createSession(database.db, userId, { expiresAt: new Date(Date.now() + HOUR_MS) });

    const report = await runMaintenance({ db: database.db, log: SILENT });

    expect(report.sessions).toBe(2);
    expect(await sessionCount()).toBe(1);
  });

  it('collects tombstones older than the horizon and logs it', async () => {
    const userId = await createUser(database.db);
    await database.db.query(
      `insert into documents (user_id, kind, document_id, seq, deleted_at, title, revision,
                              created_at, updated_at, source, payload)
       values ($1, 'scene', 'scene_1', 1, now() - ($2::int * interval '1 day'), 'Сцена', 1,
               '2026-01-01T00:00:00.000Z', '2026-01-01T00:00:00.000Z', 'test', null)`,
      [userId, TOMBSTONE_HORIZON_DAYS + 1],
    );

    const log = recordingLogger();
    const report = await runMaintenance({ db: database.db, log });

    expect(report.tombstones).toEqual({ collected: 1, batches: 1, truncated: false });
    expect(log.errors).toEqual([]);
    expect(log.lines.map((line) => line.message)).toContain('tombstones older than the horizon collected');
  });

  it('stays silent when there is nothing to clean', async () => {
    const log = recordingLogger();
    const report = await runMaintenance({ db: database.db, log });

    expect(report).toEqual({
      tombstones: { collected: 0, batches: 0, truncated: false },
      sessions: 0,
      abandoned: 0,
      viewReceipts: 0,
      visitors: 0,
    });
    expect(log.lines).toEqual([]);
    expect(log.errors).toEqual([]);
  });

  it('expires visitor, action and language change hashes and preserves the daily totals', async () => {
    await database.db.query(
      'insert into telemetry_visitors (day, browser_hash) values (current_date - $1::integer, $2), (current_date - $3::integer, $4)',
      [VISITOR_RETENTION_DAYS - 1, randomBytes(32), VISITOR_RETENTION_DAYS, randomBytes(32)],
    );
    await database.db.exec(`
      insert into telemetry_daily (project, day, event, count)
      select 'motion', day, 'playback-started', 1 from telemetry_visitors;
      insert into telemetry_action_browsers (project, day, event, browser_hash)
      select 'motion', day, 'playback-started', browser_hash from telemetry_visitors;
      insert into telemetry_language_change_browsers (day, browser_hash)
      select day, browser_hash from telemetry_visitors;
    `);

    const report = await runMaintenance({ db: database.db, log: SILENT });

    expect(report.visitors).toBe(3);
    const remaining = await database.db.query(`select
      (select count(*) from telemetry_visitors) as visitors,
      (select count(*) from telemetry_action_browsers) as actions,
      (select count(*) from telemetry_language_change_browsers) as language_changes,
      (select count(*) from telemetry_daily) as totals`);
    expect(remaining.rows).toEqual([{ visitors: 1, actions: 1, language_changes: 1, totals: 2 }]);
  });

  it('survives the failure of one part: the other runs, the failure goes to the log', async () => {
    const userId = await createUser(database.db);
    await createSession(database.db, userId, { expiresAt: new Date(Date.now() - HOUR_MS) });

    // The tombstone collection fails entirely: the server must neither crash because of it nor
    // forget about the sessions — otherwise one fault would stop all the maintenance at once.
    const broken = failingDatabase(database.db, { transaction: true });
    const log = recordingLogger();

    const report = await runMaintenance({ db: broken, log });

    expect(report.tombstones).toBeNull();
    expect(report.sessions).toBe(1);
    expect(await sessionCount()).toBe(0);
    expect(log.errors.map((line) => line.message)).toEqual(['tombstone collection failed']);
  });

  it('does not throw even when the database is entirely unavailable', async () => {
    const broken = failingDatabase(database.db, { transaction: true, query: true });
    const log = recordingLogger();

    const report = await runMaintenance({ db: broken, log });

    expect(report).toEqual({ tombstones: null, sessions: null, abandoned: null, viewReceipts: null, visitors: null });
    expect(log.errors.map((line) => line.message)).toEqual([
      'tombstone collection failed',
      'cleanup of expired sessions failed',
      'cleanup of abandoned account stubs failed',
      'Publication view receipt collection failed',
      'Telemetry hash collection failed',
    ]);
  });
});

describe('maintenance schedule', () => {
  it('repeats runs and stops after the stop', async () => {
    let runs = 0;
    // A stub database: the schedule is checked by the number of runs, not by their consequences.
    const idle = idleDatabase(() => {
      runs += 1;
    });

    const handle = startMaintenance({ db: idle, log: SILENT, startDelayMs: 1, intervalMs: 1 });
    await waitFor(() => runs >= 3);
    handle.stop();

    // A run that has already begun by the time of the stop is allowed to finish — so the count
    // is taken after it, not before.
    await delay(20);
    const afterStop = runs;
    await delay(50);
    expect(runs).toBe(afterStop);
  });

  it('does not start the first run before its delay', async () => {
    let runs = 0;
    const idle = idleDatabase(() => {
      runs += 1;
    });

    const handle = startMaintenance({ db: idle, log: SILENT, startDelayMs: 10_000, intervalMs: 10_000 });
    await delay(30);
    handle.stop();

    expect(runs).toBe(0);
  });
});

function delay(ms: number): Promise<void> {
  return new Promise((resolve) => {
    setTimeout(resolve, ms);
  });
}

async function waitFor(condition: () => boolean, timeoutMs = 2000): Promise<void> {
  const deadline = Date.now() + timeoutMs;
  while (!condition()) {
    if (Date.now() > deadline) throw new Error('the condition did not occur within the allotted time');
    await delay(1);
  }
}

const EMPTY: QueryResult<never> = { rows: [], rowCount: 0 };

function empty<Row extends object>(): QueryResult<Row> {
  return EMPTY as unknown as QueryResult<Row>;
}

/** A database that stores nothing and counts runs by the last maintenance step. */
function idleDatabase(onSessionsCleanup: () => void): Database {
  return {
    async query<Row extends object>(sql: string): Promise<QueryResult<Row>> {
      if (sql.includes('sessions')) onSessionsCleanup();
      return empty<Row>();
    },
    exec: async () => undefined,
    transaction<T>(run: (tx: Queryable) => Promise<T>): Promise<T> {
      return run({ query: async <Row extends object>() => empty<Row>(), exec: async () => undefined });
    },
    close: async () => undefined,
  };
}

/** A database whose chosen operations fail: a maintenance failure is an ordinary event. */
function failingDatabase(db: Database, broken: { query?: boolean; transaction?: boolean }): Database {
  return {
    query<Row extends object>(sql: string, params?: readonly unknown[]): Promise<QueryResult<Row>> {
      if (broken.query) return Promise.reject(new Error('database unavailable'));
      return db.query<Row>(sql, params);
    },
    exec: (sql: string) => db.exec(sql),
    transaction<T>(run: (tx: Queryable) => Promise<T>): Promise<T> {
      if (broken.transaction) return Promise.reject(new Error('database unavailable'));
      return db.transaction(run);
    },
    close: () => db.close(),
  };
}

/**
 * Account stubs that were never followed through.
 *
 * They are created by "send me the link" to an unfamiliar address, and anyone who knows
 * someone else's email can do that. Without cleanup they pile up forever.
 */
describe('abandoned stubs', () => {
  async function makeAccount(
    fields: {
      verified?: boolean;
      password?: string | null;
      ageMs?: number;
    } = {},
  ): Promise<string> {
    const inserted = await database.db.query<{ id: string }>(
      'insert into users (email, email_verified, password_hash, created_at)' +
        " values (gen_random_uuid()::text || '@example.test', $1, $2, $3) returning id",
      [fields.verified ?? false, fields.password ?? null, new Date(Date.now() - (fields.ageMs ?? 0))],
    );
    return inserted.rows[0]!.id;
  }

  const DAY = 24 * 60 * 60 * 1000;

  it('removes only those that cannot be used in any way', async () => {
    const abandoned = await makeAccount({ ageMs: 2 * DAY });
    const fresh = await makeAccount({ ageMs: 60 * 1000 });
    const withPassword = await makeAccount({ ageMs: 2 * DAY, password: 'scrypt$32768$8$1$c29s$aGFzaA' });
    const verified = await makeAccount({ ageMs: 2 * DAY, verified: true });
    const withIdentity = await makeAccount({ ageMs: 2 * DAY });
    await database.db.query("insert into identities (provider, provider_user_id, user_id) values ('google', 'g-1', $1)", [withIdentity]);

    const report = await runMaintenance({ db: database.db, log: SILENT, abandonedAfterMs: DAY });
    expect(report.abandoned).toBe(1);

    const left = await database.db.query<{ id: string }>('select id from users');
    const ids = left.rows.map((row) => row.id);
    expect(ids).not.toContain(abandoned);
    // A fresh stub is still waiting for its letter; the others have something to sign in with.
    expect(ids).toEqual(expect.arrayContaining([fresh, withPassword, verified, withIdentity]));
  });
});

/**
 * The cleanup must spare everything that has anything in it.
 *
 * `created_at` is the time the row was created, not of the last request for a link: a repeated
 * "send me the link" reuses the same stub.
 */
describe('the cleanup spares the non-empty', () => {
  const DAY = 24 * 60 * 60 * 1000;

  it('does not touch an old stub with an unconsumed link', async () => {
    const inserted = await database.db.query<{ id: string }>(
      'insert into users (email, email_verified, created_at)' +
        " values (gen_random_uuid()::text || '@example.test', false, $1) returning id",
      [new Date(Date.now() - 3 * DAY)],
    );
    const userId = inserted.rows[0]!.id;
    await database.db.query("insert into email_tokens (token_hash, user_id, expires_at) values ($1, $2, now() + interval '1 hour')", [
      Buffer.from('fresh link on an old stub'),
      userId,
    ]);

    const report = await runMaintenance({ db: database.db, log: SILENT, abandonedAfterMs: DAY });
    expect(report.abandoned).toBe(0);
    const left = await database.db.query<{ n: number }>('select count(*)::int as n from users');
    expect(left.rows[0]!.n).toBe(1);
  });

  it('does not touch an account with work even if there is no way to sign in to it', async () => {
    const inserted = await database.db.query<{ id: string }>(
      'insert into users (email, email_verified, created_at)' +
        " values (gen_random_uuid()::text || '@example.test', false, $1) returning id",
      [new Date(Date.now() - 3 * DAY)],
    );
    const userId = inserted.rows[0]!.id;
    await database.db.query(
      `insert into documents (user_id, kind, document_id, seq, title, revision,
                              created_at, updated_at, source, payload)
       values ($1, 'scene', 'scene_1', 1, 'Сцена', 1,
               '2026-01-01T00:00:00.000Z', '2026-01-01T00:00:00.000Z', 'test', '{}')`,
      [userId],
    );

    const report = await runMaintenance({ db: database.db, log: SILENT, abandonedAfterMs: DAY });
    expect(report.abandoned).toBe(0);
    const documents = await database.db.query<{ n: number }>('select count(*)::int as n from documents');
    expect(documents.rows[0]!.n).toBe(1);
  });
});
