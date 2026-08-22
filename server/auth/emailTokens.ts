/**
 * Одноразовая ссылка из письма: «задайте пароль».
 *
 * Одна на оба случая — заведение аккаунта и восстановление, — потому что случай на самом
 * деле один: пароль задаёт тот, кто получил письмо. Отдельной ссылки «подтвердить адрес»
 * нет и быть не должно (D-065): переходя по ней, владелец ящика узаконивал бы пароль,
 * заданный кем угодно до него.
 *
 * Устроена как сессия и по тем же причинам: клиенту уходит 256 случайных бит, в базе лежит
 * только `sha256`. Гасится при использовании — письмо в ящике не должно оставаться
 * действующим ключом навсегда.
 */

import { createHash, randomBytes } from 'node:crypto';

import type { Queryable } from '../db/database';

/**
 * Час. Письмо приходит по просьбе, которую может отправить кто угодно, зная адрес, поэтому
 * окно, в котором ссылка опасна, должно быть узким. Не успел — попросил ещё раз; это
 * дешевле, чем сутки действующего ключа в чужом почтовом ящике.
 */
const TTL_MS = 60 * 60 * 1000;

const TOKEN_BYTES = 32;

function hashToken(token: string): Buffer {
  return createHash('sha256').update(token, 'utf8').digest();
}

/**
 * Выдаёт токен и гасит прежние: действующая ссылка на аккаунт должна быть одна. Иначе
 * повторное нажатие «выслать ещё раз» оставляло бы работать и старое письмо — тем самым
 * удваивая число ключей при каждой попытке.
 */
export async function issueEmailToken(db: Queryable, userId: string): Promise<string> {
  const token = randomBytes(TOKEN_BYTES).toString('base64url');
  await db.query('delete from email_tokens where user_id = $1', [userId]);
  await db.query(
    'insert into email_tokens (token_hash, user_id, expires_at) values ($1, $2, $3)',
    [hashToken(token), userId, new Date(Date.now() + TTL_MS)],
  );
  return token;
}

/**
 * Гасит токен и возвращает владельца. `null` — токена нет или он просрочен; для
 * вызывающего это один и тот же исход, и различать их наружу не следует.
 *
 * Удаление и проверка идут одним запросом: между «нашли» и «удалили» два одновременных
 * перехода по одной ссылке успели бы оба, а сброс пароля дважды — это уже не одноразовая
 * ссылка.
 */
export async function consumeEmailToken(db: Queryable, token: string): Promise<string | null> {
  const found = await db.query<{ user_id: string }>(
    'delete from email_tokens where token_hash = $1 and expires_at > now() returning user_id',
    [hashToken(token)],
  );
  return found.rows[0]?.user_id ?? null;
}
