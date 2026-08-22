import { describe, expect, it } from 'vitest';

import type { Database, Queryable, QueryResult } from '../db/database';
import type { DocumentRecord } from '../documents/record';
import { deleteScene, listScenes, writeDocument } from '../documents/store';
import { useTestDatabase } from '../testing/harness';
import { collectTombstones, TOMBSTONE_HORIZON_DAYS } from './tombstones';

/**
 * Сборщик tombstone проверяется вместе с инкрементальным списком, потому что это одна
 * вещь: смысл сборки не в освобождённом месте, а в том, что устройство со слишком старым
 * курсором обязано узнать о невозможности догнать изменения по частям. Проверять удаление
 * строк отдельно от `full: true` значило бы проверять половину механизма.
 *
 * Записи заводятся настоящими `writeDocument`/`deleteScene`: связь «`seq` растёт в том же
 * порядке, что и `deleted_at`» держит горизонт, и подделанные строки её бы не проверили.
 * Возраст tombstone — единственное, что тест подменяет напрямую: ждать 90 суток нельзя.
 */

const database = useTestDatabase();

async function createUser(): Promise<string> {
  const inserted = await database.db.query<{ id: string }>(
    'insert into users (email, email_verified)'
    + " values (gen_random_uuid()::text || '@example.test', true) returning id",
  );
  return inserted.rows[0]!.id;
}

function record(documentId: string, revision = 1): DocumentRecord {
  return {
    documentId,
    revision,
    createdAt: '2026-01-01T00:00:00.000Z',
    updatedAt: `2026-01-01T00:0${revision}:00.000Z`,
    source: 'test',
    title: documentId,
    // Содержимое сборщику безразлично: он смотрит только на `deleted_at`.
    payload: JSON.stringify({ documentId, revision }),
  };
}

function writeScene(userId: string, documentId: string, expected: number | 'create'): Promise<{ seq: number }> {
  return writeDocument(database.db, {
    userId,
    kind: 'scene',
    record: record(documentId),
    precondition: expected === 'create' ? { kind: 'create' } : { kind: 'update', seq: expected },
  });
}

function removeScene(userId: string, documentId: string, seq: number): Promise<{ seq: number }> {
  return deleteScene(database.db, { userId, documentId, seq });
}

/** Состарить tombstone: единственный способ проверить горизонт, не прожив 90 суток. */
async function backdate(userId: string, documentId: string, days: number): Promise<void> {
  await database.db.query(
    `update documents set deleted_at = now() - ($3::int * interval '1 day')
      where user_id = $1 and document_id = $2 and deleted_at is not null`,
    [userId, documentId, days],
  );
}

async function horizonOf(userId: string): Promise<number> {
  const found = await database.db.query<{ tombstones_collected_seq: number }>(
    'select tombstones_collected_seq from users where id = $1',
    [userId],
  );
  return found.rows[0]!.tombstones_collected_seq;
}

async function documentIds(userId: string): Promise<string[]> {
  const rows = await database.db.query<{ document_id: string }>(
    'select document_id from documents where user_id = $1 order by seq',
    [userId],
  );
  return rows.rows.map((row) => row.document_id);
}

/**
 * Библиотека, на которой проверяется горизонт: две живые сцены и одно удаление между ними.
 * `seq` удаления — 3, поэтому курсор 3 и старше про удаление уже знает, а курсор 2 — нет.
 */
async function libraryWithDeletion(): Promise<{ userId: string; deletionSeq: number }> {
  const userId = await createUser();
  await writeScene(userId, 'scene_1', 'create');
  await writeScene(userId, 'scene_2', 'create');
  const deletion = await removeScene(userId, 'scene_1', 1);
  await writeScene(userId, 'scene_3', 'create');
  return { userId, deletionSeq: deletion.seq };
}

describe('сборщик tombstone', () => {
  it('собирает tombstone старше горизонта и запоминает, до какого seq их больше нет', async () => {
    const { userId, deletionSeq } = await libraryWithDeletion();
    await backdate(userId, 'scene_1', TOMBSTONE_HORIZON_DAYS + 1);

    const collection = await collectTombstones(database.db);

    expect(collection).toEqual({ collected: 1, batches: 1, truncated: false });
    // Строки больше нет вовсе: место освобождено, а не помечено ещё одним признаком.
    expect(await documentIds(userId)).toEqual(['scene_2', 'scene_3']);
    expect(await horizonOf(userId)).toBe(deletionSeq);
  });

  it('не трогает tombstone моложе горизонта и живые сцены', async () => {
    const { userId } = await libraryWithDeletion();
    // Ровно на границе: сутками моложе горизонта tombstone ещё нужен курсорам.
    await backdate(userId, 'scene_1', TOMBSTONE_HORIZON_DAYS - 1);

    expect(await collectTombstones(database.db)).toEqual({ collected: 0, batches: 0, truncated: false });
    expect(await documentIds(userId)).toEqual(['scene_2', 'scene_1', 'scene_3']);
    expect(await horizonOf(userId)).toBe(0);

    // Свежее удаление, которому нет и минуты, — тем более.
    await removeScene(userId, 'scene_2', 2);
    expect((await collectTombstones(database.db)).collected).toBe(0);
    expect(await horizonOf(userId)).toBe(0);
  });

  it('не собирает живой draft, у которого удаления не бывает', async () => {
    const userId = await createUser();
    await writeDocument(database.db, {
      userId,
      kind: 'draft',
      record: record('draft_1'),
      precondition: { kind: 'create' },
    });

    expect((await collectTombstones(database.db, { horizonDays: 0 })).collected).toBe(0);
    expect(await documentIds(userId)).toEqual(['draft_1']);
  });

  it('идёт партиями, а не одной командой, и останавливается сам на пределе партий', async () => {
    const userId = await createUser();
    for (let index = 1; index <= 5; index += 1) {
      const written = await writeScene(userId, `scene_${index}`, 'create');
      await removeScene(userId, `scene_${index}`, written.seq);
      await backdate(userId, `scene_${index}`, TOMBSTONE_HORIZON_DAYS + index);
    }

    // Предел партий за прогон: остаток остаётся базе, а прогон завершается.
    const limited = await collectTombstones(database.db, { batchRows: 2, maxBatches: 1 });
    expect(limited).toEqual({ collected: 2, batches: 1, truncated: true });

    const rest = await collectTombstones(database.db, { batchRows: 2 });
    expect(rest).toEqual({ collected: 3, batches: 2, truncated: false });
    expect(await documentIds(userId)).toEqual([]);
  });

  it('не двигает горизонт пользователя, у которого ничего не собирали', async () => {
    const first = await libraryWithDeletion();
    await backdate(first.userId, 'scene_1', TOMBSTONE_HORIZON_DAYS + 1);

    // У второго учителя удаление свежее: его курсоры обязаны остаться рабочими.
    const second = await createUser();
    await writeScene(second, 'scene_a', 'create');
    await writeScene(second, 'scene_b', 'create');
    const deletion = await removeScene(second, 'scene_a', 1);

    expect((await collectTombstones(database.db)).collected).toBe(1);

    expect(await horizonOf(first.userId)).toBe(first.deletionSeq);
    expect(await horizonOf(second)).toBe(0);
    // Горизонт — величина пользователя: у второго тот же `seq` продолжает работать.
    const changes = await listScenes(database.db, second, 1);
    expect(changes.full).toBe(false);
    expect(changes.deleted).toEqual([{ seq: deletion.seq, documentId: 'scene_a' }]);
  });
});

describe('инкрементальный список после сборки', () => {
  it('оставляет курсор новее горизонта инкрементальным', async () => {
    const { userId, deletionSeq } = await libraryWithDeletion();
    await backdate(userId, 'scene_1', TOMBSTONE_HORIZON_DAYS + 1);
    await collectTombstones(database.db);

    // Курсор ровно на удалении: устройство его уже приняло, собранный tombstone ему не нужен.
    const changes = await listScenes(database.db, userId, deletionSeq);
    expect(changes.full).toBe(false);
    expect(changes.deleted).toEqual([]);
    expect(changes.changes.map((item) => item.documentId)).toEqual(['scene_3']);
  });

  it('отдаёт курсору старше горизонта полный список', async () => {
    const { userId, deletionSeq } = await libraryWithDeletion();
    await backdate(userId, 'scene_1', TOMBSTONE_HORIZON_DAYS + 1);
    await collectTombstones(database.db);

    // Это то самое устройство, ради которого горизонт и заводился: об удалении `scene_1`
    // ему уже никто не расскажет, и единственный честный ответ — полный список.
    const changes = await listScenes(database.db, userId, deletionSeq - 1);
    expect(changes.full).toBe(true);
    expect(changes.deleted).toEqual([]);
    expect(changes.changes.map((item) => item.documentId)).toEqual(['scene_2', 'scene_3']);
    expect(changes.seq).toBe(4);
  });

  it('отдаёт полный список, даже если горизонт сдвинулся посреди запроса', async () => {
    const { userId, deletionSeq } = await libraryWithDeletion();
    await backdate(userId, 'scene_1', TOMBSTONE_HORIZON_DAYS + 1);

    // Сборщик работает параллельно запросам. Здесь он вклинивается ровно в опасное место:
    // после чтения курсора и горизонта, но до выборки строк. Без повторной проверки
    // горизонта ответ был бы `full: false` без единого упоминания удаления — и устройство
    // навсегда осталось бы со сценой, удалённой на другом устройстве.
    let collected = false;
    const racing = hookedDatabase(database.db, async (sql) => {
      if (collected || !sql.includes('tombstones_collected_seq')) return;
      collected = true;
      await collectTombstones(database.db);
    });

    const changes = await listScenes(racing, userId, deletionSeq - 1);
    expect(collected).toBe(true);
    expect(changes.full).toBe(true);
    expect(changes.changes.map((item) => item.documentId)).toEqual(['scene_2', 'scene_3']);
  });
});

/** База, которая после каждого запроса даёт тесту вмешаться, — так воспроизводится гонка. */
function hookedDatabase(db: Database, afterQuery: (sql: string) => Promise<void>): Database {
  return {
    async query<Row extends object>(sql: string, params?: readonly unknown[]): Promise<QueryResult<Row>> {
      const result = await db.query<Row>(sql, params);
      await afterQuery(sql);
      return result;
    },
    exec: (sql: string) => db.exec(sql),
    transaction<T>(run: (tx: Queryable) => Promise<T>): Promise<T> {
      return db.transaction(run);
    },
    close: () => db.close(),
  };
}
