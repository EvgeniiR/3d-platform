/**
 * Разбор публикуемого снимка на границе сервера.
 *
 * Тело запроса — `ShareRecord` (`src/app/share.ts`), и его разбирает тот же
 * `parseDocument`, что и клиент: одинаковое понимание документа — единственный способ не
 * получить в базе запись, которую площадка потом не откроет. Клиентские проверки при этом
 * не являются защитой: сюда приходит запрос, а не наш код.
 *
 * Снимок неизменяем, поэтому всё, что записано, записано навсегда — исправить строку
 * потом нельзя ничем. Это делает проверку на входе последним рубежом, а не первым.
 */

import { createHash } from 'node:crypto';

import {
  CLOUD_PAYLOAD_MAX_BYTES,
  CLOUD_TITLE_MAX_BYTES,
  isCloudTimestamp,
  utf8ByteSize,
} from '../../src/app/cloudLimits';
import { isShareId } from '../../src/app/share';
import { parseDocument } from '../../src/app/persist';
import { ApiError } from '../errors';

/** Готовая к записи публикация: `payload` уже в канонической записи, хеш посчитан. */
export interface ShareSubmission {
  readonly shareId: string;
  readonly title: string;
  readonly createdAt: string;
  /** Каноническая запись документа: ровно эта строка ложится в `share_payloads`. */
  readonly payload: string;
  /** sha256 канонической записи — адрес содержимого в `share_payloads`. */
  readonly payloadHash: Buffer;
}

export function sha256(value: string): Buffer {
  return createHash('sha256').update(value, 'utf8').digest();
}

function invalid(message: string): ApiError {
  return new ApiError(400, 'invalid-document', message);
}

/**
 * Разбирает тело `POST /api/shares` либо бросает `ApiError` по контракту.
 *
 * Размер `payload` меряется по **своей** канонической записи, а не по присланным байтам:
 * клиентская проверка (`checkedCloudPayload`) — вежливость, авторитет у `413` отсюда.
 */
export function parseShareSubmission(body: unknown): ShareSubmission {
  if (typeof body !== 'object' || body === null || Array.isArray(body)) {
    throw invalid('Ссылку не удалось создать: данные публикации записаны в неизвестном виде.');
  }
  const record = body as Record<string, unknown>;

  if (record.format !== 'stereometry-share' || record.version !== 1) {
    throw invalid('Ссылку не удалось создать: эта площадка не понимает такой формат публикации.');
  }

  if (!isShareId(record.shareId)) {
    throw new ApiError(400, 'invalid-share-id', 'Идентификатор онлайн-ссылки имеет неверный формат.');
  }

  if (!isCloudTimestamp(record.createdAt)) {
    throw invalid('Ссылку не удалось создать: дата публикации записана неверно.');
  }

  if (typeof record.title !== 'string') {
    throw invalid('Ссылку не удалось создать: название публикации записано неверно.');
  }
  if (utf8ByteSize(record.title) > CLOUD_TITLE_MAX_BYTES) {
    throw new ApiError(
      413,
      'title-too-large',
      'Название работы слишком длинное для облака. Сократите его и повторите публикацию.',
    );
  }

  const parsed = parseDocument(record.payload);
  if (!parsed.ok) {
    throw new ApiError(
      400,
      'invalid-document',
      'Ссылку не удалось создать: содержимое работы не читается этой версией площадки.',
      { details: parsed.errors },
    );
  }

  const payload = JSON.stringify(parsed.document);
  if (utf8ByteSize(payload) > CLOUD_PAYLOAD_MAX_BYTES) {
    throw new ApiError(
      413,
      'payload-too-large',
      'Работа слишком большая для облака. Она сохранена локально: уменьшите условие или число '
      + 'построений и повторите публикацию.',
    );
  }

  return {
    shareId: record.shareId,
    title: record.title,
    createdAt: record.createdAt,
    payload,
    payloadHash: sha256(payload),
  };
}
