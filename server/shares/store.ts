/**
 * Хранение публикаций: запись, чтение по ссылке и список владельца.
 *
 * Тело снимка адресуется по `sha256` и лежит в `share_payloads` (миграция `0002`), а
 * `shares` на него ссылается: одна и та же сцена, опубликованная несколько раз подряд —
 * обычный ход событий, — занимает место один раз. Тот же хеш заодно отвечает на вопрос
 * «пришло ли ровно то же содержимое», не поднимая мегабайт текста из базы.
 */

import type { Database, Queryable } from '../db/database';
import type { PublishedShare } from '../../src/app/share';
import type { ShareSubmission } from './shareRecord';

/** Снимок, каким он лежит в базе: `payload` — каноническая запись, а не объект. */
export interface StoredShare {
  readonly shareId: string;
  readonly title: string;
  readonly createdAt: string;
  readonly payload: string;
}

/**
 * Исход записи. `created` — снимок с таким адресом теперь существует и содержит ровно то,
 * что прислали; сюда же попадает точный повтор того же владельца: запись неизменяема,
 * поэтому «уже записано ровно это» и «записал сейчас» неразличимы по последствиям, а
 * потерянный ответ не должен выглядеть коллизией. `taken` — адрес занят чем-то другим.
 */
export type PublishOutcome = 'created' | 'taken';

export async function publishShare(
  db: Database,
  ownerId: string,
  share: ShareSubmission,
): Promise<PublishOutcome> {
  return db.transaction(async (tx) => {
    // Сравнение до записи, а не после: иначе на пути «адрес занят чужим» в
    // `share_payloads` оставалось бы тело, на которое никто не ссылается.
    const existing = await sameShare(tx, ownerId, share);
    if (existing !== null) return existing ? 'created' : 'taken';

    await tx.query(
      'insert into share_payloads (payload_hash, payload) values ($1, $2) on conflict do nothing',
      [share.payloadHash, share.payload],
    );
    const inserted = await tx.query(
      'insert into shares (share_id, owner_id, title, payload_hash, created_at)'
      + ' values ($1, $2, $3, $4, $5) on conflict do nothing returning share_id',
      [share.shareId, ownerId, share.title, share.payloadHash, share.createdAt],
    );
    if (inserted.rows.length === 1) return 'created';

    // Ноль строк здесь означает гонку двух одновременных запросов: строку успели занять
    // между сравнением и вставкой. Решает то же сравнение, что и выше.
    return (await sameShare(tx, ownerId, share)) ? 'created' : 'taken';
  });
}

/**
 * `true` — строка уже есть и это ровно тот же факт; `false` — есть, но другая (в том
 * числе чужая); `null` — строки нет. Сравнение целиком в SQL: чужой снимок не поднимается
 * в память сервера и тем более не уезжает наружу.
 */
async function sameShare(
  tx: Queryable,
  ownerId: string,
  share: ShareSubmission,
): Promise<boolean | null> {
  // `is not distinct from` вместо `=` для владельца: после удаления аккаунта у снимка
  // `owner_id is null` (миграция `0003`), а сравнение с `null` по `=` дало бы не `false`, а
  // `null`, и «адрес занят обезличенным снимком» перестало бы отличаться от «строки нет».
  const found = await tx.query<{ same: boolean }>(
    'select (owner_id is not distinct from $2 and title = $3 and created_at = $4 and payload_hash = $5) as same'
    + ' from shares where share_id = $1',
    [share.shareId, ownerId, share.title, share.createdAt, share.payloadHash],
  );
  return found.rows.length === 0 ? null : found.rows[0].same;
}

/** Чтение по известному адресу. Владелец не спрашивается: эндпоинт публичный. */
export async function readShareSnapshot(db: Queryable, shareId: string): Promise<StoredShare | null> {
  const found = await db.query<{ share_id: string; title: string; created_at: string; payload: string }>(
    'select s.share_id, s.title, s.created_at, p.payload from shares s'
    + ' join share_payloads p on p.payload_hash = s.payload_hash where s.share_id = $1',
    [shareId],
  );
  const row = found.rows[0];
  if (!row) return null;
  return { shareId: row.share_id, title: row.title, createdAt: row.created_at, payload: row.payload };
}

/**
 * Список владельца. Ограничение по владельцу стоит в самом запросе, а не фильтром после
 * выборки: случайный `shareId` защищает снимок ровно до тех пор, пока коллекцию нельзя
 * перечислить. `payload` в список не входит вовсе.
 *
 * Снимок удалённого аккаунта (`owner_id is null`, миграция `0003`) не попадает сюда ни при
 * каком аргументе: `null = $1` не выполняется никогда. Читается он по-прежнему по ссылке.
 */
export async function listOwnShares(db: Queryable, ownerId: string): Promise<PublishedShare[]> {
  const found = await db.query<{ share_id: string; title: string; created_at: string }>(
    'select share_id, title, created_at from shares where owner_id = $1 order by created_at desc',
    [ownerId],
  );
  return found.rows.map((row) => ({ shareId: row.share_id, title: row.title, createdAt: row.created_at }));
}
