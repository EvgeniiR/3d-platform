import { PGlite, types, type Transaction } from '@electric-sql/pglite';

import type { Database, Queryable, QueryResult } from '../db/database';

/**
 * Тот же разбор `bigint`, что и в боевой реализации (`server/db/pgDatabase.ts`): `int8`
 * приходит наружу числом. PGlite и так отдаёт число, но правило объявлено явно и здесь —
 * совпадение типов между тестом и боем не должно держаться на умолчании библиотеки,
 * которое может измениться с её версией.
 */
const PARSERS = { [types.INT8]: Number };

/**
 * Реализация `Database` поверх PGlite — того же PostgreSQL, собранного в WASM.
 *
 * Это не эмуляция: ограничения `CHECK`, частичные уникальные индексы, триггеры и
 * транзакции работают по-настоящему, поэтому интеграционный тест проверяет ровно ту
 * схему, которая поедет в бой. Реализация живёт в `testing/`, потому что нужна только
 * тестам и не должна попасть в боевую сборку.
 */
export class PgliteDatabase implements Database {
  readonly #db: PGlite;

  constructor(db: PGlite) {
    this.#db = db;
  }

  /** Поднимает базу в памяти: каждый вызов — независимый экземпляр. */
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
    // PGlite сам откатывает транзакцию при броске; свой `rollback` здесь только
    // продублировал бы это и мог бы подменить исходную причину сбоя.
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
  // PGlite отдаёт `affectedRows` только для DML, а для `select` оставляет ноль; `pg`
  // наоборот считает `rowCount` длиной выборки. Максимум сводит обе реализации к одному
  // числу — иначе `rowCount === 0` значило бы разное в тестах и в бою.
  return { rows: result.rows, rowCount: Math.max(result.rows.length, result.affectedRows ?? 0) };
}
