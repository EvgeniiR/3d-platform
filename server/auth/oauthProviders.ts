/**
 * Внешние провайдеры входа: Google, VK ID, Yandex ID.
 *
 * Маршруты входа знают о провайдере ровно две вещи: как построить адрес страницы
 * согласия и как превратить полученный `code` в профиль. Всё остальное — конкретные
 * адреса, форма ответа токенового эндпоинта, имена полей профиля — заперто здесь, за
 * узким интерфейсом `OAuthProvider`. Причин две.
 *
 * Первая: тест входа не должен ходить в сеть. Подставив в реестр поддельного провайдера,
 * интеграционный тест проверяет весь путь — `state`, PKCE, ротацию сессии, создание
 * аккаунта — не завися ни от доступности Google, ни от секретов в окружении.
 *
 * Вторая: у трёх провайдеров совпадает только каркас (authorization code + PKCE), а
 * детали расходятся, и у VK ID они менялись. Когда флоу придётся сверять с живой
 * документацией, править нужно одну функцию, а не логику входа.
 */

import type { ProviderCredentials } from './providerEnv';
import { credentialsFromEnv } from './providerEnv';

export const OAUTH_PROVIDERS = ['google', 'vk', 'yandex'] as const;

export type ProviderName = (typeof OAUTH_PROVIDERS)[number];

export function isProviderName(value: string): value is ProviderName {
  return (OAUTH_PROVIDERS as readonly string[]).includes(value);
}

/** Названия для текста, который читает учитель: «Вход через VK ID», а не «через vk». */
export const PROVIDER_TITLES: Readonly<Record<ProviderName, string>> = {
  google: 'Google',
  vk: 'VK ID',
  yandex: 'Yandex ID',
};

/**
 * Профиль в том виде, в каком его хранят `users`. `providerUserId` — единственное
 * обязательное поле: именно он вместе с именем провайдера образует идентичность. Почта
 * может отсутствовать (VK отдаёт её не всегда) и на выбор аккаунта не влияет никогда.
 */
export interface ProviderProfile {
  readonly providerUserId: string;
  readonly displayName: string | null;
  readonly email: string | null;
  readonly photoUrl: string | null;
}

export interface AuthorizationRequest {
  readonly state: string;
  /** base64url(sha256(code_verifier)); сам verifier наружу не уходит никогда. */
  readonly codeChallenge: string;
  readonly redirectUri: string;
}

export interface ExchangeRequest {
  readonly code: string;
  readonly codeVerifier: string;
  readonly redirectUri: string;
  /**
   * Остальные параметры запроса от провайдера. Нужны VK ID: его токеновый эндпоинт
   * требует `device_id`, который приезжает в адресе возврата, а не в `code`.
   */
  readonly callbackParams: Readonly<Record<string, string>>;
}

export interface OAuthProvider {
  readonly name: ProviderName;
  authorizationUrl(request: AuthorizationRequest): string;
  /** Обмен кода на токен и профиль. Любой сбой — исключение; частичный профиль недопустим. */
  fetchProfile(request: ExchangeRequest): Promise<ProviderProfile>;
}

export interface ProviderRegistry {
  /** `null` — провайдер не настроен в окружении: это неисправность сервера, не запроса. */
  get(name: ProviderName): OAuthProvider | null;
}

interface ProviderSpec {
  readonly name: ProviderName;
  readonly authorizationEndpoint: string;
  readonly tokenEndpoint: string;
  readonly scope: string;
  /** Параметры сверх общих для authorization code + PKCE. */
  readonly authorizationExtras?: Readonly<Record<string, string>>;
  /** Параметры сверх общих в теле обмена кода. */
  tokenExtras?(request: ExchangeRequest, credentials: ProviderCredentials): Record<string, string>;
  readProfile(tokens: TokenResponse, credentials: ProviderCredentials): Promise<ProviderProfile>;
}

interface TokenResponse {
  readonly access_token?: string;
  readonly [key: string]: unknown;
}

const GOOGLE: ProviderSpec = {
  name: 'google',
  authorizationEndpoint: 'https://accounts.google.com/o/oauth2/v2/auth',
  tokenEndpoint: 'https://oauth2.googleapis.com/token',
  scope: 'openid email profile',
  readProfile: async (tokens) => {
    const info = await getJson('https://openidconnect.googleapis.com/v1/userinfo', {
      authorization: `Bearer ${requireAccessToken(tokens)}`,
    });
    return {
      providerUserId: requireString(info.sub, 'google.sub'),
      displayName: optionalString(info.name),
      email: optionalString(info.email),
      photoUrl: optionalString(info.picture),
    };
  },
};

/**
 * VK ID.
 *
 * ВНИМАНИЕ ПРИ НАСТРОЙКЕ ПРИЛОЖЕНИЯ: флоу VK ID менялся, и эти адреса и имена полей
 * обязательно сверить с живой документацией (id.vk.com, раздел «OAuth 2.1») до первого
 * боевого входа. Проверить нужно ровно три вещи:
 *
 * 1. `device_id` — VK возвращает его в адресе возврата вместе с `code` и требует в теле
 *    обмена. Ни у Google, ни у Yandex такого параметра нет, и именно ради него в
 *    `ExchangeRequest` есть `callbackParams`.
 * 2. Эндпоинт профиля (`/oauth2/user_info`) и форма ответа `{ user: { user_id, … } }`:
 *    идентификатор лежит во вложенном объекте, а не в корне.
 * 3. Почта: VK отдаёт её не всегда и только при выданном согласии. Отсутствие почты —
 *    штатный исход, вход обязан состояться и без неё.
 *
 * Идентификатор аккаунта (`user_id`) стабилен, и связывания по почте у нас нет, поэтому
 * ошибка в двух последних пунктах испортит только показ профиля, а в первом — сломает
 * вход целиком.
 */
const VK: ProviderSpec = {
  name: 'vk',
  authorizationEndpoint: 'https://id.vk.com/authorize',
  tokenEndpoint: 'https://id.vk.com/oauth2/auth',
  scope: 'vkid.personal_info email',
  tokenExtras: (request, credentials) => ({
    // См. пункт 1 в комментарии выше: без `device_id` обмен не проходит.
    device_id: request.callbackParams.device_id ?? '',
    client_id: credentials.clientId,
  }),
  readProfile: async (tokens, credentials) => {
    const response = await postForm('https://id.vk.com/oauth2/user_info', {
      access_token: requireAccessToken(tokens),
      client_id: credentials.clientId,
    });
    const user = asRecord(response.user);
    return {
      providerUserId: requireString(user.user_id, 'vk.user_id'),
      displayName: joinName(optionalString(user.first_name), optionalString(user.last_name)),
      email: optionalString(user.email),
      photoUrl: optionalString(user.avatar),
    };
  },
};

const YANDEX: ProviderSpec = {
  name: 'yandex',
  authorizationEndpoint: 'https://oauth.yandex.ru/authorize',
  tokenEndpoint: 'https://oauth.yandex.ru/token',
  scope: 'login:email login:info login:avatar',
  readProfile: async (tokens) => {
    const info = await getJson('https://login.yandex.ru/info?format=json', {
      authorization: `OAuth ${requireAccessToken(tokens)}`,
    });
    const avatarId = optionalString(info.default_avatar_id);
    return {
      providerUserId: requireString(info.id, 'yandex.id'),
      displayName: optionalString(info.display_name) ?? optionalString(info.real_name),
      email: optionalString(info.default_email),
      // Аватар Yandex отдаёт идентификатором, адрес собирается по документированному шаблону.
      photoUrl: avatarId === null ? null : `https://avatars.yandex.net/get-yapic/${avatarId}/islands-200`,
    };
  },
};

const SPECS: Readonly<Record<ProviderName, ProviderSpec>> = { google: GOOGLE, vk: VK, yandex: YANDEX };

function httpProvider(spec: ProviderSpec, credentials: ProviderCredentials): OAuthProvider {
  return {
    name: spec.name,
    authorizationUrl: (request) => {
      const url = new URL(spec.authorizationEndpoint);
      const params: Record<string, string> = {
        response_type: 'code',
        client_id: credentials.clientId,
        redirect_uri: request.redirectUri,
        scope: spec.scope,
        state: request.state,
        code_challenge: request.codeChallenge,
        code_challenge_method: 'S256',
        ...spec.authorizationExtras,
      };
      for (const [key, value] of Object.entries(params)) url.searchParams.set(key, value);
      return url.toString();
    },
    fetchProfile: async (request) => {
      const tokens = await postForm(spec.tokenEndpoint, {
        grant_type: 'authorization_code',
        code: request.code,
        code_verifier: request.codeVerifier,
        redirect_uri: request.redirectUri,
        client_id: credentials.clientId,
        // Секрет уходит только отсюда, с сервера на сервер: в браузере его нет никогда.
        client_secret: credentials.clientSecret,
        ...spec.tokenExtras?.(request, credentials),
      });
      return spec.readProfile(tokens, credentials);
    },
  };
}

/**
 * Реестр по окружению. Собирается лениво и заново на каждое обращение к незнакомому
 * провайдеру не пересобирается: конфигурация процесса не меняется на ходу.
 */
function envRegistry(): ProviderRegistry {
  const built = new Map<ProviderName, OAuthProvider | null>();
  return {
    get(name) {
      if (!built.has(name)) {
        const credentials = credentialsFromEnv(name);
        built.set(name, credentials === null ? null : httpProvider(SPECS[name], credentials));
      }
      return built.get(name) ?? null;
    },
  };
}

let registry: ProviderRegistry | null = null;

export function oauthProviders(): ProviderRegistry {
  registry ??= envRegistry();
  return registry;
}

/**
 * Подмена реестра. Существует ради тестов: сеть в них недоступна и не нужна, а весь
 * смысл проверки входа — в том, что делает наш сервер вокруг ответа провайдера.
 * `null` возвращает реестр, собранный по окружению.
 */
export function setOAuthProviders(next: ProviderRegistry | null): void {
  registry = next;
}

async function getJson(url: string, headers: Record<string, string>): Promise<Record<string, unknown>> {
  const response = await fetch(url, { headers });
  if (!response.ok) throw new Error(`провайдер ответил ${response.status} на ${url}`);
  return asRecord(await response.json());
}

async function postForm(url: string, form: Record<string, string>): Promise<Record<string, unknown>> {
  const response = await fetch(url, {
    method: 'POST',
    headers: { 'content-type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams(form).toString(),
  });
  if (!response.ok) throw new Error(`провайдер ответил ${response.status} на ${url}`);
  return asRecord(await response.json());
}

function requireAccessToken(tokens: TokenResponse): string {
  return requireString(tokens.access_token, 'access_token');
}

function asRecord(value: unknown): Record<string, unknown> {
  if (typeof value !== 'object' || value === null) throw new Error('провайдер вернул не объект');
  return value as Record<string, unknown>;
}

/** Идентификатор бывает и числом (VK, Yandex), и строкой (Google): приводим к строке. */
function requireString(value: unknown, what: string): string {
  if (typeof value === 'string' && value.length > 0) return value;
  if (typeof value === 'number' && Number.isFinite(value)) return String(value);
  throw new Error(`в ответе провайдера нет обязательного поля ${what}`);
}

function optionalString(value: unknown): string | null {
  if (typeof value === 'string' && value.trim().length > 0) return value;
  if (typeof value === 'number' && Number.isFinite(value)) return String(value);
  return null;
}

function joinName(first: string | null, last: string | null): string | null {
  const name = [first, last].filter((part): part is string => part !== null).join(' ').trim();
  return name.length > 0 ? name : null;
}
