import { randomBytes } from 'node:crypto';
import { describe, expect, it } from 'vitest';

import type { Database, Queryable, QueryResult } from '../db/database';
import { useTestDatabase } from '../testing/harness';
import { type MaintenanceLogger, runMaintenance, startMaintenance } from './maintenance';
import { TOMBSTONE_HORIZON_DAYS } from './tombstones';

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
    'insert into users (display_name) values ($1) returning id',
    ['Учитель'],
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

    expect(report).toEqual({ tombstones: { collected: 0, batches: 0, truncated: false }, sessions: 0 });
    expect(log.lines).toEqual([]);
    expect(log.errors).toEqual([]);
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

    expect(report).toEqual({ tombstones: null, sessions: null });
    expect(log.errors.map((line) => line.message)).toEqual([
      'сборка tombstone не удалась',
      'уборка просроченных сессий не удалась',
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
