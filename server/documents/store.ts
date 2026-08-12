/**
 * Хранилище документов: сцены и account draft в одной таблице с дискриминатором `kind`.
 *
 * Здесь живёт механизм, ради которого затевалась миграция, — **условная запись по `seq`**.
 *
 * `seq` — счётчик изменений библиотеки пользователя (`users.doc_seq`). Каждая запись
 * двигает его в той же транзакции и запоминает новое значение в строке. Одно число решает
 * две задачи: ETag строки (`If-Match`) и курсор инкрементального pull (`?since=`). Запись
 * в другую сцену двигает счётчик пользователя, но `seq` этой строки не трогает, поэтому
 * ложных `409` не возникает.
 *
 * Транзакция записи открывается блокировкой строки пользователя (`select … for update`).
 * Это делает инкремент счётчика, проверку предусловия, проверку квоты и саму запись одним
 * неделимым шагом: без блокировки две одновременные записи одного человека прочитали бы
 * одно и то же состояние и обе решили бы, что квота не исчерпана. Плата — сериализация
 * записей **одного** пользователя, что для площадки, где пишет один учитель со своих
 * устройств, ничего не стоит. Условие `where seq = $n` при этом остаётся на месте: оно
 * арбитр предусловия, а не оптимизация, и должно работать, даже если блокировка исчезнет.
 *
 * Удаление строку не убирает: `payload` вычищается, ставится `deleted_at`, двигается
 * `seq`. Без tombstone инкрементальный pull не смог бы отличить «удалено на другом
 * устройстве» от «не менялось», и удаление осталось бы выводом из неполноты ответа.
 */

import { utf8ByteSize } from '../../src/app/cloudLimits';
import type { Database, Queryable, QueryResult } from '../db/database';
import { ApiError } from '../errors';
import type { Precondition } from './preconditions';
import { QUOTA_BYTES, QUOTA_SCENES, quotaBytesMessage, quotaScenesMessage } from './quota';
import type { DocumentRecord } from './record';

export type DocumentKind = 'scene' | 'draft';

/** Строка `documents` в том виде, в каком её читает сервер. */
export interface StoredDocument {
  readonly documentId: string;
  readonly seq: number;
  readonly deleted: boolean;
  readonly revision: number;
  readonly createdAt: string;
  readonly updatedAt: string;
  readonly source: string;
  readonly title: string;
  /** У tombstone содержимого нет: место освобождается сразу. */
  readonly payload: string | null;
}

/** Запись документа в ответе — те же поля, что и в запросе; `seq` идёт рядом, а не внутри. */
export interface DocumentBody {
  readonly documentId: string;
  readonly revision: number;
  readonly createdAt: string;
  readonly updatedAt: string;
  readonly source: string;
  readonly title: string;
  readonly payload: unknown;
}

export interface ConflictCurrent {
  readonly seq: number;
  readonly deleted: boolean;
  readonly document: DocumentBody | null;
}

export interface WriteOutcome {
  readonly documentId: string;
  readonly seq: number;
}

export interface SceneChanges {
  readonly seq: number;
  readonly full: boolean;
  readonly changes: readonly (DocumentBody & { seq: number })[];
  readonly deleted: readonly { seq: number; documentId: string }[];
}

const ROW_COLUMNS =
  'document_id, seq, (deleted_at is not null) as deleted, revision, created_at, updated_at, source, title, payload';

interface RawRow {
  document_id: string;
  seq: number;
  deleted: boolean;
  revision: number;
  created_at: string;
  updated_at: string;
  source: string;
  title: string;
  payload: string | null;
}

function toStored(row: RawRow): StoredDocument {
  return {
    documentId: row.document_id,
    seq: row.seq,
    deleted: row.deleted,
    revision: row.revision,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
    source: row.source,
    title: row.title,
    payload: row.payload,
  };
}

export function documentBody(row: StoredDocument): DocumentBody | null {
  if (row.payload === null) return null;
  return {
    documentId: row.documentId,
    revision: row.revision,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
    source: row.source,
    title: row.title,
    // Строка в базе — каноническая запись, которую сделал сам сервер после `parseDocument`.
    payload: JSON.parse(row.payload),
  };
}

/**
 * Повтор той же операции после потерянного ответа.
 *
 * `CloudSync.push` снимает операцию с очереди только после ответа сервера и вне `try`
 * (`cloud.ts:199`), поэтому обрыв **после** успешной записи гарантированно приводит к
 * повторной отправке той же операции со старым `If-Match`. Без этого сравнения такой
 * повтор давал бы `409`, а по матрице `409` — `acceptAsCopy`, то есть вторую копию работы
 * учителя из-за одного потерянного пакета.
 *
 * Сравниваются ровно четыре поля контракта: `documentId`, `revision`, `updatedAt` и
 * `payload`. Первые три отсекают почти всё за копейки, а `payload` — сравнение двух
 * канонических записей, которое доходит до конца только когда они и правда совпадают.
 */
function isSameWrite(current: StoredDocument, record: DocumentRecord): boolean {
  return current.documentId === record.documentId
    && current.revision === record.revision
    && current.updatedAt === record.updatedAt
    && current.payload === record.payload;
}

function conflict(message: string, current: ConflictCurrent | null): ApiError {
  return new ApiError(409, 'conflict', message, { current });
}

function conflictWith(current: StoredDocument, kind: DocumentKind): ApiError {
  const body = documentBody(current);
  const message = current.deleted
    ? 'Сцена удалена на другом устройстве. Ваша работа не потеряна: она останется отдельной сценой.'
    : kind === 'draft'
      ? 'Черновик изменён на другом устройстве. Обе версии сохранены: чужая доступна для восстановления.'
      : 'Сцена изменена на другом устройстве. Обе версии сохранены: облачная ляжет рядом отдельной сценой.';
  return conflict(message, { seq: current.seq, deleted: current.deleted, document: body });
}

/** Строки нет вовсе, а клиент прислал `If-Match`: его курсор устарел или базу восстановили. */
function conflictAbsent(): ApiError {
  return conflict('Работы больше нет в облаке. Она сохранена локально и будет отправлена заново.', null);
}

/**
 * Открывает транзакцию записи и отдаёт текущее значение счётчика. Блокировка держится до
 * конца транзакции: с этого момента никто другой не пишет документы этого пользователя.
 */
async function lockUser(tx: Queryable, userId: string): Promise<number> {
  const found = await tx.query<{ doc_seq: number }>('select doc_seq from users where id = $1 for update', [userId]);
  const row = found.rows[0];
  // Сессия ссылается на существующего пользователя внешним ключом, поэтому это
  // недостижимое состояние, а не отказ, о котором должен узнать учитель.
  if (!row) throw new Error(`сессия ссылается на несуществующего пользователя ${userId}`);
  return row.doc_seq;
}

/** Инкремент счётчика — в той же транзакции, что и запись строки. */
async function nextSeq(tx: Queryable, userId: string): Promise<number> {
  const updated = await tx.query<{ doc_seq: number }>(
    'update users set doc_seq = doc_seq + 1 where id = $1 returning doc_seq',
    [userId],
  );
  const row = updated.rows[0];
  if (!row) throw new Error(`не удалось сдвинуть счётчик изменений пользователя ${userId}`);
  return row.doc_seq;
}

/**
 * Текущая строка. Для сцены адресуется идентификатором, для draft — самим фактом
 * `kind = 'draft'`: draft ровно один на пользователя, и его `documentId` меняется.
 */
async function readRow(
  tx: Queryable,
  userId: string,
  kind: DocumentKind,
  documentId?: string,
): Promise<StoredDocument | null> {
  const found = documentId === undefined
    ? await tx.query<RawRow>(
      `select ${ROW_COLUMNS} from documents where user_id = $1 and kind = $2 and deleted_at is null limit 1`,
      [userId, kind],
    )
    : await tx.query<RawRow>(
      `select ${ROW_COLUMNS} from documents where user_id = $1 and kind = $2 and document_id = $3`,
      [userId, kind, documentId],
    );
  const row = found.rows[0];
  return row ? toStored(row) : null;
}

async function insertRow(
  tx: Queryable,
  userId: string,
  kind: DocumentKind,
  seq: number,
  record: DocumentRecord,
): Promise<void> {
  await tx.query(
    `insert into documents (user_id, kind, document_id, seq, title, revision, created_at, updated_at, source, payload)
     values ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10)`,
    [userId, kind, record.documentId, seq, record.title, record.revision,
      record.createdAt, record.updatedAt, record.source, record.payload],
  );
}

/** Условная запись: `rowCount === 0` и есть «предусловие не выполнено». */
async function updateRow(
  tx: Queryable,
  userId: string,
  kind: DocumentKind,
  seq: number,
  record: DocumentRecord,
  expectedSeq: number,
): Promise<number> {
  const updated = await tx.query(
    `update documents
        set seq = $4, title = $5, revision = $6, created_at = $7, updated_at = $8, source = $9,
            payload = $10, synced_at = now()
      where user_id = $1 and kind = $2 and document_id = $3 and seq = $11 and deleted_at is null`,
    [userId, kind, record.documentId, seq, record.title, record.revision,
      record.createdAt, record.updatedAt, record.source, record.payload, expectedSeq],
  );
  return updated.rowCount;
}

/**
 * Квоты считаются по живым строкам `documents` — по тому, что учитель может удалить.
 * Байты публикаций сюда не входят: снять публикацию нельзя, и однажды они закрыли бы
 * человеку сохранение сцен навсегда.
 */
async function assertQuota(
  tx: Queryable,
  userId: string,
  kind: DocumentKind,
  current: StoredDocument | null,
  record: DocumentRecord,
): Promise<void> {
  const usage = await tx.query<{ scenes: number; bytes: number }>(
    `select count(*) filter (where kind = 'scene') as scenes,
            coalesce(sum(octet_length(payload)), 0) as bytes
       from documents where user_id = $1 and deleted_at is null`,
    [userId],
  );
  const row = usage.rows[0];
  if (!row) throw new Error('не удалось посчитать занятое место пользователя');

  const replaced = current !== null && !current.deleted;
  const scenes = row.scenes + (kind === 'scene' && !replaced ? 1 : 0);
  if (scenes > QUOTA_SCENES) throw new ApiError(403, 'quota-scenes', quotaScenesMessage());

  const freed = replaced && current.payload !== null ? utf8ByteSize(current.payload) : 0;
  const bytes = row.bytes - freed + utf8ByteSize(record.payload);
  if (bytes > QUOTA_BYTES) throw new ApiError(403, 'quota-bytes', quotaBytesMessage());
}

export interface WriteOptions {
  readonly userId: string;
  readonly kind: DocumentKind;
  readonly record: DocumentRecord;
  readonly precondition: Precondition;
}

/** Запись сцены или draft. Успех — новый `seq` строки, расхождение — `409` с текущим состоянием. */
export function writeDocument(db: Database, options: WriteOptions): Promise<WriteOutcome> {
  const { userId, kind, record, precondition } = options;
  return db.transaction(async (tx) => {
    await lockUser(tx, userId);
    const current = await readRow(tx, userId, kind, kind === 'scene' ? record.documentId : undefined);

    // Сравнение содержимого идёт **перед** выдачей `409`: повтор той же операции — это тот
    // же факт, а не расхождение. Транзакция при этом ничего не пишет и счётчик не двигает.
    if (current && !current.deleted && isSameWrite(current, record)) {
      return { documentId: current.documentId, seq: current.seq };
    }

    if (precondition.kind === 'create') {
      // Tombstone — не отсутствие строки, а зафиксированное удаление: воскресить им сцену
      // нельзя, иначе решение «удаление побеждает» обходилось бы одним заголовком.
      if (current) throw conflictWith(current, kind);
    } else if (!current) {
      throw conflictAbsent();
    } else if (current.deleted || current.seq !== precondition.seq) {
      throw conflictWith(current, kind);
    }

    await assertQuota(tx, userId, kind, current, record);
    const seq = await nextSeq(tx, userId);

    if (!current) {
      await insertRow(tx, userId, kind, seq, record);
    } else if (current.documentId !== record.documentId) {
      // Замена draft: `documentId` входит в первичный ключ, поэтому это удаление старой
      // строки и вставка новой — в одной транзакции и с одним инкрементом `seq`.
      // Промежуточного состояния, в котором живого draft нет или их два, не существует;
      // единственность держит частичный индекс `documents_one_draft`. Tombstone здесь не
      // создаётся: draft не участвует в инкрементальном списке.
      await tx.query('delete from documents where user_id = $1 and kind = $2 and document_id = $3', [
        userId, kind, current.documentId,
      ]);
      await insertRow(tx, userId, kind, seq, record);
    } else if (await updateRow(tx, userId, kind, seq, record, current.seq) === 0) {
      // Под блокировкой пользователя недостижимо: строку только что прочитали в этой же
      // транзакции. Ветка оставлена потому, что арбитр предусловия — условие `where`.
      throw conflictWith(current, kind);
    }

    return { documentId: record.documentId, seq };
  });
}

export interface DeleteOptions {
  readonly userId: string;
  readonly documentId: string;
  readonly seq: number;
}

/**
 * Удаление сцены. Идемпотентно: повторное удаление даёт `200` с текущим `seq`, а `404`
 * здесь не бывает вовсе — потерянный ответ не должен превращаться в конфликт.
 */
export function deleteScene(db: Database, options: DeleteOptions): Promise<WriteOutcome> {
  const { userId, documentId, seq: expected } = options;
  return db.transaction(async (tx) => {
    const userSeq = await lockUser(tx, userId);
    const current = await readRow(tx, userId, 'scene', documentId);

    // Строки не было никогда: удалять нечего, и это не повод для отказа.
    if (!current) return { documentId, seq: userSeq };
    // Повтор удаления — тот же факт, независимо от предъявленного `If-Match`.
    if (current.deleted) return { documentId, seq: current.seq };
    // Единственный `409` этого эндпоинта: строка жива и её изменили на другом устройстве.
    if (current.seq !== expected) throw conflictWith(current, 'scene');

    const seq = await nextSeq(tx, userId);
    const updated = await tx.query(
      `update documents set seq = $4, deleted_at = now(), payload = null, synced_at = now()
        where user_id = $1 and kind = 'scene' and document_id = $2 and seq = $3 and deleted_at is null`,
      [userId, documentId, current.seq, seq],
    );
    if (updated.rowCount === 0) throw conflictWith(current, 'scene');
    return { documentId, seq };
  });
}

/**
 * Инкрементальный список сцен.
 *
 * `since` — последний `seq`, целиком принятый устройством. Ответ `full` означает «это
 * полный список библиотеки»: только в этом случае клиент вправе считать отсутствие сцены
 * доказательством удаления.
 */
export async function listScenes(db: Database, userId: string, since: number): Promise<SceneChanges> {
  // Курсор читается **до** строк, а не после. В обратном порядке запись, случившаяся
  // между двумя запросами, попала бы в курсор, но не в ответ, и устройство никогда бы о
  // ней не узнало. Лишний повтор безвреден: приём идемпотентен, потеря — нет.
  const found = await db.query<{ doc_seq: number; tombstones_collected_seq: number }>(
    'select doc_seq, tombstones_collected_seq from users where id = $1',
    [userId],
  );
  const row = found.rows[0];
  if (!row) throw new Error(`сессия ссылается на несуществующего пользователя ${userId}`);
  const cursor = row.doc_seq;

  // Три причины ответить полным списком. Курсор `0` или отсутствует — устройство ничего не
  // принимало. Курсор больше текущего `seq` — он из чужого аккаунта или база восстановлена
  // из копии. Курсор старше горизонта сборки tombstone — записей об удалениях, которые
  // этому устройству ещё предстоит узнать, уже не существует (`maintenance/tombstones.ts`),
  // и `full: false` означал бы для него «ничего не удалялось» навсегда.
  let full = since <= 0 || since > cursor || since < row.tombstones_collected_seq;
  let rows = await readChanges(db, userId, since, full);

  if (!full) {
    // Горизонт перечитывается **после** строк. Сборщик работает параллельно запросам, и
    // между чтением отметки и чтением строк он мог собрать ровно тот tombstone, о котором
    // этому устройству следовало узнать: первое чтение сказало бы «горизонт не мешает», а
    // выборка уже не нашла бы записи. Повторное чтение это ловит — сборщик удаляет строки
    // и двигает отметку одной транзакцией, поэтому пропавшая строка гарантированно
    // означает уже видимую отметку. Цена — один запрос по первичному ключу.
    const after = await db.query<{ tombstones_collected_seq: number }>(
      'select tombstones_collected_seq from users where id = $1',
      [userId],
    );
    if (since < (after.rows[0]?.tombstones_collected_seq ?? 0)) {
      full = true;
      rows = await readChanges(db, userId, since, true);
    }
  }

  const changes: (DocumentBody & { seq: number })[] = [];
  const deleted: { seq: number; documentId: string }[] = [];
  for (const raw of rows.rows) {
    const stored = toStored(raw);
    const body = documentBody(stored);
    // Удаление — явный факт, а не вывод из отсутствия в списке.
    if (!body) deleted.push({ seq: stored.seq, documentId: stored.documentId });
    else changes.push({ seq: stored.seq, ...body });
  }
  return { seq: cursor, full, changes, deleted };
}

/** Выборка ответа: полный список живых сцен либо всё, что изменилось после курсора. */
function readChanges(
  db: Database,
  userId: string,
  since: number,
  full: boolean,
): Promise<QueryResult<RawRow>> {
  return full
    ? db.query<RawRow>(
      `select ${ROW_COLUMNS} from documents
        where user_id = $1 and kind = 'scene' and deleted_at is null order by seq`,
      [userId],
    )
    : db.query<RawRow>(
      `select ${ROW_COLUMNS} from documents
        where user_id = $1 and kind = 'scene' and seq > $2 order by seq`,
      [userId, since],
    );
}

/** Account draft — один документ на пользователя; `seq` здесь принадлежит строке. */
export async function readDraft(
  db: Database,
  userId: string,
): Promise<{ seq: number | null; document: DocumentBody | null }> {
  const current = await readRow(db, userId, 'draft');
  if (!current) return { seq: null, document: null };
  return { seq: current.seq, document: documentBody(current) };
}
