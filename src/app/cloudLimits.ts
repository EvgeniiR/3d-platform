import { appLocale } from '../i18n/locale';
import { tr } from '../i18n/messages';
/**
 * Limits of a cloud write: the shared contract of the client, the server and the database.
 *
 * The module knows no cloud provider. The checks run here before the network call so that the
 * user gets an intelligible reason for the refusal instead of a transport error, but the client
 * check is not a protection: the very same limits must be repeated by the server's request
 * validation and by the `CHECK` constraints in the DB schema. The numbers live in one place
 * precisely for that reason — otherwise three copies of a limit drift apart silently.
 */

import { isShareId } from './share';

/**
 * The limit applies to UTF-8 JSON, not to the number of JavaScript characters: what is counted
 * is the bytes of the record. The server check and the DB `CHECK` measure the same quantity (in a
 * UTF-8 database that is `octet_length(payload)`).
 */
export const CLOUD_PAYLOAD_MAX_BYTES = 1024 * 1024;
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
      tr("Документ занимает {{0}} байт; облачный предел — ", [bytes.toLocaleString(appLocale())])
      + tr("{{0}} байт. Работа сохранена локально: ", [CLOUD_PAYLOAD_MAX_BYTES.toLocaleString(appLocale())])
      + tr("уменьшите условие или число построений и повторите отправку."),
    );
  }
  return payload;
}

export function checkedCloudTitle(title: string): string {
  if (utf8ByteSize(title) > CLOUD_TITLE_MAX_BYTES) {
    throw new Error(tr("Название слишком длинное для облака: предел — {{0}} байт UTF-8.", [CLOUD_TITLE_MAX_BYTES]));
  }
  return title;
}

/**
 * A revision is an integer from 1 to `CLOUD_REVISION_MAX`: the upper bound is chosen so that the
 * number fits the storage's 32-bit signed integer. The server check and the `CHECK` on the
 * `revision` column repeat the same condition.
 */
export function isCloudRevision(value: unknown): value is number {
  return typeof value === 'number'
    && Number.isInteger(value)
    && value >= 1
    && value <= CLOUD_REVISION_MAX;
}

export function checkedCloudRevision(revision: unknown): number {
  if (!isCloudRevision(revision)) {
    throw new Error(tr("Ревизия документа должна быть целым числом от 1 до {{0}}.", [CLOUD_REVISION_MAX]));
  }
  return revision;
}

/**
 * A timestamp is a string no longer than 64 UTF-8 bytes; the date format is not parsed here.
 * The value comes from the device and is used for sorting and resolving divergences, so only
 * its length is limited. The server check and the DB `CHECK` do the same.
 */
export function isCloudTimestamp(value: unknown): value is string {
  return typeof value === 'string' && utf8ByteSize(value) <= CLOUD_TIMESTAMP_MAX_BYTES;
}

export function checkedCloudTimestamp(value: unknown, field: 'createdAt' | 'updatedAt'): string {
  if (!isCloudTimestamp(value)) {
    throw new Error(tr("{{0}} должен быть строкой не длиннее {{1}} байт UTF-8.", [field, CLOUD_TIMESTAMP_MAX_BYTES]));
  }
  return value;
}

/** A document id ends up in the record's address, so its format is restricted. */
export function checkedCloudDocumentId(documentId: string): string {
  if (!DOCUMENT_ID.test(documentId)) {
    throw new Error(tr("Идентификатор документа нельзя использовать в облачном пути. Сохраните работу копией."));
  }
  return documentId;
}

export function checkedCloudShareId(shareId: string): string {
  if (!isShareId(shareId)) throw new Error(tr("Идентификатор онлайн-ссылки имеет неверный формат."));
  return shareId;
}
