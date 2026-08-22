/**
 * Общий слой rate limit: ключи счётчиков и пределы групп из «Лимиты и квоты»
 * (`docs/backend-api.md`).
 *
 * Числа в контракте названы предложением и настраиваются по наблюдению за нагрузкой;
 * закреплены структура групп и то, что превышение даёт `429` с `Retry-After`. Сам плагин
 * регистрируется в `server/app.ts` с `global: false`: предел — свойство группы маршрутов, а
 * не всего сервера, поэтому маршрут объявляет свой предел сам.
 *
 * **Почему ключ не адрес.** За одним школьным NAT сидит целый кабинет: общий счётчик по IP
 * отказывал бы всем сразу из-за одного. Ключом служит тот, кто прислал запрос, а адрес
 * остаётся только там, где спрашивающий ещё не назвался (начало входа, публичное чтение
 * снимка) — иначе перебор без cookie шёл бы мимо любого предела.
 */

import { createHash } from 'node:crypto';
import type { FastifyInstance, FastifyRequest } from 'fastify';

import { SESSION_COOKIE, readSession } from './auth/session';

/** `PUT`/`DELETE` под `/api/scenes`, `PUT /api/draft`: выгрузка очереди пачками и автосохранение draft. */
export const DOCUMENT_WRITES_PER_MINUTE = 240;
/** `GET /api/scenes`, `GET /api/draft`. */
export const DOCUMENT_READS_PER_MINUTE = 60;

/**
 * Ключ по сессии — без обращения к базе и без токена в памяти ограничителя.
 *
 * В счётчик кладётся `sha256` от cookie, а не она сама: хранилище пределов живёт в памяти
 * процесса рядом с журналом и дампами, и действующий токен сессии там не нужен никому.
 * Запрос без cookie считается по адресу: иначе все анонимы делили бы один счётчик.
 */
export function sessionRateKey(request: FastifyRequest): string {
  const token = request.cookies[SESSION_COOKIE];
  if (!token) return `ip:${request.ip}`;
  return `s:${createHash('sha256').update(token, 'utf8').digest('base64url')}`;
}

/**
 * Ключ паролевых форм: адрес плюс сеть, а не одна сеть.
 *
 * За одним школьным NAT сидит целый кабинет, и счётчик по адресу запроса закрывал бы вход
 * всей школе из-за одного человека, дважды промахнувшегося мимо пароля, — ровно то, чего
 * это правило избегает во всех остальных группах. Перебор при этом режется не хуже: он
 * идёт по конкретному аккаунту, то есть по конкретному адресу почты.
 *
 * Адрес берётся из уже разобранного тела, поэтому предел на этих маршрутах считается на
 * `preHandler`, а не на `onRequest`. Тело здесь маленькое и разбор его дёшев — в отличие от
 * документов, где ранний отказ экономит мегабайты.
 */
export function passwordFormRateKey(request: FastifyRequest): string {
  const body = request.body as { email?: unknown } | undefined;
  const email = typeof body?.email === 'string' ? body.email.trim().toLowerCase() : '';
  return email === '' ? `ip:${request.ip}` : `pw:${email}|${request.ip}`;
}

/**
 * Ключ по владельцу: та же сессия, но приведённая к пользователю запросом в базу.
 *
 * Дороже `sessionRateKey` ровно на одно чтение сессии, поэтому применяется там, где предел
 * должен быть общим для всех устройств человека, а не своим у каждого: суточный предел
 * публикаций — заменитель отменённой квоты, и второе открытое окно не должно его удваивать.
 */
export function ownerRateKey(app: FastifyInstance) {
  return async (request: FastifyRequest): Promise<string> => {
    const userId = await readSession(app.db, request);
    return userId === null ? `ip:${request.ip}` : `user:${userId}`;
  };
}

/**
 * Пределы документов. Возвращаются функциями, а не общими константами: настройки маршрута
 * принадлежат маршруту, и один объект, разделённый двумя регистрациями, однажды свяжет их
 * между собой незаметно.
 *
 * Ключ здесь `sessionRateKey`, то есть счётчик свой у каждого устройства учителя. Для
 * записей это и есть нужное поведение: пределы рассчитаны на темп одного клиента (пачка
 * очереди в 25 операций, автосохранение draft), а лишний запрос в базу на каждом обращении
 * ради общего на все устройства счётчика оплачивался бы на пути каждой записи.
 */
export function documentWriteLimit() {
  return { config: { rateLimit: { max: DOCUMENT_WRITES_PER_MINUTE, timeWindow: '1 minute', keyGenerator: sessionRateKey } } };
}

export function documentReadLimit() {
  return { config: { rateLimit: { max: DOCUMENT_READS_PER_MINUTE, timeWindow: '1 minute', keyGenerator: sessionRateKey } } };
}
