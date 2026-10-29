import { encodeDocumentPayload } from '../../src/app/documentPayload';
/**
 * Parsing a published snapshot at the server's boundary.
 *
 * The request body is a `ShareRecord` (`src/app/share.ts`), and it is parsed by the same
 * `parseDocument` as on the client: the same understanding of a document is the only way not
 * to end up with a record in the database that the platform will not open later. The client
 * checks are not a defence here: what arrives is a request, not our code.
 *
 * A snapshot is immutable, so whatever is written is written forever — the row cannot be
 * fixed afterwards by anything. This makes the check on entry the last line of defence, not the first.
 */

import { createHash } from 'node:crypto';

import { CLOUD_PAYLOAD_MAX_BYTES, CLOUD_TITLE_MAX_BYTES, isCloudTimestamp, utf8ByteSize } from '../../src/app/cloudLimits';
import { isShareId } from '../../src/app/share';
import { parseDocument } from '../../src/app/persist';
import { ApiError } from '../errors';

/** A publication ready to be written: `payload` is already in canonical form, the hash computed. */
export interface ShareSubmission {
  readonly shareId: string;
  readonly title: string;
  readonly createdAt: string;
  /** The canonical record of the document: exactly this string goes into `share_payloads`. */
  readonly payload: string;
  /** The sha256 of the canonical record — the content address in `share_payloads`. */
  readonly payloadHash: Buffer;
}

export function sha256(value: string): Buffer {
  return createHash('sha256').update(value, 'utf8').digest();
}

function invalid(message: string): ApiError {
  return new ApiError(400, 'invalid-document', message);
}

/**
 * Parses the body of `POST /api/shares` or throws an `ApiError` per the contract.
 *
 * The size of `payload` is measured on **its own** canonical record, not on the bytes sent:
 * the client check (`checkedCloudPayload`) is courtesy, the authority is the `413` from here.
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
    throw new ApiError(413, 'title-too-large', 'Название работы слишком длинное для облака. Сократите его и повторите публикацию.');
  }

  const parsed = parseDocument(record.payload);
  if (!parsed.ok) {
    throw new ApiError(400, 'invalid-document', 'Ссылку не удалось создать: содержимое работы не читается этой версией площадки.', {
      details: parsed.errors,
    });
  }

  const payload = JSON.stringify(encodeDocumentPayload(parsed.document));
  if (utf8ByteSize(payload) > CLOUD_PAYLOAD_MAX_BYTES) {
    throw new ApiError(
      413,
      'payload-too-large',
      'Работа слишком большая для облака. Она сохранена локально: уменьшите условие или число ' + 'построений и повторите публикацию.',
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
