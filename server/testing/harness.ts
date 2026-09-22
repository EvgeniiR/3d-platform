import { afterAll, afterEach, beforeAll } from 'vitest';
import type { FastifyInstance, FastifyServerOptions } from 'fastify';

import { createApp } from '../app';
import type { ServerConfig } from '../config';
import type { Database } from '../db/database';
import { migrate } from '../db/migrate';
import type { Locator } from '../geo';
import type { Letter, Mailer } from '../mail/mailer';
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
  adminEmail: null,
  geoDatabase: null,
  // Почта в тестах не настраивается: письма собирает `collectingMailer`, и настоящий SMTP
  // не понадобился бы даже при желании — сети в прогоне нет.
  mail: null,
};

/**
 * Почтовый ящик теста. Письма проверяются как обычные данные: пришло ли, кому, и какая в
 * нём ссылка — токен иначе неоткуда взять, ведь наружу он уходит только письмом.
 */
export interface CollectedMail extends Mailer {
  readonly letters: Letter[];
  /** Последнее письмо на этот адрес; `undefined` — не приходило ни одного. */
  lastTo(address: string): Letter | undefined;
  /** Первая ссылка из последнего письма: то, по чему учитель и переходит. */
  linkTo(address: string): string | null;
}

export function collectingMailer(): CollectedMail {
  const letters: Letter[] = [];
  return {
    letters,
    async send(letter) {
      letters.push(letter);
    },
    lastTo(address) {
      return [...letters].reverse().find((letter) => letter.to === address);
    },
    linkTo(address) {
      const text = this.lastTo(address)?.text ?? '';
      return /https?:\/\/\S+/.exec(text)?.[0] ?? null;
    },
  };
}

export interface TestAppOptions {
  readonly config?: Partial<ServerConfig>;
  readonly mailer?: Mailer;
  readonly locate?: Locator;
  /** По умолчанию журнал выключен; тест, проверяющий запись в журнал, передаёт свой поток. */
  readonly logger?: FastifyServerOptions['logger'];
}

export function createTestApp(db: Database, options: TestAppOptions = {}): Promise<FastifyInstance> {
  return createApp({
    db,
    config: { ...TEST_CONFIG, ...options.config },
    mailer: options.mailer,
    locate: options.locate,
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
