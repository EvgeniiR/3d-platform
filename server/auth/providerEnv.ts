/**
 * Секреты приложений у провайдеров — из окружения.
 *
 * Почему не в `config.ts`. Общая конфигурация проверяется один раз при старте и валит
 * сервер на первой же неполноте: без `DATABASE_URL` работать нельзя вовсе. С провайдерами
 * входа это правило не совпадает. Их три, каждый настраивается отдельно и в своё время
 * (регистрация приложения в VK ID и Yandex ID — небыстрая внешняя процедура), а сервер без
 * настроенного Google обязан подниматься и обслуживать всё остальное: чтение публикаций,
 * синхронизацию уже вошедших, проверку живости. Поэтому отсутствие секретов — не отказ
 * старта, а отсутствие одного способа входа, и проверяется оно в момент обращения к
 * маршруту, а не в `loadConfig`.
 *
 * Формат имён: `OAUTH_<PROVIDER>_CLIENT_ID` и `OAUTH_<PROVIDER>_CLIENT_SECRET`.
 */

import type { ProviderName } from './oauthProviders';

export interface ProviderCredentials {
  readonly clientId: string;
  readonly clientSecret: string;
}

function envNames(provider: ProviderName): { id: string; secret: string } {
  const prefix = `OAUTH_${provider.toUpperCase()}`;
  return { id: `${prefix}_CLIENT_ID`, secret: `${prefix}_CLIENT_SECRET` };
}

/** `null` — провайдер не настроен: пары «идентификатор + секрет» в окружении нет. */
export function credentialsFromEnv(
  provider: ProviderName,
  env: NodeJS.ProcessEnv = process.env,
): ProviderCredentials | null {
  const names = envNames(provider);
  const clientId = env[names.id]?.trim();
  const clientSecret = env[names.secret]?.trim();
  // Половина настройки — это ошибка настройки, а не полу-настроенный провайдер: обмен
  // кода без секрета всё равно не состоится, поэтому такой провайдер считается отсутствующим.
  if (!clientId || !clientSecret) return null;
  return { clientId, clientSecret };
}

/**
 * Каких именно переменных не хватает. Нужно журналу: администратор, увидевший отказ
 * входа, должен прочитать имя недостающей переменной, а не догадываться о нём. Наружу эти
 * имена не уходят — в ответе только то, что этот способ входа не настроен.
 */
export function missingEnvNames(
  provider: ProviderName,
  env: NodeJS.ProcessEnv = process.env,
): string[] {
  const names = envNames(provider);
  return [names.id, names.secret].filter((name) => !env[name]?.trim());
}
