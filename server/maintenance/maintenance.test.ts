import { randomBytes } from 'node:crypto';
import { describe, expect, it } from 'vitest';

import type { Database, Queryable, QueryResult } from '../db/database';
import { useTestDatabase } from '../testing/harness';
import { type MaintenanceLogger, runMaintenance, startMaintenance } from './maintenance';
import { TOMBSTONE_HORIZON_DAYS } from './tombstones';
import { ACTIVE_BROWSER_RETENTION_DAYS } from '../telemetry';

/**
 * Обслуживание проверяется прямым вызовом, а не ожиданием таймера: расписание существует
 * отдельно от работы именно для этого. Отдельно проверяется само расписание — но на базе,
 * которая ничего не делает, чтобы тест измерял повторяемость прогонов, а не скорость
 * PostgreSQL.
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

async function createUser(): Promise<string> {
  const inserted = await database.db.query<{ id: string }>(
    'insert into users (email, email_verified)'
    + " values (gen_random_uuid()::text || '@example.test', true) returning id",
  );
  return inserted.rows[0]!.id;
}

async function createSession(userId: string, expiresAt: Date): Promise<void> {
  await database.db.query(
    'insert into sessions (token_hash, user_id, expires_at) values ($1, $2, $3)',
    [randomBytes(32), userId, expiresAt],
  );
}

async function sessionCount(): Promise<number> {
  const found = await database.db.query<{ count: number }>('select count(*) as count from sessions');
  return found.rows[0]!.count;
}

const HOUR_MS = 60 * 60 * 1000;

describe('прогон обслуживания', () => {
  it('убирает просроченные сессии и оставляет действующие', async () => {
    const userId = await createUser();
    await createSession(userId, new Date(Date.now() - HOUR_MS));
    await createSession(userId, new Date(Date.now() - 30 * 24 * HOUR_MS));
    await createSession(userId, new Date(Date.now() + HOUR_MS));

    const report = await runMaintenance({ db: database.db, log: SILENT });

    expect(report.sessions).toBe(2);
    expect(await sessionCount()).toBe(1);
  });

  it('собирает tombstone старше горизонта и пишет об этом в журнал', async () => {
    const userId = await createUser();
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
    expect(log.lines.map((line) => line.message)).toContain('собраны tombstone старше горизонта');
  });

  it('молчит, когда убирать нечего', async () => {
    const log = recordingLogger();
    const report = await runMaintenance({ db: database.db, log });

    expect(report).toEqual({ tombstones: { collected: 0, batches: 0, truncated: false }, sessions: 0, abandoned: 0, viewReceipts: 0, activeBrowsers: 0 });
    expect(log.lines).toEqual([]);
    expect(log.errors).toEqual([]);
  });



  it('keeps active-browser hashes for the report horizon and removes older rows', async () => {
    await database.db.query(
      'insert into telemetry_active_browsers (day, browser_hash) values (current_date - $1::integer, $2), (current_date - $3::integer, $4)',
      [ACTIVE_BROWSER_RETENTION_DAYS - 1, randomBytes(32), ACTIVE_BROWSER_RETENTION_DAYS, randomBytes(32)],
    );

    const report = await runMaintenance({ db: database.db, log: SILENT });

    expect(report.activeBrowsers).toBe(1);
    const remaining = await database.db.query<{ count: number }>('select count(*) as count from telemetry_active_browsers');
    expect(remaining.rows[0]?.count).toBe(1);
  });

  it('переживает сбой одной части: вторая выполняется, отказ уходит в журнал', async () => {
    const userId = await createUser();
    await createSession(userId, new Date(Date.now() - HOUR_MS));

    // Сборка tombstone падает целиком: сервер от этого не должен ни упасть, ни забыть
    // про сессии — иначе одна неисправность останавливала бы всё обслуживание сразу.
    const broken = failingDatabase(database.db, { transaction: true });
    const log = recordingLogger();

    const report = await runMaintenance({ db: broken, log });

    expect(report.tombstones).toBeNull();
    expect(report.sessions).toBe(1);
    expect(await sessionCount()).toBe(0);
    expect(log.errors.map((line) => line.message)).toEqual(['сборка tombstone не удалась']);
  });

  it('не бросает, даже когда база недоступна целиком', async () => {
    const broken = failingDatabase(database.db, { transaction: true, query: true });
    const log = recordingLogger();

    const report = await runMaintenance({ db: broken, log });

    expect(report).toEqual({ tombstones: null, sessions: null, abandoned: null, viewReceipts: null, activeBrowsers: null });
    expect(log.errors.map((line) => line.message)).toEqual([
      'сборка tombstone не удалась',
      'уборка просроченных сессий не удалась',
      'уборка брошенных заготовок не удалась',
      'Publication view receipt collection failed',
      'Active-browser hash collection failed',
    ]);
  });
});

describe('расписание обслуживания', () => {
  it('повторяет прогоны и перестаёт после остановки', async () => {
    let runs = 0;
    // База-заглушка: расписание проверяется по числу прогонов, а не по их последствиям.
    const idle = idleDatabase(() => {
      runs += 1;
    });

    const handle = startMaintenance({ db: idle, log: SILENT, startDelayMs: 1, intervalMs: 1 });
    await waitFor(() => runs >= 3);
    handle.stop();

    // Прогон, уже начавшийся к моменту остановки, досматривается до конца — поэтому
    // отсчёт берётся после него, а не до.
    await delay(20);
    const afterStop = runs;
    await delay(50);
    expect(runs).toBe(afterStop);
  });

  it('не начинает первый прогон раньше своей задержки', async () => {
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
    if (Date.now() > deadline) throw new Error('условие не наступило за отведённое время');
    await delay(1);
  }
}

const EMPTY: QueryResult<never> = { rows: [], rowCount: 0 };

function empty<Row extends object>(): QueryResult<Row> {
  return EMPTY as unknown as QueryResult<Row>;
}

/** База, которая ничего не хранит и считает прогоны по последнему шагу обслуживания. */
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

/** База, у которой отказывают выбранные операции: сбой обслуживания — обычное событие. */
function failingDatabase(db: Database, broken: { query?: boolean; transaction?: boolean }): Database {
  return {
    query<Row extends object>(sql: string, params?: readonly unknown[]): Promise<QueryResult<Row>> {
      if (broken.query) return Promise.reject(new Error('база недоступна'));
      return db.query<Row>(sql, params);
    },
    exec: (sql: string) => db.exec(sql),
    transaction<T>(run: (tx: Queryable) => Promise<T>): Promise<T> {
      if (broken.transaction) return Promise.reject(new Error('база недоступна'));
      return db.transaction(run);
    },
    close: () => db.close(),
  };
}

/**
 * Заготовки аккаунтов, по которым не перешли.
 *
 * Их заводит «пришлите ссылку» на незнакомый адрес, и сделать это может кто угодно, зная
 * чужую почту. Без уборки они копятся вечно.
 */
describe('брошенные заготовки', () => {
  async function makeAccount(fields: {
    verified?: boolean;
    password?: string | null;
    ageMs?: number;
  } = {}): Promise<string> {
    const inserted = await database.db.query<{ id: string }>(
      'insert into users (email, email_verified, password_hash, created_at)'
      + " values (gen_random_uuid()::text || '@example.test', $1, $2, $3) returning id",
      [fields.verified ?? false, fields.password ?? null, new Date(Date.now() - (fields.ageMs ?? 0))],
    );
    return inserted.rows[0]!.id;
  }

  const DAY = 24 * 60 * 60 * 1000;

  it('убирает только те, которыми нельзя воспользоваться ни одним способом', async () => {
    const abandoned = await makeAccount({ ageMs: 2 * DAY });
    const fresh = await makeAccount({ ageMs: 60 * 1000 });
    const withPassword = await makeAccount({ ageMs: 2 * DAY, password: 'scrypt$32768$8$1$c29s$aGFzaA' });
    const verified = await makeAccount({ ageMs: 2 * DAY, verified: true });
    const withIdentity = await makeAccount({ ageMs: 2 * DAY });
    await database.db.query(
      "insert into identities (provider, provider_user_id, user_id) values ('google', 'g-1', $1)",
      [withIdentity],
    );

    const report = await runMaintenance({ db: database.db, log: SILENT, abandonedAfterMs: DAY });
    expect(report.abandoned).toBe(1);

    const left = await database.db.query<{ id: string }>('select id from users');
    const ids = left.rows.map((row) => row.id);
    expect(ids).not.toContain(abandoned);
    // Свежая заготовка ещё ждёт своего письма; у остальных есть чем войти.
    expect(ids).toEqual(expect.arrayContaining([fresh, withPassword, verified, withIdentity]));
  });
});

/**
 * Уборка обязана щадить всё, в чём что-то есть.
 *
 * `created_at` — время заведения строки, а не последней просьбы о ссылке: повторное
 * «пришлите ссылку» переиспользует ту же заготовку.
 */
describe('уборка щадит непустое', () => {
  const DAY = 24 * 60 * 60 * 1000;

  it('не трогает старую заготовку с непогашенной ссылкой', async () => {
    const inserted = await database.db.query<{ id: string }>(
      "insert into users (email, email_verified, created_at)"
      + " values (gen_random_uuid()::text || '@example.test', false, $1) returning id",
      [new Date(Date.now() - 3 * DAY)],
    );
    const userId = inserted.rows[0]!.id;
    await database.db.query(
      "insert into email_tokens (token_hash, user_id, expires_at) values ($1, $2, now() + interval '1 hour')",
      [Buffer.from('свежая ссылка на старой заготовке'), userId],
    );

    const report = await runMaintenance({ db: database.db, log: SILENT, abandonedAfterMs: DAY });
    expect(report.abandoned).toBe(0);
    const left = await database.db.query<{ n: number }>('select count(*)::int as n from users');
    expect(left.rows[0]!.n).toBe(1);
  });

  it('не трогает аккаунт с работой, даже если войти в него нечем', async () => {
    const inserted = await database.db.query<{ id: string }>(
      "insert into users (email, email_verified, created_at)"
      + " values (gen_random_uuid()::text || '@example.test', false, $1) returning id",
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
