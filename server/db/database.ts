/**
 * Database access, about which the rest of the server code knows all it needs to.
 *
 * The interface is deliberately narrow — a query, a multi-statement script and a transaction —
 * because we have two implementations: `pg.Pool` against real PostgreSQL in production and
 * PGlite (the same PostgreSQL built to WASM) in tests. Neither a route nor the migration
 * runner should know what they are connected to: that is what allows running one and the same
 * integration suite against PGlite locally (where there is no Docker) and against real
 * PostgreSQL in CI without a single code change.
 *
 * From this also follows the ban on leaking driver types outward: `QueryResult` is described
 * here and is not imported from `pg`.
 */

export interface QueryResult<Row extends object = Record<string, unknown>> {
  /**
   * Rows as the driver parses them. Both implementations must parse them identically, so
   * driver discrepancies are fixed in them, not at the caller: `int8` (`bigint`, `count`,
   * `sum`) arrives here as a **number** — otherwise `seq` would be a string in production and
   * a number in tests.
   */
  readonly rows: Row[];
  /**
   * The number of affected rows. For a conditional write (`update … where seq = $1`) it is the
   * only source of the "precondition not met" → `409` answer, so both implementations must
   * count it identically.
   */
  readonly rowCount: number;
}

export interface Queryable {
  query<Row extends object = Record<string, unknown>>(
    sql: string,
    params?: readonly unknown[],
  ): Promise<QueryResult<Row>>;

  /**
   * Run a script of several statements without parameters. Migrations need it: a migration
   * file is a script, not a single statement. There are deliberately no parameters —
   * substituting values into multi-statement text would be an invitation to SQL injection.
   */
  exec(sql: string): Promise<void>;
}

export interface Database extends Queryable {
  /**
   * Run work in one transaction. A throw inside `run` rolls it back entirely: the increment of
   * `users.doc_seq`, the document write and the quota check must be atomic, otherwise the
   * counter would drift from the contents of the library.
   */
  transaction<T>(run: (tx: Queryable) => Promise<T>): Promise<T>;

  close(): Promise<void>;
}
