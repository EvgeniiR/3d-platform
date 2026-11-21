import type { FastifyPluginAsync } from 'fastify';

import { requireStorageSession } from '../auth/session';
import { readMatchPrecondition, readWritePrecondition } from '../documents/preconditions';
import { invalidDocumentIdError, isCloudDocumentId, parseDocumentRecord } from '../documents/record';
import { deleteScene, listScenes, writeDocument } from '../documents/store';
import { ApiError } from '../errors';
import { documentReadLimit, documentWriteLimit } from '../rateLimit';

/**
 * The named scenes of a teacher's library.
 *
 * Here lives the heart of phase 2: the conditional write by `seq` (`If-Match`), the
 * incremental list (`?since=`) and a tombstone instead of the conclusion "not in the list —
 * so deleted". The mechanics themselves are moved into `server/documents/` so that the draft
 * uses exactly the same: a scene and the draft have different addresses, but one table and one write rule.
 *
 * The contract: the "Documents" section of `docs/backend-api.md`; the `409` matrix is there too.
 */
export const sceneRoutes: FastifyPluginAsync = async (app) => {
  // The incremental list: `changes`, `deleted`, the new `seq` cursor, the `full` flag.
  app.get('/', documentReadLimit(), async (request) => {
    const userId = await requireStorageSession(app.db, request);
    return listScenes(app.db, userId, readCursor(request.query));
  });

  // `If-Match: <seq>` or `If-None-Match: *`; 200 `{documentId, seq}` or 409 `{current}`.
  // The origin check is not called here: it is an application hook (`server/requestOrigin.ts`)
  // and fires before the body is parsed on any mutating request.
  app.put<{ Params: { documentId: string } }>('/:documentId', documentWriteLimit(), async (request) => {
    const userId = await requireStorageSession(app.db, request);
    const documentId = request.params.documentId;
    if (!isCloudDocumentId(documentId)) throw invalidDocumentIdError();
    const precondition = readWritePrecondition(request);
    // Body parsing goes last: it is the most expensive, and the refusals above it do not depend
    // on it. The document is checked as a whole before the write — exactly what Firestore Rules
    // could not do at all.
    const record = parseDocumentRecord(request.body, documentId);
    return writeDocument(app.db, { userId, kind: 'scene', record, precondition });
  });

  // Idempotent: a repeated deletion is 200 with the current `seq`, `404` does not occur here.
  app.delete<{ Params: { documentId: string } }>('/:documentId', documentWriteLimit(), async (request) => {
    const userId = await requireStorageSession(app.db, request);
    const documentId = request.params.documentId;
    if (!isCloudDocumentId(documentId)) throw invalidDocumentIdError();
    const { seq } = readMatchPrecondition(request);
    return deleteScene(app.db, { userId, documentId, seq });
  });
};

/**
 * `since` is the last `seq` fully accepted by this device. Omitted or `0` — the full list is
 * requested; anything that is not a decimal number is a client fault.
 */
function readCursor(query: unknown): number {
  const raw = (query as { since?: unknown } | undefined)?.since;
  if (raw === undefined || raw === '') return 0;
  if (typeof raw !== 'string' || !/^\d+$/.test(raw) || !Number.isSafeInteger(Number(raw))) {
    throw new ApiError(400, 'invalid-cursor', 'Не удалось получить список задач: запрос собран неверно. Обновите страницу и повторите.', {
      details: [{ path: 'since', message: 'a non-negative decimal `seq` is required' }],
    });
  }
  return Number(raw);
}
