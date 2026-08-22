import { readFile } from 'node:fs/promises';
import { describe, expect, it } from 'vitest';

import { CLOUD_PAYLOAD_MAX_BYTES } from '../../src/app/cloudLimits';
import { createInitialState, toDocumentState } from '../../src/app/store';
import { useTestDatabase } from '../testing/harness';
import { parseShareSubmission, sha256 } from './shareRecord';
import { publishShare, readShareSnapshot } from './store';

/**
 * Содержимое публикаций, адресованное по хешу (миграция `0002`).
 *
 * Проверяется то, что нельзя увидеть через маршрут: согласование числа в `CHECK` с
 * пределом клиента, совпадение серверного и базового `sha256` (на нём держится перенос
 * существующих снимков в миграции) и запрет удалить тело, на которое ещё ссылается ссылка.
 */
const database = useTestDatabase();

const initial = await readFile(new URL('../db/migrations/0001_initial.sql', import.meta.url), 'utf8');
const migration = await readFile(new URL('../db/migrations/0002_share_payloads.sql', import.meta.url), 'utf8');

function payloadLimits(source: string): number[] {
  const found = [...source.matchAll(/octet_length\(payload\) <= (\d+)/g)].map(([, value]) => Number(value));
  expect(found.length).toBeGreaterThan(0);
  return found;
}

async function createUser(): Promise<string> {
  const inserted = await database.db.query<{ id: string }>(
    'insert into users (email, email_verified)'
    + " values (gen_random_uuid()::text || '@example.test', true) returning id",
  );
  return inserted.rows[0].id;
}

/** Один и тот же документ на все публикации: у нового каждый раз свой `documentId`. */
const DOCUMENT = toDocumentState(createInitialState());

function submission(shareId = 'kZ3rQ1pXbN7fH2sV') {
  return parseShareSubmission({
    format: 'stereometry-share',
    version: 1,
    shareId,
    createdAt: '2026-08-10T10:44:00.000Z',
    title: 'Сечение куба',
    payload: DOCUMENT,
  });
}

describe('0002_share_payloads.sql', () => {
  it('меряет тело тем же пределом, что и первая миграция', () => {
    // Тело переехало в другую таблицу, но это то же самое тело: разошедшиеся `CHECK`
    // означали бы, что снимок, записанный вчера, сегодня не проходит в хранилище.
    const [reference] = payloadLimits(initial);
    for (const limit of payloadLimits(migration)) {
      expect(limit).toBe(reference);
      expect(CLOUD_PAYLOAD_MAX_BYTES).toBeLessThanOrEqual(limit);
    }
  });

  it('считает адрес содержимого так же, как база', async () => {
    // На этом совпадении держится перенос существующих снимков внутри миграции: там хеш
    // считает `sha256(convert_to(payload, 'UTF8'))`, а дальше его считает сервер.
    const share = submission();
    const inDatabase = await database.db.query<{ same: boolean }>(
      "select sha256(convert_to($1::text, 'UTF8')) = $2 as same",
      [share.payload, share.payloadHash],
    );
    expect(inDatabase.rows).toEqual([{ same: true }]);
    expect(share.payloadHash).toEqual(sha256(share.payload));
  });

  it('не даёт удалить тело, на которое ещё ссылается ссылка', async () => {
    const ownerId = await createUser();
    const share = submission();
    expect(await publishShare(database.db, ownerId, share)).toBe('created');

    // Обещание «ссылка не перестанет работать» держится схемой, а не только отсутствием
    // эндпоинта удаления: уборка осиротевших тел не сможет задеть живую публикацию.
    await expect(
      database.db.query('delete from share_payloads where payload_hash = $1', [share.payloadHash]),
    ).rejects.toThrow();

    const stored = await readShareSnapshot(database.db, share.shareId);
    expect(stored?.payload).toBe(share.payload);
  });

  it('делит одно тело между снимками и переживает удаление аккаунта целиком', async () => {
    const ownerId = await createUser();
    const first = submission();
    await publishShare(database.db, ownerId, first);
    await publishShare(database.db, ownerId, submission('aB1cD2eF3gH4iJ5k'));

    const shared = await database.db.query<{ payloads: number }>(
      'select count(*)::int as payloads from share_payloads',
    );
    expect(shared.rows).toEqual([{ payloads: 1 }]);

    await database.db.query('delete from users where id = $1', [ownerId]);
    // Ни снимки, ни тело не уходят вместе с аккаунтом: ссылка, отданная классу, не может
    // перестать работать ни по какой причине (миграция `0003`). Место, занятое
    // публикациями, не освобождается ничем — это названная цена неотзываемости.
    const left = await database.db.query(
      'select (select count(*) from shares)::int as shares,'
      + ' (select count(*) from shares where owner_id is null)::int as orphans,'
      + ' (select count(*) from share_payloads)::int as payloads',
    );
    expect(left.rows).toEqual([{ shares: 2, orphans: 2, payloads: 1 }]);

    const stored = await readShareSnapshot(database.db, first.shareId);
    expect(stored?.payload).toBe(first.payload);
  });
});
