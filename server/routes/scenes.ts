import type { FastifyPluginAsync } from 'fastify';

import { requireSession } from '../auth/session';
import { readMatchPrecondition, readWritePrecondition } from '../documents/preconditions';
import { invalidDocumentIdError, isCloudDocumentId, parseDocumentRecord } from '../documents/record';
import { deleteScene, listScenes, writeDocument } from '../documents/store';
import { ApiError } from '../errors';
import { documentReadLimit, documentWriteLimit } from '../rateLimit';

/**
 * Именованные сцены библиотеки учителя.
 *
 * Здесь живёт сердце фазы 2: условная запись по `seq` (`If-Match`), инкрементальный
 * список (`?since=`) и tombstone вместо вывода «нет в списке — значит удалено». Сама
 * механика вынесена в `server/documents/`, чтобы draft пользовался ровно ею же: у сцены и
 * draft разные адреса, но одна таблица и одно правило записи.
 *
 * Контракт: раздел «Документы» в `docs/backend-api.md`, матрица `409` — там же.
 */
export const sceneRoutes: FastifyPluginAsync = async (app) => {
  // Инкрементальный список: `changes`, `deleted`, новый курсор `seq`, признак `full`.
  app.get('/', documentReadLimit(), async (request) => {
    const userId = await requireSession(app.db, request);
    return listScenes(app.db, userId, readCursor(request.query));
  });

  // `If-Match: <seq>` либо `If-None-Match: *`; 200 `{documentId, seq}` либо 409 `{current}`.
  // Проверка происхождения здесь не вызывается: она хук приложения (`server/requestOrigin.ts`)
  // и срабатывает до разбора тела на любом изменяющем запросе.
  app.put<{ Params: { documentId: string } }>('/:documentId', documentWriteLimit(), async (request) => {
    const userId = await requireSession(app.db, request);
    const documentId = request.params.documentId;
    if (!isCloudDocumentId(documentId)) throw invalidDocumentIdError();
    const precondition = readWritePrecondition(request);
    // Разбор тела идёт последним: он самый дорогой, а отказы выше по списку от него не
    // зависят. Документ проверяется целиком до записи — именно этого Firestore Rules не
    // умели в принципе.
    const record = parseDocumentRecord(request.body, documentId);
    return writeDocument(app.db, { userId, kind: 'scene', record, precondition });
  });

  // Идемпотентно: повторное удаление — 200 с текущим `seq`, `404` здесь не бывает.
  app.delete<{ Params: { documentId: string } }>('/:documentId', documentWriteLimit(), async (request) => {
    const userId = await requireSession(app.db, request);
    const documentId = request.params.documentId;
    if (!isCloudDocumentId(documentId)) throw invalidDocumentIdError();
    const { seq } = readMatchPrecondition(request);
    return deleteScene(app.db, { userId, documentId, seq });
  });
};

/**
 * `since` — последний `seq`, целиком принятый этим устройством. Опущен или `0` —
 * запрашивается полный список; всё, что не десятичное число, — неисправность клиента.
 */
function readCursor(query: unknown): number {
  const raw = (query as { since?: unknown } | undefined)?.since;
  if (raw === undefined || raw === '') return 0;
  if (typeof raw !== 'string' || !/^\d+$/.test(raw) || !Number.isSafeInteger(Number(raw))) {
    throw new ApiError(
      400,
      'invalid-cursor',
      'Не удалось получить список сцен: запрос собран неверно. Обновите страницу и повторите.',
      { details: [{ path: 'since', message: 'нужен неотрицательный десятичный `seq`' }] },
    );
  }
  return Number(raw);
}
