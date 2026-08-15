/**
 * Сборщик tombstone.
 *
 * Удаление сцены строку не убирает: `payload` вычищается, ставится `deleted_at`,
 * двигается `seq` (`server/documents/store.ts`). Без этого инкрементальный pull не отличил
 * бы «удалено на другом устройстве» от «не менялось». Плата — строки, которые иначе
 * копились бы вечно: у активного учителя это сотни мёртвых записей в год, каждая из
 * которых участвует в выборке `seq > $1` при каждом обмене.
 *
 * Контракт (`docs/backend-api.md`) называет горизонт: tombstone старше 90 суток собирается.
 * Главное здесь не освобождённое место, а **следствие**: устройство, чей курсор старше
 * горизонта, уже не может узнать об удалении, потому что записи о нём больше нет. Такому
 * устройству сервер обязан ответить `full: true` — только полный список даёт клиенту право
 * считать отсутствие сцены доказательством удаления.
 *
 * Чтобы сервер мог это заметить, сборщик оставляет след: наибольший `seq` собранного
 * tombstone — `users.tombstones_collected_seq`. Вывести это из оставшихся строк нельзя:
 * отсутствие tombstone одинаково выглядит и когда удалений не было, и когда их собрали.
 * Отметка лежит у пользователя, потому что `seq` — счётчик пользователя, и сборка у одного
 * не имеет никакого отношения к горизонту другого.
 *
 * Порядок сборки — по возрастанию `deleted_at`, то есть от самых старых. Внутри одного
 * пользователя это ровно порядок по `seq`: и то и другое проставляется в одной транзакции
 * удаления, а `seq` монотонен. Поэтому «наибольший собранный `seq`» и означает буквально
 * «всё до него у этого пользователя собрано», без дырок.
 */

import type { Database } from '../db/database';

/** Горизонт из контракта: tombstone моложе 90 суток нужен курсорам и не собирается. */
export const TOMBSTONE_HORIZON_DAYS = 90;

/**
 * Размер партии. Обслуживание не имеет права мешать уроку: удаление одной большой
 * командой держало бы блокировки на всех задетых строках до конца транзакции, а запись
 * учителя, попавшая на ту же страницу, ждала бы её целиком. Партия в пятьсот строк — это
 * транзакция на единицы миллисекунд; между партиями соединение возвращается в пул.
 */
export const TOMBSTONE_BATCH_ROWS = 500;

/**
 * Предел партий за прогон. Нужен не производительности, а завершимости: прогон обязан
 * когда-нибудь закончиться, даже если что-то непредвиденное возвращает в выборку строки,
 * которые не удаляются. Остаток соберётся следующим запуском — горизонт от этого не
 * сдвинется ни на секунду.
 */
export const TOMBSTONE_MAX_BATCHES = 200;

export interface TombstoneOptions {
  /** Возраст tombstone, начиная с которого он собирается. По умолчанию — горизонт контракта. */
  readonly horizonDays?: number;
  readonly batchRows?: number;
  readonly maxBatches?: number;
}

export interface TombstoneCollection {
  readonly collected: number;
  readonly batches: number;
  /** Прогон упёрся в предел партий и остановился сам; остаток уйдёт следующему запуску. */
  readonly truncated: boolean;
}

interface RemovedRow {
  user_id: string;
  seq: number;
}

/**
 * Собирает tombstone старше горизонта партиями и двигает отметку горизонта у затронутых
 * пользователей. Возвращает, сколько строк собрано: вызывающий пишет это в журнал, а тест
 * проверяет по нему результат, не дожидаясь таймера.
 */
export async function collectTombstones(
  db: Database,
  options: TombstoneOptions = {},
): Promise<TombstoneCollection> {
  const horizonDays = options.horizonDays ?? TOMBSTONE_HORIZON_DAYS;
  const batchRows = options.batchRows ?? TOMBSTONE_BATCH_ROWS;
  const maxBatches = options.maxBatches ?? TOMBSTONE_MAX_BATCHES;

  let collected = 0;
  let batches = 0;
  while (batches < maxBatches) {
    const removed = await collectBatch(db, horizonDays, batchRows);
    if (removed === 0) return { collected, batches, truncated: false };
    collected += removed;
    batches += 1;
    // Неполная партия означает, что старых tombstone больше нет: лишний запрос не нужен.
    if (removed < batchRows) return { collected, batches, truncated: false };
  }
  return { collected, batches, truncated: true };
}

/**
 * Одна партия — одна транзакция. Удаление строк и сдвиг горизонта обязаны быть атомарны:
 * оборванный между ними прогон оставил бы tombstone уже удалёнными, а горизонт — прежним,
 * и устройство со старым курсором получило бы `full: false` вместо полного списка, то есть
 * навсегда сохранило бы удалённую сцену. Обратный порядок безвреден (лишний полный список),
 * прямой — нет.
 */
async function collectBatch(db: Database, horizonDays: number, batchRows: number): Promise<number> {
  return db.transaction(async (tx) => {
    // Адресация по `ctid`: подзапрос отбирает ровно `batchRows` физических строк, поэтому
    // размер транзакции ограничен, а не зависит от того, сколько мусора накопилось.
    const removed = await tx.query<RemovedRow>(
      `delete from documents
        where ctid in (
          select ctid from documents
           where kind = 'scene' and deleted_at is not null
             and deleted_at < now() - ($1::int * interval '1 day')
           order by deleted_at
           limit $2
        )
       returning user_id, seq`,
      [horizonDays, batchRows],
    );
    if (removed.rows.length === 0) return 0;

    // Деление по пользователям делается здесь, а не в SQL: строк в партии немного, а
    // запрос остаётся одним оператором вместо группировки внутри `delete … returning`.
    const highest = new Map<string, number>();
    for (const row of removed.rows) {
      const seen = highest.get(row.user_id);
      if (seen === undefined || row.seq > seen) highest.set(row.user_id, row.seq);
    }

    // `greatest` вместо присваивания: горизонт только растёт. Партии идут от старых
    // tombstone к новым, но полагаться на это в SQL значило бы поставить корректность
    // горизонта в зависимость от порядка выборки.
    await tx.query(
      `update users u
          set tombstones_collected_seq = greatest(u.tombstones_collected_seq, v.seq)
         from (select unnest($1::uuid[]) as id, unnest($2::bigint[]) as seq) v
        where u.id = v.id`,
      [[...highest.keys()], [...highest.values()]],
    );

    return removed.rows.length;
  });
}
