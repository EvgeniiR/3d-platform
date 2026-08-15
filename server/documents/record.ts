/**
 * Разбор присланной записи документа и то, ради чего затевалась вся миграция:
 * **серверная валидация содержимого**.
 *
 * Firestore Rules не умели заглянуть внутрь документа в принципе — они видели строку и её
 * длину. Здесь запись проходит тем же `parseDocument`, что и клиент, и невалидный документ
 * отвергается до записи. Поэтому же в БД ложится не то, что прислали, а **каноническая
 * запись разобранного документа**: то, что валидатор принял, и то, что вернётся
 * устройствам, — один и тот же текст.
 *
 * Пределы импортируются из `src/app/cloudLimits.ts` и не дублируются числами: три копии
 * предела разъезжаются молча. По той же причине здесь переиспользуются `checked*`-функции
 * вместе с их продуктовыми текстами — сообщение показывается учителю дословно.
 */

import {
  checkedCloudDocumentId,
  checkedCloudPayload,
  checkedCloudTimestamp,
  checkedCloudTitle,
  isCloudRevision,
} from '../../src/app/cloudLimits';
import type { DocumentIssue } from '../../src/app/persist';
import { parseDocument } from '../../src/app/persist';
import { ApiError } from '../errors';

/**
 * Запись документа, готовая лечь в строку `documents`. `payload` — уже каноническая
 * строка JSON: она же участвует в сравнении при повторе операции.
 */
export interface DocumentRecord {
  readonly documentId: string;
  readonly revision: number;
  readonly createdAt: string;
  readonly updatedAt: string;
  readonly source: string;
  readonly title: string;
  readonly payload: string;
}

/**
 * Подробностей в ответе ровно столько, чтобы понять причину по журналу. Ограничение
 * существенно: у документа с сотнями точек список находок сам становится крупным телом.
 */
const MAX_DETAILS = 20;

const INVALID_DOCUMENT =
  'Работа записана в непонятном для облака виде и не отправлена. Она сохранена локально.';

function reason(error: unknown, fallback: string): string {
  return error instanceof Error ? error.message : fallback;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

/** Формат идентификатора живёт в `cloudLimits`; здесь только перевод отказа в код ответа. */
export function isCloudDocumentId(value: unknown): value is string {
  if (typeof value !== 'string') return false;
  try {
    checkedCloudDocumentId(value);
    return true;
  } catch {
    return false;
  }
}

/** Идентификатор попадает в адрес записи, поэтому его формат ограничен и на границе. */
export function invalidDocumentIdError(): ApiError {
  return new ApiError(
    400,
    'invalid-document-id',
    'Идентификатор работы не подходит для облака. Работа сохранена локально, сохраните её копией.',
  );
}

function invalidDocument(details: readonly DocumentIssue[]): ApiError {
  return new ApiError(400, 'invalid-document', INVALID_DOCUMENT, { details: details.slice(0, MAX_DETAILS) });
}

function inconsistent(field: string, message: string): ApiError {
  // Расхождение оболочки с содержимым — неисправность клиента, а не работы учителя:
  // текст говорит про отправку, а подробность уходит в журнал.
  return new ApiError(
    400,
    'inconsistent-envelope',
    'Работа не отправлена: её описание не совпадает с содержимым. Работа сохранена локально.',
    { details: [{ path: field, message }] },
  );
}

/**
 * Разбор тела записи. `expectedDocumentId` задан для сцены (он приходит адресом) и опущен
 * для draft, у которого адрес идентификатора не содержит.
 */
export function parseDocumentRecord(body: unknown, expectedDocumentId?: string): DocumentRecord {
  if (!isRecord(body)) throw invalidDocument([{ path: '', message: 'нужен объект записи документа' }]);

  if (!isCloudDocumentId(body.documentId)) throw invalidDocumentIdError();
  const documentId = body.documentId;
  if (expectedDocumentId !== undefined && documentId !== expectedDocumentId) {
    throw inconsistent('documentId', 'идентификатор в адресе и в записи не совпадают');
  }

  if (!isCloudRevision(body.revision)) {
    throw invalidDocument([{ path: 'revision', message: 'ревизия — целое число от 1 до 2147483647' }]);
  }
  for (const field of ['createdAt', 'updatedAt'] as const) {
    try {
      checkedCloudTimestamp(body[field], field);
    } catch (error) {
      throw invalidDocument([{ path: field, message: reason(error, `${field} прочитан не как отметка времени`) }]);
    }
  }
  const createdAt = body.createdAt as string;
  const updatedAt = body.updatedAt as string;

  if (typeof body.source !== 'string') {
    throw invalidDocument([{ path: 'source', message: 'происхождение документа должно быть строкой' }]);
  }
  if (typeof body.title !== 'string') {
    throw invalidDocument([{ path: 'title', message: 'название должно быть строкой' }]);
  }
  try {
    checkedCloudTitle(body.title);
  } catch (error) {
    throw new ApiError(413, 'title-too-large', reason(error, 'Название слишком длинное для облака.'), { cause: error });
  }

  // Здесь и происходит то, чего Firestore Rules не умели: документ разбирается целиком.
  const parsed = parseDocument(body.payload);
  if (!parsed.ok) throw invalidDocument(parsed.errors);
  const document = parsed.document;

  // Те же четыре сверки, что делает сегодня чтение записи Firestore (`fromRow`): оболочка
  // денормализована ради списка, и разъехавшаяся оболочка означала бы список, который врёт.
  if (document.documentId !== documentId) throw inconsistent('payload.documentId', 'идентификатор внутри документа другой');
  if (document.revision !== body.revision) throw inconsistent('payload.revision', 'ревизия внутри документа другая');
  if (document.provenance.source !== body.source) {
    throw inconsistent('payload.provenance.source', 'происхождение внутри документа другое');
  }
  if (document.scene.title !== body.title) throw inconsistent('payload.scene.title', 'название внутри документа другое');

  let payload: string;
  try {
    // Предел применяется к канонической записи разобранного документа, а не к присланным
    // байтам: клиентская проверка — вежливость, авторитет у этой.
    payload = checkedCloudPayload(document);
  } catch (error) {
    throw new ApiError(413, 'payload-too-large', reason(error, 'Работа слишком большая для облака.'), { cause: error });
  }

  return { documentId, revision: body.revision, createdAt, updatedAt, source: body.source, title: body.title, payload };
}
