import { afterAll, afterEach, beforeAll } from 'vitest';
import type { FastifyInstance, FastifyServerOptions } from 'fastify';

import { createApp } from '../app';
import type { ServerConfig } from '../config';
import type { Database } from '../db/database';
import { migrate } from '../db/migrate';
import { PgliteDatabase } from './pgliteDatabase';

/**
 * Обвязка интеграционных тестов сервера.
 *
 * Как пользоваться:
 *
 * ```ts
 * const database = useTestDatabase();
 *
 * it('пишет сцену', async () => {
 *   const app = await createTestApp(database.db);
 *   const response = await app.inject({ method: 'GET', url: '/api/health' });
 *   expect(response.statusCode).toBe(200);
 * });
 * ```
 *
 * Экземпляр PGlite поднимается один раз на файл (старт занимает секунды), а изоляция
 * между тестами достигается очисткой таблиц после каждого. Транзакция с откатом на роль
 * изоляции не годится: серверный код открывает собственные транзакции, а вложенных
 * транзакций в PostgreSQL нет.
 */

export interface TestDatabase extends Database {
  /** Очищает данные, оставляя схему и отметки применённых миграций. */
  truncateAll(): Promise<void>;
}

/** Чистая база с применёнными миграциями. Закрывать обязан вызывающий. */
export async function createTestDatabase(): Promise<TestDatabase> {
  const db = await PgliteDatabase.createInMemory();
  await migrate(db);
  return Object.assign(db, { truncateAll: () => truncateAll(db) });
}

export interface TestDatabaseHandle {
  readonly db: TestDatabase;
}

/**
 * Регистрирует хуки vitest и отдаёт доступ к базе. Вызывается в теле `describe` или на
 * верхнем уровне файла — но не внутри `it`.
 */
export function useTestDatabase(): TestDatabaseHandle {
  let database: TestDatabase | null = null;

  // Запас по времени: старт PostgreSQL в WASM занимает секунды и заметно зависит от
  // загрузки машины, а падение по таймауту выглядело бы как ошибка теста.
  beforeAll(async () => {
    database = await createTestDatabase();
  }, 60_000);

  afterEach(async () => {
    await database?.truncateAll();
  });

  afterAll(async () => {
    await database?.close();
    database = null;
  });

  return {
    get db(): TestDatabase {
      if (!database) throw new Error('useTestDatabase(): база доступна только внутри теста или хука после beforeAll');
      return database;
    },
  };
}

/**
 * Конфигурация тестового приложения. `databaseUrl` здесь фиктивен: база приходит в
 * фабрику готовым объектом, строка подключения нужна только боевой точке входа.
 */
export const TEST_CONFIG: ServerConfig = {
  nodeEnv: 'test',
  host: '127.0.0.1',
  port: 0,
  logLevel: 'silent',
  databaseUrl: 'postgres://pglite/in-memory',
  publicOrigin: 'http://localhost:5173',
};

export interface TestAppOptions {
  readonly config?: Partial<ServerConfig>;
  /** По умолчанию журнал выключен; тест, проверяющий запись в журнал, передаёт свой поток. */
  readonly logger?: FastifyServerOptions['logger'];
}

export function createTestApp(db: Database, options: TestAppOptions = {}): Promise<FastifyInstance> {
  return createApp({
    db,
    config: { ...TEST_CONFIG, ...options.config },
    logger: options.logger ?? false,
  });
}

async function truncateAll(db: Database): Promise<void> {
  const tables = await db.query<{ tablename: string }>(
    "select tablename from pg_tables where schemaname = 'public' and tablename <> 'schema_migrations'",
  );
  if (tables.rows.length === 0) return;
  const names = tables.rows.map((row) => `"${row.tablename}"`).join(', ');
  // `cascade` нужен из-за внешних ключей на `users`; `restart identity` возвращает
  // последовательности в исходное состояние, чтобы порядок тестов не влиял на значения.
  await db.exec(`truncate ${names} restart identity cascade`);
}
