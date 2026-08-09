/** Внешний контракт записей Firestore. Внутри payload остаётся JSON-строка. */

import { isShareId } from '../app/share';

/**
 * Предел относится к UTF-8 JSON, а не к числу JavaScript-символов.
 * Firestore Rules повторяют его через `payload.toUtf8().size()`.
 */
export const CLOUD_PAYLOAD_MAX_BYTES = 192 * 1024;
export const CLOUD_TITLE_MAX_BYTES = 2 * 1024;
export const CLOUD_TIMESTAMP_MAX_BYTES = 64;
export const CLOUD_REVISION_MAX = 2_147_483_647;
const DOCUMENT_ID = /^[A-Za-z0-9_-]{1,128}$/;

const encoder = new TextEncoder();

export function utf8ByteSize(value: string): number {
  return encoder.encode(value).byteLength;
}

export function checkedCloudPayload(value: unknown): string {
  const payload = JSON.stringify(value);
  const bytes = utf8ByteSize(payload);
  if (bytes > CLOUD_PAYLOAD_MAX_BYTES) {
    throw new Error(
      `Документ занимает ${bytes.toLocaleString('ru-RU')} байт; облачный предел — `
      + `${CLOUD_PAYLOAD_MAX_BYTES.toLocaleString('ru-RU')} байт. Работа сохранена локально: `
      + 'уменьшите условие или число построений и повторите отправку.',
    );
  }
  return payload;
}

export function checkedCloudTitle(title: string): string {
  if (utf8ByteSize(title) > CLOUD_TITLE_MAX_BYTES) {
    throw new Error(`Название слишком длинное для облака: предел — ${CLOUD_TITLE_MAX_BYTES} байт UTF-8.`);
  }
  return title;
}

/** Firestore Rules: `revision is int && 1 <= revision <= 2147483647`. */
export function isCloudRevision(value: unknown): value is number {
  return typeof value === 'number'
    && Number.isInteger(value)
    && value >= 1
    && value <= CLOUD_REVISION_MAX;
}

export function checkedCloudRevision(revision: unknown): number {
  if (!isCloudRevision(revision)) {
    throw new Error(`Ревизия документа должна быть целым числом от 1 до ${CLOUD_REVISION_MAX}.`);
  }
  return revision;
}

/** Firestore Rules: строка не длиннее 64 байт UTF-8; формат даты они не разбирают. */
export function isCloudTimestamp(value: unknown): value is string {
  return typeof value === 'string' && utf8ByteSize(value) <= CLOUD_TIMESTAMP_MAX_BYTES;
}

export function checkedCloudTimestamp(value: unknown, field: 'createdAt' | 'updatedAt'): string {
  if (!isCloudTimestamp(value)) {
    throw new Error(`${field} должен быть строкой не длиннее ${CLOUD_TIMESTAMP_MAX_BYTES} байт UTF-8.`);
  }
  return value;
}

export function checkedCloudDocumentId(documentId: string): string {
  if (!DOCUMENT_ID.test(documentId)) {
    throw new Error('Идентификатор документа нельзя использовать в облачном пути. Сохраните работу копией.');
  }
  return documentId;
}

export function checkedCloudShareId(shareId: string): string {
  if (!isShareId(shareId)) throw new Error('Идентификатор онлайн-ссылки имеет неверный формат.');
  return shareId;
}
