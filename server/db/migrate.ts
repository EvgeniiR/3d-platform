import { readFile, readdir } from 'node:fs/promises';

import type { Database } from './database';

/**
 * Минимальный runner миграций: нумерованные `.sql` применяются по порядку имён, каждая — в
 * своей транзакции вместе с отметкой о применении. ORM и фреймворка миграций нет
 * сознательно: единственное, что нужно от инструмента, — применить файл ровно один раз,
 * и это тридцать строк, которые целиком помещаются в голове.
 *
 * Отката (down-миграций) нет: восстановление после неудачного выката делается из бэкапа,
 * а не встречным скриптом, который сам никогда не проверялся.
 */
const MIGRATIONS_DIRECTORY = new URL('./migrations/', import.meta.url);

/** Возвращает имена применённых на этом вызове файлов; пустой массив — база уже актуальна. */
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
    // Схема и отметка о ней ложатся одной транзакцией: иначе оборванный выкат оставил бы
    // базу в состоянии, которое следующий запуск считает уже применённым.
    await db.transaction(async (tx) => {
      await tx.exec(sql);
      await tx.query('insert into schema_migrations (version) values ($1)', [file]);
    });
    freshly.push(file);
  }
  return freshly;
}
