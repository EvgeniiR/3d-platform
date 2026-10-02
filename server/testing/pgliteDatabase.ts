import { PGlite, types, type Transaction } from '@electric-sql/pglite';

import type { Database, Queryable, QueryResult } from '../db/database';

/**
 * The same `bigint` parsing as in the production implementation (`server/db/pgDatabase.ts`):
 * `int8` comes out as a number. PGlite returns a number anyway, but the rule is declared
 * explicitly here too — the match of types between test and production must not rest on a
 * library default that may change with its version.
 */
const PARSERS = { [types.INT8]: Number };

/**
 * An implementation of `Database` over PGlite — the same PostgreSQL built to WASM.
 *
 * This is not an emulation: `CHECK` constraints, partial unique indexes, triggers and
 * transactions work for real, so an integration test checks exactly the schema that will go
 * to production. The implementation lives in `testing/` because only the tests need it and it
 * must not get into the production build.
 */
export class PgliteDatabase implements Database {
  readonly #db: PGlite;

  constructor(db: PGlite) {
    this.#db = db;
  }

  /** Starts an in-memory database: every call is an independent instance. */
  static async createInMemory(): Promise<PgliteDatabase> {
    return new PgliteDatabase(await PGlite.create({ parsers: PARSERS }));
  }

  query<Row extends object = Record<string, unknown>>(
    sql: string,
    params?: readonly unknown[],
  ): Promise<QueryResult<Row>> {
    return runQuery(this.#db, sql, params);
  }

  async exec(sql: string): Promise<void> {
    await this.#db.exec(sql);
  }

  async transaction<T>(run: (tx: Queryable) => Promise<T>): Promise<T> {
    let result!: T;
    // PGlite rolls the transaction back by itself on a throw; our own `rollback` here would
    // only duplicate that and could replace the original cause of the failure.
    await this.#db.transaction(async (tx) => {
      result = await run(wrap(tx));
    });
    return result;
  }

  async close(): Promise<void> {
    await this.#db.close();
  }
}

function wrap(tx: Transaction): Queryable {
  return {
    query: (sql, params) => runQuery(tx, sql, params),
    exec: async (sql) => {
      await tx.exec(sql);
    },
  };
}

interface PgliteQueryable {
  query<Row>(sql: string, params?: unknown[]): Promise<{ rows: Row[]; affectedRows?: number }>;
}

async function runQuery<Row extends object>(
  executor: PgliteQueryable,
  sql: string,
  params?: readonly unknown[],
): Promise<QueryResult<Row>> {
  const result = await executor.query<Row>(sql, params ? [...params] : undefined);
  // PGlite returns `affectedRows` only for DML and leaves zero for `select`; `pg` on the
  // contrary counts `rowCount` as the length of the selection. The maximum brings both
  // implementations to one number — otherwise `rowCount === 0` would mean different things in tests and in production.
  return { rows: result.rows, rowCount: Math.max(result.rows.length, result.affectedRows ?? 0) };
}
