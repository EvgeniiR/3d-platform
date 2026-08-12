/**
 * Проверка происхождения изменяющего запроса — единственная на всё приложение.
 *
 * `SameSite=Lax` уже не пускает cookie в кросс-сайтовый `POST`/`PUT`/`DELETE`, но полагаться
 * только на него нельзя: правило живёт в браузере, а не на сервере. Поэтому изменяющий
 * запрос обязан назвать себя — либо `Origin`, равным origin площадки, либо
 * `Sec-Fetch-Site: same-origin`. Оба заголовка проставляет сам браузер, подделать их со
 * страницы нельзя, поэтому отдельного CSRF-токена в контракте нет и не нужно.
 *
 * Правило сквозное, поэтому и живёт оно одним хуком приложения, а не вызовом в каждом
 * обработчике: обработчик, который забыли пометить, — это дыра, которую не видно ни в
 * коде маршрута, ни в тесте области.
 *
 * **Почему `onRequest`, а не `preHandler`.** Хук срабатывает до разбора тела, поэтому
 * запрос со стороннего сайта отклоняется, не потратив ни байта на чтение своих двух
 * мегабайт. Плата — `403` вместо `400 invalid-json` у запроса, который одновременно и не с
 * этой площадки, и с повреждённым телом; это правильный порядок: чужому запросу незачем
 * сообщать, что именно в его теле не так.
 */

import type { FastifyInstance, FastifyRequest } from 'fastify';

import { ApiError } from './errors';

/** Методы, меняющие состояние. `GET`/`HEAD` сюда не входят: переход по адресу — не запись. */
const MUTATING_METHODS = new Set(['POST', 'PUT', 'PATCH', 'DELETE']);

export function forbiddenOrigin(): ApiError {
  // Правильно работающий клиент этого ответа не получает никогда: он означает
  // неисправность или подделку запроса, и повтор её не исправит.
  return new ApiError(
    403,
    'forbidden-origin',
    'Запрос пришёл не с этой площадки, поэтому облако его не приняло. Обновите страницу и повторите.',
  );
}

export function isSameOrigin(request: FastifyRequest, publicOrigin: string): boolean {
  if (request.headers.origin === publicOrigin) return true;
  return request.headers['sec-fetch-site'] === 'same-origin';
}

/**
 * Вешает проверку на все изменяющие запросы под `/api`.
 *
 * Возврат OAuth (`GET /api/auth/:provider/callback`) под правило не попадает намеренно: это
 * переход по адресу, который делает сам провайдер, заголовка происхождения площадки у него
 * нет и быть не может. Именно поэтому проверка смотрит на метод, а не на список маршрутов.
 */
export function registerOriginCheck(app: FastifyInstance): void {
  app.addHook('onRequest', async (request) => {
    if (!MUTATING_METHODS.has(request.method)) return;
    if (!request.url.startsWith('/api')) return;
    if (isSameOrigin(request, app.config.publicOrigin)) return;
    throw forbiddenOrigin();
  });
}
