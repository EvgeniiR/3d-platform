import pg from 'pg';

import type { Database, Queryable, QueryResult } from './database';

/**
 * `bigint` (`int8`) comes out as a number, not a string.
 *
 * By default `pg` returns `int8` as a string — not every 64-bit integer fits into a
 * `number` — while PGlite returns a number. The discrepancy is the most dangerous possible:
 * one implementation works in tests, the other in production, and `row.seq === 1` silently
 * turns out false exactly where the test is green. The rule is declared once here and
 * repeated in `server/testing/pgliteDatabase.ts`, so that both implementations give the same type.
 *
 * This creates no loss of precision: the `int8` in the schema are `users.doc_seq`,
 * `documents.seq` and the `count`/`sum` counters; the first grows by one per write, the
 * others count the rows of one user. None of them can get anywhere near 2^53.
 */
pg.types.setTypeParser(pg.types.builtins.INT8, Number);

/**
 * The production implementation of `Database` over a `pg` connection pool.
 *
 * A pool, not a single connection: Fastify serves requests in parallel, and a transaction
 * must occupy one connection entirely — otherwise one request's `begin` would cover another's write.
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
      // A rollback must not replace the original cause of the failure: it is what goes outward.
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
  // `pg` returns `rowCount: null` for statements that have no row counter at all.
  return { rows: result.rows as Row[], rowCount: result.rowCount ?? 0 };
}
