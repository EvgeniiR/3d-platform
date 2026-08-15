import type { FastifyPluginAsync } from 'fastify';

import { requireSession } from '../auth/session';
import { readWritePrecondition } from '../documents/preconditions';
import { parseDocumentRecord } from '../documents/record';
import { readDraft, writeDocument } from '../documents/store';
import { documentReadLimit, documentWriteLimit } from '../rateLimit';

/**
 * Account draft — один документ на пользователя, та же таблица `documents` с `kind='draft'`.
 *
 * Особенность, из-за которой draft вынесен отдельным файлом, а не сведён к сцене: у draft
 * меняется `documentId` — открытие другого документа заменяет draft целиком, и `pullDraft`
 * прямо сравнивает `incoming.documentId !== local.documentId`. Поэтому запись с новым
 * идентификатором — не `UPDATE`, а замена строки в одной транзакции с одним инкрементом
 * `seq` (`writeDocument`). Tombstone для draft не создаётся никогда.
 *
 * Контракт: `GET /api/draft` и `PUT /api/draft` в `docs/backend-api.md`.
 */
export const draftRoutes: FastifyPluginAsync = async (app) => {
  // 200 `{seq, document}`; отсутствующий draft — `{seq: null, document: null}`, не 404.
  // Здесь `seq` принадлежит строке draft (для последующего `If-Match`), а не библиотеке.
  app.get('/', documentReadLimit(), async (request) => {
    const userId = await requireSession(app.db, request);
    return readDraft(app.db, userId);
  });

  // `If-Match: <seq>` либо `If-None-Match: *`; 409 отдаёт облачный draft целиком —
  // он нужен клиенту для `preserveDraftRecovery`. Происхождение проверено хуком приложения.
  app.put('/', documentWriteLimit(), async (request) => {
    const userId = await requireSession(app.db, request);
    const precondition = readWritePrecondition(request);
    // Адрес идентификатора не содержит: у draft он меняется со временем, поэтому сверять
    // его не с чем, кроме самого документа внутри.
    const record = parseDocumentRecord(request.body);
    return writeDocument(app.db, { userId, kind: 'draft', record, precondition });
  });
};
