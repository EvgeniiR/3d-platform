import { describe, expect, it } from 'vitest';

import { checkedCloudDocumentId, checkedCloudShareId } from '../../src/app/cloudLimits';
import { createTestDatabase, useTestDatabase } from '../testing/harness';
import { migrate } from './migrate';

/**
 * Проверка схемы на настоящем PostgreSQL (PGlite — тот же движок в WASM). Здесь важно не
 * то, что SQL написан, а то, что он действительно запрещает: ограничения, частичные
 * индексы и триггеры проверяются исполнением, а не чтением файла.
 */
const database = useTestDatabase();

async function createUser(): Promise<string> {
  const inserted = await database.db.query<{ id: string }>(
    'insert into users (email, email_verified)'
    + " values (gen_random_uuid()::text || '@example.test', true) returning id",
  );
  return inserted.rows[0].id;
}

/**
 * Публикация — две вставки: тело адресуется по `sha256` и живёт в `share_payloads`
 * (миграция `0002`), а `shares` на него ссылается. Одна и та же сцена, опубликованная
 * несколько раз, занимает место один раз.
 */
async function insertShare(
  ownerId: string,
  shareId: string,
  payload = '{"format":"stereometry-document"}',
): Promise<void> {
  await database.db.query(
    "insert into share_payloads (payload_hash, payload) values (sha256(convert_to($1::text, 'UTF8')), $1)"
    + ' on conflict do nothing',
    [payload],
  );
  await database.db.query(
    'insert into shares (share_id, owner_id, title, payload_hash, created_at)'
    + " values ($1, $2, $3, sha256(convert_to($4::text, 'UTF8')), $5)",
    [shareId, ownerId, 'Сечение куба', payload, '2026-08-10T10:44:00.000Z'],
  );
}

const DOCUMENT_COLUMNS =
  'user_id, kind, document_id, seq, title, revision, created_at, updated_at, source, payload';
const DOCUMENT_VALUES = '$1, $2, $3, $4, $5, $6, $7, $8, $9, $10';

async function insertDocument(userId: string, overrides: Record<string, unknown> = {}): Promise<void> {
  const row = {
    kind: 'scene',
    documentId: 'scene_1',
    seq: 1,
    title: 'Сечение куба',
    revision: 1,
    createdAt: '2026-08-10T09:12:03.114Z',
    updatedAt: '2026-08-10T09:12:03.114Z',
    source: 'user',
    payload: '{"format":"stereometry-document"}',
    ...overrides,
  };
  await database.db.query(`insert into documents (${DOCUMENT_COLUMNS}) values (${DOCUMENT_VALUES})`, [
    userId, row.kind, row.documentId, row.seq, row.title, row.revision,
    row.createdAt, row.updatedAt, row.source, row.payload,
  ]);
}

describe('миграции', () => {
  it('применяются один раз и повторный запуск ничего не делает', async () => {
    const applied = await database.db.query<{ version: string }>('select version from schema_migrations');
    expect(applied.rows.map((row) => row.version)).toEqual([
      '0001_initial.sql', '0002_share_payloads.sql', '0003_shares_outlive_accounts.sql',
      '0004_tombstone_horizon.sql', '0005_catalog.sql', '0006_taskbook_discussion.sql',
      '0007_taskbook_favorites.sql', '0008_telemetry.sql', '0009_active_browsers.sql',
      '0010_telemetry_visitors.sql',
    ]);
    expect(await migrate(database.db)).toEqual([]);
  });

  it('на чистой базе применяют весь каталог по порядку', async () => {
    const fresh = await createTestDatabase();
    try {
      // Каталог уже применён внутри `createTestDatabase`, поэтому проверяем результат:
      // схема есть, а повторный вызов не находит работы.
      const tables = await fresh.query<{ tablename: string }>(
        "select tablename from pg_tables where schemaname = 'public' order by tablename",
      );
      expect(tables.rows.map((row) => row.tablename)).toEqual([
        'catalog_publications', 'catalog_view_receipts', 'documents', 'email_tokens', 'identities', 'schema_migrations', 'sessions', 'share_payloads',
        'shares', 'taskbook_comments', 'taskbook_favorites', 'taskbook_targets', 'taskbook_votes', 'telemetry_daily', 'telemetry_visitors', 'users',
      ]);
    } finally {
      await fresh.close();
    }
    // Отдельный экземпляр PostgreSQL в WASM стартует секунды — умолчания vitest мало.
  }, 30_000);
});

describe('anonymous telemetry schema', () => {
  it('stores only daily event totals and refuses an unrecognised event', async () => {
    const columns = await database.db.query<{ column_name: string }>(
      "select column_name from information_schema.columns where table_name = 'telemetry_daily' order by ordinal_position",
    );
    expect(columns.rows.map((row) => row.column_name)).toEqual(['day', 'event', 'count']);

    await expect(database.db.query(
      "insert into telemetry_daily (day, event, count) values (current_date, 'unrecognised', 1)",
    )).rejects.toThrow();
  });

  it('keeps a visitor as a hash, a day, and at most a country and region', async () => {
    const columns = await database.db.query<{ column_name: string }>(
      "select column_name from information_schema.columns where table_name = 'telemetry_visitors' order by ordinal_position",
    );
    expect(columns.rows.map((row) => row.column_name)).toEqual(['day', 'browser_hash', 'country', 'region']);
    const hash = `'\\x${'00'.repeat(32)}'::bytea`;
    for (const values of [
      "current_date, '\\x00'::bytea, null, null",
      `current_date, ${hash}, 'ru', null`,
      `current_date, ${hash}, null, 'Moscow'`,
      `current_date, ${hash}, 'RU', ''`,
    ]) {
      await expect(database.db.query(`insert into telemetry_visitors (day, browser_hash, country, region) values (${values})`)).rejects.toThrow();
    }
    await database.db.query(`insert into telemetry_visitors (day, browser_hash, country, region) values (current_date, ${hash}, 'RU', 'Moscow')`);
  });
});

/**
 * Расхождение драйверов, которое опаснее прочих: одна реализация `Database` работает в
 * тестах, другая в бою. `pg` по умолчанию отдаёт `int8` строкой, PGlite — числом, поэтому
 * обе реализации объявляют разбор `int8` явно (`db/pgDatabase.ts`, `testing/pgliteDatabase.ts`),
 * а не чинят его по месту у каждого читателя `seq`.
 */
describe('разбор значений', () => {
  it('отдаёт bigint числом, а не строкой', async () => {
    const userId = await createUser();
    await insertDocument(userId);
    const row = await database.db.query<{ doc_seq: number; documents: number; bytes: number }>(
      'select u.doc_seq, count(d.*) as documents, coalesce(sum(octet_length(d.payload)), 0) as bytes'
      + ' from users u left join documents d on d.user_id = u.id where u.id = $1 group by u.doc_seq',
      [userId],
    );
    const values = row.rows[0];
    // `doc_seq` — `bigint` колонки, `count` и `sum` — `int8` выражения: все три одинаково.
    expect([typeof values.doc_seq, typeof values.documents, typeof values.bytes])
      .toEqual(['number', 'number', 'number']);
    expect(values.documents).toBe(1);
  });
});

describe('documents', () => {
  it('держит единственный живой draft на пользователя', async () => {
    const userId = await createUser();
    await insertDocument(userId, { kind: 'draft', documentId: 'draft_1' });
    await expect(insertDocument(userId, { kind: 'draft', documentId: 'draft_2' })).rejects.toThrow();

    // Замена draft — удаление старой строки и вставка новой: у draft меняется documentId.
    await database.db.transaction(async (tx) => {
      await tx.query('delete from documents where user_id = $1 and kind = $2', [userId, 'draft']);
      await tx.query(`insert into documents (${DOCUMENT_COLUMNS}) values (${DOCUMENT_VALUES})`, [
        userId, 'draft', 'draft_2', 2, 'Черновик', 1,
        '2026-08-10T09:12:03.114Z', '2026-08-10T09:12:03.114Z', 'user', '{}',
      ]);
    });
    const drafts = await database.db.query('select document_id from documents where kind = $1', ['draft']);
    expect(drafts.rows).toEqual([{ document_id: 'draft_2' }]);
  });

  it('не мешает двум пользователям иметь по своему draft', async () => {
    const first = await createUser();
    const second = await createUser();
    await insertDocument(first, { kind: 'draft', documentId: 'draft_1' });
    await insertDocument(second, { kind: 'draft', documentId: 'draft_1' });
    const drafts = await database.db.query('select count(*)::int as n from documents where kind = $1', ['draft']);
    expect(drafts.rows).toEqual([{ n: 2 }]);
  });

  it('требует payload у живой строки и запрещает его у tombstone', async () => {
    const userId = await createUser();
    await expect(insertDocument(userId, { payload: null })).rejects.toThrow(/payload_present_unless_deleted/);

    await insertDocument(userId);
    await expect(
      database.db.query('update documents set deleted_at = now() where user_id = $1', [userId]),
    ).rejects.toThrow(/payload_present_unless_deleted/);

    await database.db.query(
      'update documents set deleted_at = now(), payload = null, seq = seq + 1 where user_id = $1',
      [userId],
    );
    const tombstone = await database.db.query('select payload from documents where user_id = $1', [userId]);
    expect(tombstone.rows).toEqual([{ payload: null }]);
  });

  it('меряет пределы в байтах UTF-8, а не в символах', async () => {
    const userId = await createUser();
    // 1024 кириллических символа — ровно 2048 байт, предел названия.
    await insertDocument(userId, { title: 'я'.repeat(1024) });
    await expect(insertDocument(userId, { documentId: 'scene_2', title: 'я'.repeat(1025) })).rejects.toThrow();
    await expect(insertDocument(userId, { documentId: 'scene_3', createdAt: 'я'.repeat(33) })).rejects.toThrow();
  });

  it('отвергает ревизию вне диапазона', async () => {
    const userId = await createUser();
    await expect(insertDocument(userId, { revision: 0 })).rejects.toThrow();
    await expect(insertDocument(userId, { revision: 2_147_483_648 })).rejects.toThrow();
  });

  it('решает про documentId так же, как клиентская проверка', async () => {
    const userId = await createUser();
    for (const candidate of ['a', 'A9_-', 'x'.repeat(128), 'x'.repeat(129), '', 'сцена', 'a b', 'a/b', 'a\nb']) {
      const accepted = await database.db
        .query<{ ok: boolean }>('select $1::text ~ $2 as ok', [candidate, '^[A-Za-z0-9_-]{1,128}$'])
        .then((result) => result.rows[0].ok);
      expect([candidate, accepted]).toEqual([candidate, allowed(checkedCloudDocumentId, candidate)]);
      if (accepted) await insertDocument(userId, { documentId: candidate });
      else await expect(insertDocument(userId, { documentId: candidate })).rejects.toThrow();
    }
  });
});

describe('shares', () => {
  it('не допускает UPDATE опубликованного снимка', async () => {
    const ownerId = await createUser();
    await insertShare(ownerId, 'kZ3rQ1pXbN7fH2sV');
    await expect(
      database.db.query('update shares set title = $1 where share_id = $2', ['Другое', 'kZ3rQ1pXbN7fH2sV']),
    ).rejects.toThrow(/immutable/);
  });

  it('решает про shareId так же, как клиентская проверка', async () => {
    const ownerId = await createUser();
    for (const candidate of ['kZ3rQ1pXbN7fH2sV', 'kZ3rQ1pXbN7fH2s', 'kZ3rQ1pXbN7fH2sVx', 'a/bcdefghijklmno']) {
      const insert = insertShare(ownerId, candidate);
      if (allowed(checkedCloudShareId, candidate)) await insert;
      else await expect(insert).rejects.toThrow();
    }
  });
});

describe('users', () => {
  it('уносит с аккаунтом библиотеку и сессии, но не опубликованные ссылки', async () => {
    const userId = await createUser();
    await insertDocument(userId);
    await database.db.query(
      "insert into sessions (token_hash, user_id, expires_at) values (sha256('t'::bytea), $1, now() + interval '1 day')",
      [userId],
    );
    await insertShare(userId, 'kZ3rQ1pXbN7fH2sV');

    await database.db.query('delete from users where id = $1', [userId]);

    const left = await database.db.query(
      'select (select count(*) from documents)::int as documents,'
      + ' (select count(*) from sessions)::int as sessions,'
      + ' (select count(*) from shares)::int as shares,'
      + ' (select count(*) from share_payloads)::int as payloads',
    );
    // Библиотека и сессии — личные данные учителя и уходят вместе с ним. Публикация не
    // уходит: ссылка, отданная классу, не может перестать работать ни по какой причине,
    // поэтому `owner_id` обнуляется (`on delete set null`, миграция `0003`). Место,
    // занятое публикациями, не освобождается ничем — это названная цена неотзываемости.
    expect(left.rows).toEqual([{ documents: 0, sessions: 0, shares: 1, payloads: 1 }]);

    const orphan = await database.db.query('select owner_id, title from shares');
    expect(orphan.rows).toEqual([{ owner_id: null, title: 'Сечение куба' }]);
  });

  it('не даёт обезличенному снимку ни воскреснуть под новым владельцем, ни измениться', async () => {
    const userId = await createUser();
    await insertShare(userId, 'kZ3rQ1pXbN7fH2sV');
    await database.db.query('delete from users where id = $1', [userId]);

    // Обнуление владельца — единственный `UPDATE`, который пропускает триггер
    // неизменяемости, и только в одну сторону. Присвоить чужой снимок нельзя.
    const other = await createUser();
    await expect(
      database.db.query('update shares set owner_id = $1', [other]),
    ).rejects.toThrow(/immutable/);
    await expect(
      database.db.query('update shares set title = $1', ['Другое']),
    ).rejects.toThrow(/immutable/);
  });
});

function allowed(check: (value: string) => string, candidate: string): boolean {
  try {
    check(candidate);
    return true;
  } catch {
    return false;
  }
}
