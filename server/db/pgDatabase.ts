import pg from 'pg';

import type { Database, Queryable, QueryResult } from './database';

/**
 * `bigint` (`int8`) приходит наружу числом, а не строкой.
 *
 * По умолчанию `pg` отдаёт `int8` строкой — не всякое 64-битное целое помещается в
 * `number`, — а PGlite отдаёт число. Расхождение самое опасное из возможных: одна
 * реализация работает в тестах, другая в бою, и `row.seq === 1` молча оказывается ложью
 * ровно там, где тест зелёный. Правило объявляется один раз здесь и повторяется в
 * `server/testing/pgliteDatabase.ts`, чтобы обе реализации давали один и тот же тип.
 *
 * Потери точности это не создаёт: `int8` в схеме — это `users.doc_seq`, `documents.seq` и
 * счётчики `count`/`sum`; первый растёт по единице на запись, остальные считают строки
 * одного пользователя. До 2^53 отсюда не добраться ни одному из них.
 */
pg.types.setTypeParser(pg.types.builtins.INT8, Number);

/**
 * Боевая реализация `Database` поверх пула соединений `pg`.
 *
 * Пул, а не одиночное соединение: Fastify обслуживает запросы параллельно, а транзакция
 * обязана занимать одно соединение целиком — иначе `begin` одного запроса накроет запись
 * другого.
 */
export class PgDatabase implements Database {
  readonly #pool: pg.Pool;

  constructor(pool: pg.Pool) {
    this.#pool = pool;
  }

  static fromUrl(connectionString: string): PgDatabase {
    return new PgDatabase(new pg.Pool({ connectionString }));
  }

  query<Row extends object = Record<string, unknown>>(
    sql: string,
    params?: readonly unknown[],
  ): Promise<QueryResult<Row>> {
    return runQuery(this.#pool, sql, params);
  }

  async exec(sql: string): Promise<void> {
    await this.#pool.query(sql);
  }

  async transaction<T>(run: (tx: Queryable) => Promise<T>): Promise<T> {
    const client = await this.#pool.connect();
    try {
      await client.query('begin');
      const result = await run(clientQueryable(client));
      await client.query('commit');
      return result;
    } catch (error) {
      // Откат не должен подменять исходную причину сбоя: наружу уходит она.
      await client.query('rollback').catch(() => undefined);
      throw error;
    } finally {
      client.release();
    }
  }

  async close(): Promise<void> {
    await this.#pool.end();
  }
}

function clientQueryable(client: pg.PoolClient): Queryable {
  return {
    query: (sql, params) => runQuery(client, sql, params),
    exec: async (sql) => {
      await client.query(sql);
    },
  };
}

async function runQuery<Row extends object>(
  executor: pg.Pool | pg.PoolClient,
  sql: string,
  params?: readonly unknown[],
): Promise<QueryResult<Row>> {
  const result = await executor.query(sql, params ? [...params] : undefined);
  // `pg` отдаёт `rowCount: null` для операторов, у которых счётчика строк нет вовсе.
  return { rows: result.rows as Row[], rowCount: result.rowCount ?? 0 };
}
