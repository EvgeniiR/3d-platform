import type { FastifyPluginAsync } from 'fastify';

import { requireStorageSession } from '../auth/session';
import { readWritePrecondition } from '../documents/preconditions';
import { parseDocumentRecord } from '../documents/record';
import { readDraft, writeDocument } from '../documents/store';
import { documentReadLimit, documentWriteLimit } from '../rateLimit';

/**
 * The account draft — one document per user, the same `documents` table with `kind='draft'`.
 *
 * The peculiarity because of which the draft is moved to a separate file rather than reduced
 * to a scene: the draft's `documentId` changes — opening another document replaces the draft
 * entirely, and `pullDraft` directly compares `incoming.documentId !== local.documentId`. So
 * a write with a new identifier is not an `UPDATE` but a replacement of the row in one
 * transaction with one `seq` increment (`writeDocument`). A tombstone is never created for the draft.
 *
 * The contract: `GET /api/draft` and `PUT /api/draft` in `docs/backend-api.md`.
 */
export const draftRoutes: FastifyPluginAsync = async (app) => {
  // 200 `{seq, document}`; an absent draft is `{seq: null, document: null}`, not 404.
  // Here `seq` belongs to the draft row (for a subsequent `If-Match`), not to the library.
  app.get('/', documentReadLimit(), async (request) => {
    const userId = await requireStorageSession(app.db, request);
    return readDraft(app.db, userId);
  });

  // `If-Match: <seq>` or `If-None-Match: *`; the 409 gives the cloud draft whole — the client
  // needs it for `preserveDraftRecovery`. The origin is checked by the application hook.
  app.put('/', documentWriteLimit(), async (request) => {
    const userId = await requireStorageSession(app.db, request);
    const precondition = readWritePrecondition(request);
    // The address contains no identifier: for the draft it changes over time, so there is
    // nothing to check it against except the document inside.
    const record = parseDocumentRecord(request.body);
    return writeDocument(app.db, { userId, kind: 'draft', record, precondition });
  });
};
