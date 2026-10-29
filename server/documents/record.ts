import { encodeDocumentPayload } from '../../src/app/documentPayload';
/**
 * Parsing a submitted document record and what the whole migration was undertaken for:
 * **server-side validation of the content**.
 *
 * Firestore Rules could not look inside a document at all — they saw a string and its length.
 * Here the record passes through the same `parseDocument` as on the client, and an invalid
 * document is rejected before the write. For the same reason what lands in the database is
 * not what was sent but the **canonical record of the parsed document**: what the validator
 * accepted and what will be returned to the devices are one and the same text.
 *
 * The limits are imported from `src/app/cloudLimits.ts` and are not duplicated as numbers:
 * three copies of a limit drift apart silently. For the same reason the `checked*` functions
 * are reused here together with their product texts — the message is shown to the teacher verbatim.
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
 * A document record ready to go into a `documents` row. `payload` is already a canonical JSON
 * string: it also takes part in the comparison on a repeat of the operation.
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
 * Details in the response are only as many as needed to understand the cause from the log. The
 * restriction is essential: for a document with hundreds of points the list of findings is itself a large body.
 */
const MAX_DETAILS = 20;

const INVALID_DOCUMENT = 'Работа записана в непонятном для облака виде и не отправлена. Она сохранена локально.';

function reason(error: unknown, fallback: string): string {
  return error instanceof Error ? error.message : fallback;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

/** The identifier format lives in `cloudLimits`; here is only the translation of a refusal into a response code. */
export function isCloudDocumentId(value: unknown): value is string {
  if (typeof value !== 'string') return false;
  try {
    checkedCloudDocumentId(value);
    return true;
  } catch {
    return false;
  }
}

/** The identifier goes into the record's address, so its format is limited at the boundary too. */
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
  // A mismatch of the envelope with the content is a client fault, not the teacher's work: the
  // text speaks about sending, and the detail goes to the log.
  return new ApiError(
    400,
    'inconsistent-envelope',
    'Работа не отправлена: её описание не совпадает с содержимым. Работа сохранена локально.',
    { details: [{ path: field, message }] },
  );
}

/**
 * Parsing the record body. `expectedDocumentId` is set for a scene (it arrives in the address)
 * and omitted for the draft, whose address contains no identifier.
 */
export function parseDocumentRecord(body: unknown, expectedDocumentId?: string): DocumentRecord {
  if (!isRecord(body)) throw invalidDocument([{ path: '', message: 'a document record object is required' }]);

  if (!isCloudDocumentId(body.documentId)) throw invalidDocumentIdError();
  const documentId = body.documentId;
  if (expectedDocumentId !== undefined && documentId !== expectedDocumentId) {
    throw inconsistent('documentId', 'the identifier in the address and in the record differ');
  }

  if (!isCloudRevision(body.revision)) {
    throw invalidDocument([{ path: 'revision', message: 'revision is an integer from 1 to 2147483647' }]);
  }
  for (const field of ['createdAt', 'updatedAt'] as const) {
    try {
      checkedCloudTimestamp(body[field], field);
    } catch (error) {
      throw invalidDocument([{ path: field, message: reason(error, `${field} was not read as a timestamp`) }]);
    }
  }
  const createdAt = body.createdAt as string;
  const updatedAt = body.updatedAt as string;

  if (typeof body.source !== 'string') {
    throw invalidDocument([{ path: 'source', message: 'the document source must be a string' }]);
  }
  if (typeof body.title !== 'string') {
    throw invalidDocument([{ path: 'title', message: 'the title must be a string' }]);
  }
  try {
    checkedCloudTitle(body.title);
  } catch (error) {
    throw new ApiError(413, 'title-too-large', reason(error, 'Название слишком длинное для облака.'), { cause: error });
  }

  // This is where what Firestore Rules could not do happens: the document is parsed as a whole.
  const parsed = parseDocument(body.payload);
  if (!parsed.ok) throw invalidDocument(parsed.errors);
  const document = parsed.document;

  // The same four checks that reading a Firestore record does today (`fromRow`): the envelope
  // is denormalized for the list, and a diverged envelope would mean a list that lies.
  if (document.documentId !== documentId) throw inconsistent('payload.documentId', 'the identifier inside the document differs');
  if (document.revision !== body.revision) throw inconsistent('payload.revision', 'the revision inside the document differs');
  if (document.provenance.source !== body.source) {
    throw inconsistent('payload.provenance.source', 'the source inside the document differs');
  }
  if (document.scene.title !== body.title) throw inconsistent('payload.scene.title', 'the title inside the document differs');

  let payload: string;
  try {
    // The limit is applied to the canonical record of the parsed document, not to the bytes
    // sent: the client's check is courtesy, the authority is this one.
    payload = checkedCloudPayload(encodeDocumentPayload(document));
  } catch (error) {
    throw new ApiError(413, 'payload-too-large', reason(error, 'Работа слишком большая для облака.'), { cause: error });
  }

  return { documentId, revision: body.revision, createdAt, updatedAt, source: body.source, title: body.title, payload };
}
