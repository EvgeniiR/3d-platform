/**
 * Сессия: единственный способ узнать, кто прислал запрос.
 *
 * Чем бы учитель ни вошёл — паролем, Google или Яндекс ID, — дальше он опознаётся только
 * сессией: ни пароль, ни токен провайдера повторно не спрашиваются и в браузере не живут.
 * Отсюда два решения, определяющие остальное.
 *
 * **Токен непрозрачен и не является JWT.** Клиенту достаётся 256 случайных бит, а в базе
 * лежит только их `sha256`. Утечка дампа не даёт войти ни за кого: по хешу токен не
 * восстановить. Обратная сторона JWT — невозможность отозвать выданное до истечения
 * срока — здесь нам не нужна и не оплачивается ничем.
 *
 * **Токен живёт в httpOnly cookie, а не в JavaScript.** Страница отдаётся с того же
 * origin, что и API, поэтому кросс-доменных сложностей нет, а скрипт на странице до
 * значения не дотягивается вовсе — в отличие от прежней модели с токеном Firebase в
 * браузере. `SameSite=Lax` отсекает межсайтовые изменяющие запросы, оставляя переходы по
 * ссылке рабочими: получатель ссылки на снимок должен открыть её и будучи вошедшим.
 */

import { createHash, randomBytes, timingSafeEqual } from 'node:crypto';
import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';

import type { Queryable } from '../db/database';
import { unauthenticated } from '../errors';

export const SESSION_COOKIE = 'session';

/** Срок жизни сессии. Скользящий: активная работа не выбрасывает учителя посреди урока. */
export const SESSION_TTL_MS = 30 * 24 * 60 * 60 * 1000;

/** Продлеваем не чаще раза в сутки — иначе каждый запрос был бы записью в базу. */
const SESSION_REFRESH_AFTER_MS = 24 * 60 * 60 * 1000;

const TOKEN_BYTES = 32;

function hashToken(token: string): Buffer {
  return createHash('sha256').update(token, 'utf8').digest();
}

/**
 * Заводит сессию и ставит cookie. Вызывается только после того, как провайдер подтвердил
 * личность: сам по себе этот модуль никого не аутентифицирует.
 */
export async function createSession(
  db: Queryable,
  reply: FastifyReply,
  userId: string,
  secure: boolean,
): Promise<void> {
  const token = randomBytes(TOKEN_BYTES).toString('base64url');
  const expiresAt = new Date(Date.now() + SESSION_TTL_MS);

  await db.query(
    'insert into sessions (token_hash, user_id, expires_at) values ($1, $2, $3)',
    [hashToken(token), userId, expiresAt],
  );

  setSessionCookie(reply, token, secure);
}

/** Одно место, где описаны атрибуты cookie сессии: выдача и продление обязаны совпадать. */
function setSessionCookie(reply: FastifyReply, token: string, secure: boolean): void {
  reply.setCookie(SESSION_COOKIE, token, {
    httpOnly: true,
    secure,
    sameSite: 'lax',
    path: '/',
    expires: new Date(Date.now() + SESSION_TTL_MS),
  });
}

/**
 * Кто прислал запрос, или `null`. Просроченная сессия удаляется на месте: чистка по
 * расписанию нужна для мусора, но собственную протухшую запись дешевле убрать сразу.
 */
export async function readSession(db: Queryable, request: FastifyRequest): Promise<string | null> {
  const token = request.cookies[SESSION_COOKIE];
  if (!token) return null;

  const tokenHash = hashToken(token);
  const found = await db.query<{ user_id: string; expires_at: Date }>(
    'select user_id, expires_at from sessions where token_hash = $1',
    [tokenHash],
  );
  const session = found.rows[0];
  if (!session) return null;

  if (session.expires_at.getTime() <= Date.now()) {
    await db.query('delete from sessions where token_hash = $1', [tokenHash]);
    return null;
  }

  // Скользящее продление. Записываем редко, поэтому обычный запрос остаётся чтением.
  if (session.expires_at.getTime() - Date.now() < SESSION_TTL_MS - SESSION_REFRESH_AFTER_MS) {
    await db.query(
      'update sessions set expires_at = $2 where token_hash = $1',
      [tokenHash, new Date(Date.now() + SESSION_TTL_MS)],
    );
    // Продлить срок только в базе недостаточно: cookie выдана на тридцать суток от входа, и
    // ровно через тридцать суток браузер выбросил бы её сам — у ежедневно работающего
    // учителя, чья строка в базе к тому моменту продлена. Само продление cookie делает хук
    // ниже: `readSession` вызывается отовсюду, и тащить `reply` во все эти места незачем.
    (request as RequestWithRefresh)[REFRESHED] = token;
  }

  return session.user_id;
}

/** Метка «cookie этой сессии пора переставить», живёт один запрос. */
const REFRESHED = Symbol('session-refreshed');

interface RequestWithRefresh extends FastifyRequest {
  [REFRESHED]?: string;
}

/**
 * Досылает продлённую cookie сессии. Регистрируется один раз на приложение: правило
 * сквозное, а обработчик, который забыли пометить, — это тихо истёкший вход.
 */
export function registerSessionRefresh(app: FastifyInstance, secure: boolean): void {
  app.addHook('onSend', async (request, reply) => {
    const token = (request as RequestWithRefresh)[REFRESHED];
    if (token) setSessionCookie(reply, token, secure);
  });
}

/** То же, но отсутствие сессии — это `401`, а не пустой результат. */
export async function requireSession(db: Queryable, request: FastifyRequest): Promise<string> {
  const userId = await readSession(db, request);
  if (userId === null) throw unauthenticated();
  return userId;
}

/**
 * Выход. Cookie снимается всегда, даже если записи в базе уже не было: иначе браузер
 * продолжал бы носить мёртвый токен, а учитель видел бы себя вошедшим.
 */
export async function destroySession(
  db: Queryable,
  request: FastifyRequest,
  reply: FastifyReply,
): Promise<void> {
  // Cookie этим запросом уже переставлена — значит метка продления устарела. Без её снятия
  // хук `onSend` дописал бы **вторую** `Set-Cookie` с только что удалённым токеном, и
  // браузер применил бы именно её: человек, сменивший пароль, оказался бы снаружи.
  delete (request as RequestWithRefresh)[REFRESHED];

  const token = request.cookies[SESSION_COOKIE];
  if (token) {
    await db.query('delete from sessions where token_hash = $1', [hashToken(token)]);
  }
  reply.clearCookie(SESSION_COOKIE, { path: '/' });
}

/**
 * Смена сессии при входе: старая запись удаляется до выдачи новой. Без этого вход по
 * уже имеющейся cookie оставлял бы прежний токен действительным — классическая фиксация
 * сессии, когда подсунутое заранее значение продолжает работать после входа жертвы.
 */
export async function rotateSession(
  db: Queryable,
  request: FastifyRequest,
  reply: FastifyReply,
  userId: string,
  secure: boolean,
): Promise<void> {
  await destroySession(db, request, reply);
  await createSession(db, reply, userId, secure);
}

/**
 * Убивает все сессии пользователя. Нужна ровно там, где смена пароля означает «доступ
 * потерян»: при восстановлении по ссылке из письма. Если пароль меняли потому, что в
 * аккаунт вошёл чужой, то оставить его сессию живой значит не сделать ничего — он и не
 * заметит, что пароль сменился.
 */
export async function destroyAllSessions(db: Queryable, userId: string): Promise<void> {
  await db.query('delete from sessions where user_id = $1', [userId]);
}

/** Уборка просроченного. Вызывается по расписанию, не на пути запроса. */
export async function deleteExpiredSessions(db: Queryable): Promise<number> {
  const result = await db.query('delete from sessions where expires_at <= now()');
  return result.rowCount;
}

/**
 * Сравнение секретов постоянного времени — для `state` и прочих коротких значений, где
 * сравнение по `===` подтекает информацию о совпавшем префиксе.
 */
export function safeEqual(a: string, b: string): boolean {
  const left = Buffer.from(a, 'utf8');
  const right = Buffer.from(b, 'utf8');
  if (left.length !== right.length) return false;
  return timingSafeEqual(left, right);
}
