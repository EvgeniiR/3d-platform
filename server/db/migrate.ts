import { readFile, readdir } from 'node:fs/promises';

import type { Database } from './database';

/**
 * A minimal migration runner: numbered `.sql` files are applied in name order, each in its
 * own transaction together with the record of its application. There is deliberately no ORM
 * and no migration framework: the only thing needed from a tool is to apply a file exactly
 * once, and that is thirty lines that fit entirely in one's head.
 *
 * There is no rollback (down migrations): recovery after a failed rollout is done from a
 * backup, not by a counter-script that itself was never tested.
 */
const MIGRATIONS_DIRECTORY = new URL('./migrations/', import.meta.url);

/** Returns the names of the files applied by this call; an empty array — the database is already up to date. */
export async function migrate(db: Database, directory: URL = MIGRATIONS_DIRECTORY): Promise<string[]> {
  await db.exec(
    'create table if not exists schema_migrations ('
    + ' version text primary key,'
    + ' applied_at timestamptz not null default now())',
  );

  const files = (await readdir(directory)).filter((name) => name.endsWith('.sql')).sort();
  const done = await db.query<{ version: string }>('select version from schema_migrations');
  const applied = new Set(done.rows.map((row) => row.version));

  const freshly: string[] = [];
  for (const file of files) {
    if (applied.has(file)) continue;
    const sql = await readFile(new URL(file, directory), 'utf8');
    // The schema and the record of it go in one transaction: otherwise an interrupted rollout would leave the
    // database in a state that the next start considers already applied.
    await db.transaction(async (tx) => {
      await tx.exec(sql);
      await tx.query('insert into schema_migrations (version) values ($1)', [file]);
    });
    freshly.push(file);
  }
  return freshly;
}
