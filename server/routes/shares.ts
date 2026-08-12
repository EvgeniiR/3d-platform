import type { FastifyPluginAsync } from 'fastify';

import { isShareId } from '../../src/app/share';
import { requireSession } from '../auth/session';
import { ApiError, shareNotFound } from '../errors';
import { ownerRateKey } from '../rateLimit';
import { parseShareSubmission } from '../shares/shareRecord';
import { listOwnShares, publishShare, readShareSnapshot } from '../shares/store';

/**
 * Публикации: снимок сцены по ссылке. Неизменяем и неотзываем — есть создание и чтение,
 * нет ни `UPDATE`, ни удаления. Ссылка, отданная классу, не может перестать работать
 * посреди урока: отзывать нечего, и ссылка, которой нет, всегда `404`.
 *
 * Отсюда же следует, что квоты на этом эндпоинте нет вовсе: квота без возможности отзыва
 * была бы стеной, которую учитель никогда не разберёт. Рост сдерживает только rate limit —
 * он ограничен по времени и отпускает сам, без обращения к владельцу площадки.
 *
 * Контракт: раздел «Публикации» в `docs/backend-api.md`.
 */

/**
 * Пределы из контракта. Числа там названы предложением и настраиваются по наблюдению за
 * нагрузкой; закреплены структура групп и то, что превышение даёт `429` с `Retry-After`.
 */
const PUBLISH_PER_HOUR = 10;
const PUBLISH_PER_DAY = 20;
const LIST_PER_HOUR = 60;
/** Публичное чтение считается по IP и обязано пережить целый класс за одним школьным NAT. */
const READ_PER_5_MINUTES = 300;

export const shareRoutes: FastifyPluginAsync = async (app) => {
  // Ключ пределов публикации и списка — пользователь целиком, а не отдельная его сессия:
  // суточный предел заменяет собой отменённую квоту публикаций, и второе открытое окно не
  // должно его удваивать. Общая реализация — в `server/rateLimit.ts`.
  const byOwner = ownerRateKey(app);

  // Требует сессии. `INSERT … ON CONFLICT DO NOTHING`; ноль строк — 409 `share-exists`,
  // кроме точного повтора того же владельца: он даёт 201.
  app.post(
    '/',
    {
      config: { rateLimit: { max: PUBLISH_PER_HOUR, timeWindow: '1 hour', keyGenerator: byOwner } },
      // Суточный предел — тот самый заменитель отменённой квоты публикаций: он удерживает
      // рост диска, но к утру отпускает сам и никого не запирает навсегда.
      preHandler: app.rateLimit({ max: PUBLISH_PER_DAY, timeWindow: '1 day', keyGenerator: byOwner }),
    },
    async (request, reply) => {
      const ownerId = await requireSession(app.db, request);
      const share = parseShareSubmission(request.body);

      if ((await publishShare(app.db, ownerId, share)) === 'taken') {
        // Тела `current` у этого `409` нет: чужой снимок наружу не отдаётся. Повтор
        // возможен только с новым `shareId` — коллизия 96-битного случайного
        // идентификатора означает не гонку, а неисправность генератора.
        throw new ApiError(
          409,
          'share-exists',
          'Ссылку не удалось создать: такой адрес уже занят. Опубликуйте работу ещё раз, '
          + 'ссылка получит новый адрес.',
        );
      }

      reply.status(201);
      return { shareId: share.shareId };
    },
  );

  // Только владельцу: чужие снимки не перечисляются никогда, анонимный запрос — 401.
  app.get(
    '/',
    { config: { rateLimit: { max: LIST_PER_HOUR, timeWindow: '1 hour', keyGenerator: byOwner } } },
    async (request) => {
      const ownerId = await requireSession(app.db, request);
      return { shares: await listOwnShares(app.db, ownerId) };
    },
  );

  // Публичный: cookie не требуется и не проверяется — получатель ссылки может быть кем
  // угодно. Несуществующий снимок — 404, и это единственная причина его отсутствия.
  app.get<{ Params: { shareId: string } }>(
    '/:shareId',
    { config: { rateLimit: { max: READ_PER_5_MINUTES, timeWindow: '5 minutes' } } },
    async (request) => {
      const { shareId } = request.params;
      if (!isShareId(shareId)) {
        throw new ApiError(400, 'invalid-share-id', 'Адрес ссылки повреждён: такой ссылки не бывает.');
      }

      const found = await readShareSnapshot(app.db, shareId);
      if (found === null) throw shareNotFound();

      // Тело отдаётся ровно тем, каким его записали, без повторной проверки валидатором:
      // запись, сделанная до ужесточения разбора, — это «непонятная запись» на стороне
      // клиента (`invalid`), а не отсутствие снимка (`not-found`).
      return {
        format: 'stereometry-share',
        version: 1,
        shareId: found.shareId,
        createdAt: found.createdAt,
        title: found.title,
        payload: JSON.parse(found.payload) as unknown,
      };
    },
  );
};
