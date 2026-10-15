import { createHash, randomBytes } from 'node:crypto';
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
 * Wiring for the server's integration tests.
 *
 * How to use:
 *
 * ```ts
 * const database = useTestDatabase();
 *
 * it('writes a scene', async () => {
 *   const app = await createTestApp(database.db);
 *   const response = await app.inject({ method: 'GET', url: '/api/health' });
 *   expect(response.statusCode).toBe(200);
 * });
 * ```
 *
 * A PGlite instance is started once per file (the start takes seconds), and isolation between
 * tests is achieved by clearing the tables after each. A transaction with a rollback does not
 * work for isolation: the server code opens its own transactions, and PostgreSQL has no nested
 * transactions.
 */

export interface TestDatabase extends Database {
  /** Clears the data, leaving the schema and the records of applied migrations. */
  truncateAll(): Promise<void>;
}

/** A clean database with the migrations applied. The caller is responsible for closing it. */
export async function createTestDatabase(): Promise<TestDatabase> {
  const db = await PgliteDatabase.createInMemory();
  await migrate(db);
  return Object.assign(db, { truncateAll: () => truncateAll(db) });
}

export interface TestDatabaseHandle {
  readonly db: TestDatabase;
}

/**
 * Registers vitest hooks and gives access to the database. Called in the body of a `describe`
 * or at the top level of a file — but not inside `it`.
 */
export function useTestDatabase(): TestDatabaseHandle {
  let database: TestDatabase | null = null;

  // A time margin: starting PostgreSQL in WASM takes seconds and noticeably depends on the
  // machine's load, and a timeout failure would look like a test error.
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
      if (!database) throw new Error('useTestDatabase(): the database is available only inside a test or a hook after beforeAll');
      return database;
    },
  };
}

/**
 * The configuration of the test application. `databaseUrl` is fictitious here: the database
 * comes into the factory as a ready object, the connection string is needed only by the production entry point.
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
  // Mail is not configured in tests: letters are collected by `collectingMailer`, and a real
  // SMTP would not be needed even if wanted — there is no network in the run.
  mail: null,
};

/**
 * A test mailbox. Letters are checked as ordinary data: whether one arrived, to whom, and
 * what link is in it — otherwise the token has nowhere to come from, because it goes outward only in a letter.
 */
export interface CollectedMail extends Mailer {
  readonly letters: Letter[];
  /** The last letter to this address; `undefined` — none has arrived. */
  lastTo(address: string): Letter | undefined;
  /** The first link of the last letter: what the teacher follows. */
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
  /** The log is off by default; a test that checks a log write passes its own stream. */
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
  // `cascade` is needed because of the foreign keys on `users`; `restart identity` returns
  // the sequences to their initial state so that the test order does not affect the values.
  await db.exec(`truncate ${names} restart identity cascade`);
}

/** A verified account, written straight to the database: sign-in is another area. Returns its id. */
export async function createUser(db: Database, publicName: string | null = null): Promise<string> {
  const inserted = await db.query<{ id: string }>(
    "insert into users (email, email_verified, public_name) values (gen_random_uuid()::text || '@example.test', true, $1) returning id",
    [publicName],
  );
  return inserted.rows[0].id;
}

/**
 * A session of the user, written straight to the database: the routes under test need from it
 * exactly the fact "this cookie belongs to this user". Returns the cookie value.
 */
export async function createSession(db: Database, userId: string, options: { token?: string; expiresAt?: Date } = {}): Promise<string> {
  const token = options.token ?? randomBytes(32).toString('base64url');
  await db.query('insert into sessions (token_hash, user_id, expires_at) values ($1, $2, $3)', [
    createHash('sha256').update(token, 'utf8').digest(),
    userId,
    options.expiresAt ?? new Date(Date.now() + 24 * 3_600_000),
  ]);
  return token;
}

/** A teacher who is signed in: the account and the value of its session cookie. */
export async function createSignedInUser(db: Database, publicName: string | null = 'Учитель'): Promise<{ id: string; token: string }> {
  const id = await createUser(db, publicName);
  return { id, token: await createSession(db, id) };
}
