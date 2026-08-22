/**
 * Внешние провайдеры входа: Google и Яндекс ID.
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
 * Вторая: у провайдеров совпадает только каркас (authorization code + PKCE), а детали
 * расходятся — вплоть до того, где в ответе лежит адрес почты. Когда флоу придётся
 * сверять с живой документацией, править нужно одну функцию, а не логику входа.
 */

import type { ProviderCredentials } from './providerEnv';
import { credentialsFromEnv } from './providerEnv';

export const OAUTH_PROVIDERS = ['google', 'yandex'] as const;

export type ProviderName = (typeof OAUTH_PROVIDERS)[number];

export function isProviderName(value: string): value is ProviderName {
  return (OAUTH_PROVIDERS as readonly string[]).includes(value);
}

/** Названия для текста, который читает учитель: «Вход через Яндекс ID», а не «через yandex». */
export const PROVIDER_TITLES: Readonly<Record<ProviderName, string>> = {
  google: 'Google',
  yandex: 'Яндекс ID',
};

/**
 * Что площадка берёт у провайдера: его идентификатор аккаунта и адрес почты.
 *
 * Почта нужна не для показа, а чтобы вход через провайдера приводил в тот же аккаунт, что
 * и вход паролем: адрес — общая точка всех трёх способов. Поэтому важен и `emailVerified`.
 * Слияние по неподтверждённому адресу означало бы, что провайдер, не проверяющий почту,
 * открывает чужую библиотеку — известный способ захвата аккаунта. Провайдер, который не
 * может назвать адрес подтверждённым, годится только на заведение нового аккаунта.
 *
 * `scope` у обоих — наименьший, при котором выдаются эти два поля: ни имени, ни аватара
 * площадка не запрашивает и хранить не умеет.
 */
export interface ProviderProfile {
  readonly providerUserId: string;
  readonly email: string;
  readonly emailVerified: boolean;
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
  // `profile` не запрашиваем: имя и аватар площадке негде хранить и незачем показывать.
  scope: 'openid email',
  readProfile: async (tokens) => {
    const info = await getJson('https://openidconnect.googleapis.com/v1/userinfo', {
      authorization: `Bearer ${requireAccessToken(tokens)}`,
    });
    return {
      providerUserId: requireString(info.sub, 'google.sub'),
      email: requireString(info.email, 'google.email'),
      // Google отдаёт признак честно, в том числе `false` для аккаунтов Workspace с
      // неподтверждённым адресом. Значение приводим строго: любое не-`true` — это «нет».
      emailVerified: info.email_verified === true,
    };
  },
};

const YANDEX: ProviderSpec = {
  name: 'yandex',
  authorizationEndpoint: 'https://oauth.yandex.ru/authorize',
  tokenEndpoint: 'https://oauth.yandex.ru/token',
  // `login:avatar` не нужен: аватар негде показывать.
  scope: 'login:email login:info',
  readProfile: async (tokens) => {
    const info = await getJson('https://login.yandex.ru/info?format=json', {
      authorization: `OAuth ${requireAccessToken(tokens)}`,
    });
    return {
      providerUserId: requireString(info.id, 'yandex.id'),
      email: requireString(info.default_email, 'yandex.default_email'),
      // Отдельного признака Яндекс не отдаёт: адрес привязан к его же аккаунту и проходит
      // подтверждение на его стороне при добавлении. Отказ от слияния из-за отсутствия
      // формального флага означал бы второй аккаунт у каждого, кто вошёл Яндексом.
      emailVerified: true,
    };
  },
};

const SPECS: Readonly<Record<ProviderName, ProviderSpec>> = { google: GOOGLE, yandex: YANDEX };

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

/** Идентификатор бывает и числом (Яндекс), и строкой (Google): приводим к строке. */
function requireString(value: unknown, what: string): string {
  if (typeof value === 'string' && value.length > 0) return value;
  if (typeof value === 'number' && Number.isFinite(value)) return String(value);
  throw new Error(`в ответе провайдера нет обязательного поля ${what}`);
}

