/**
 * Аккаунт по профилю провайдера.
 *
 * Главное решение здесь — то, чего этот модуль **не** делает: он никогда не ищет
 * пользователя по адресу почты. Идентичность — это пара `(provider, provider_user_id)`,
 * и одна и та же почта у двух провайдеров даёт два независимых аккаунта. Автолинковка по
 * адресу — известный способ захвата: провайдер, не проверяющий почту, позволил бы завести
 * у себя ящик жертвы и войти в её аккаунт. Почта у нас хранится ради показа в интерфейсе и
 * ни на что не влияет.
 */

import type { Database } from '../db/database';
import type { ProviderName, ProviderProfile } from './oauthProviders';

export interface AccountUser {
  readonly uid: string;
  readonly email: string | null;
  readonly displayName: string | null;
  readonly photoURL: string | null;
}

interface UserRow {
  readonly id: string;
  readonly display_name: string | null;
  readonly email: string | null;
  readonly photo_url: string | null;
}

/**
 * Находит аккаунт по идентичности либо заводит новый. Профиль переписывается при каждом
 * входе: имя и аватар у провайдера меняются, и показывать устаревшие незачем.
 *
 * Всё одной транзакцией. Одновременный первый вход в двух вкладках упрётся в первичный
 * ключ `identities`, транзакция откатится целиком (осиротевшей строки `users` не
 * останется), и вход закончится `/?auth=failed` — повтор пройдёт уже по ветке «нашли».
 */
export async function findOrCreateUser(
  db: Database,
  provider: ProviderName,
  profile: ProviderProfile,
): Promise<string> {
  return db.transaction(async (tx) => {
    const found = await tx.query<{ user_id: string }>(
      'select user_id from identities where provider = $1 and provider_user_id = $2',
      [provider, profile.providerUserId],
    );
    const existing = found.rows[0];
    if (existing) {
      await tx.query(
        'update users set display_name = $2, email = $3, photo_url = $4 where id = $1',
        [existing.user_id, profile.displayName, profile.email, profile.photoUrl],
      );
      return existing.user_id;
    }

    const created = await tx.query<{ id: string }>(
      'insert into users (display_name, email, photo_url) values ($1, $2, $3) returning id',
      [profile.displayName, profile.email, profile.photoUrl],
    );
    const userId = created.rows[0].id;
    await tx.query(
      'insert into identities (provider, provider_user_id, user_id) values ($1, $2, $3)',
      [provider, profile.providerUserId, userId],
    );
    return userId;
  });
}

/**
 * Профиль для `GET /api/auth/me` в форме `AuthUser` (`src/auth/authService.ts`).
 * `null` — сессия ссылается на удалённого пользователя; для вызывающего это `401`.
 */
export async function readAccountUser(db: Database, userId: string): Promise<AccountUser | null> {
  const found = await db.query<UserRow>(
    'select id, display_name, email, photo_url from users where id = $1',
    [userId],
  );
  const row = found.rows[0];
  if (!row) return null;
  return {
    uid: row.id,
    email: row.email,
    displayName: row.display_name,
    photoURL: row.photo_url,
  };
}
