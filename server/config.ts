/**
 * Конфигурация сервера из переменных окружения.
 *
 * Проверка выполняется один раз при старте и падает на первой же неполной настройке, а не
 * на первом запросе: сервер, поднявшийся без `DATABASE_URL`, выглядит живым для
 * uptime-пинга и отвечает `500` учителю — это худший из возможных отказов. Все проблемы
 * собираются и сообщаются разом, чтобы правка окружения не превращалась в цикл
 * «запустил — узнал про следующую».
 */

import { isEmail, normalizeEmail } from './auth/email';

/** Жёсткий предел тела запроса (2 МиБ) — тот же и в Fastify, и в Caddy. Значение
 * намеренно не равно пределу `payload`: оно с запасом покрывает документ вместе с
 * оболочкой и не меняется при подъёме предела документа. */
export const REQUEST_BODY_MAX_BYTES = 2 * 1024 * 1024;

export interface ServerConfig {
  readonly nodeEnv: 'development' | 'test' | 'production';
  readonly host: string;
  readonly port: number;
  readonly logLevel: string;
  /** Строка подключения к PostgreSQL. */
  readonly databaseUrl: string;
  /**
   * Собственный origin площадки, например `https://example.org`. Нужен проверке
   * изменяющих запросов (`403 forbidden-origin`) и сборке redirect URI для OAuth.
   */
  readonly publicOrigin: string;
  /** The one account allowed to read the private aggregate dashboard, or null to disable it. */
  readonly adminEmail: string | null;
  /** City database in MMDB format for the visitors' country and region, or null to skip location. */
  readonly geoDatabase: string | null;
  /**
   * Отправка писем. `null` — почта не настроена: письма уходят в журнал, а не в сеть.
   * Это рабочее состояние для разработки, но не для боевой машины, где без писем нельзя
   * ни подтвердить адрес, ни восстановить пароль; сервер говорит об этом при старте.
   */
  readonly mail: MailConfig | null;
}

export interface MailConfig {
  readonly host: string;
  readonly port: number;
  readonly user: string;
  readonly password: string;
  /** Адрес в поле «От кого». Домен обязан совпадать с подписанным в DKIM. */
  readonly from: string;
}

const LOG_LEVELS = new Set(['fatal', 'error', 'warn', 'info', 'debug', 'trace', 'silent']);

export function loadConfig(env: NodeJS.ProcessEnv = process.env): ServerConfig {
  const problems: string[] = [];

  const nodeEnv = env.NODE_ENV ?? 'development';
  if (nodeEnv !== 'development' && nodeEnv !== 'test' && nodeEnv !== 'production') {
    problems.push('NODE_ENV должен быть development, test или production');
  }

  const databaseUrl = required(env.DATABASE_URL, 'DATABASE_URL', problems);
  const publicOrigin = required(env.PUBLIC_ORIGIN, 'PUBLIC_ORIGIN', problems);
  if (publicOrigin !== null && !isOrigin(publicOrigin)) {
    problems.push('PUBLIC_ORIGIN должен быть origin вида https://example.org, без пути и слэша на конце');
  }

  const adminEmail = optionalEmail(env.ADMIN_EMAIL, problems);
  const geoDatabase = env.GEOIP_DATABASE?.trim() || null;

  const port = parsePort(env.PORT ?? '3000', problems);
  const logLevel = env.LOG_LEVEL ?? 'info';
  if (!LOG_LEVELS.has(logLevel)) {
    problems.push(`LOG_LEVEL должен быть одним из: ${[...LOG_LEVELS].join(', ')}`);
  }

  const mail = loadMail(env, problems);

  if (problems.length > 0) {
    throw new Error(`Сервер не может стартовать, окружение настроено неполно:\n- ${problems.join('\n- ')}`);
  }

  return {
    nodeEnv: nodeEnv as ServerConfig['nodeEnv'],
    // По умолчанию слушаем только localhost: наружу сервер смотрит через Caddy, а не сам.
    host: env.HOST ?? '127.0.0.1',
    port,
    logLevel,
    databaseUrl: databaseUrl as string,
    publicOrigin: publicOrigin as string,
    adminEmail,
    geoDatabase,
    mail,
  };
}

/**
 * Почта настраивается целиком или никак. Половина настроек — не «частично работает», а
 * тихий отказ в момент, когда учитель ждёт письма: адрес отправителя без пароля SMTP даёт
 * ошибку на первой же отправке, то есть при регистрации, а не при старте.
 */
function loadMail(env: NodeJS.ProcessEnv, problems: string[]): MailConfig | null {
  const fields = {
    host: env.SMTP_HOST?.trim(),
    user: env.SMTP_USER?.trim(),
    password: env.SMTP_PASSWORD?.trim(),
    from: env.MAIL_FROM?.trim(),
  };
  const given = Object.entries(fields).filter(([, value]) => Boolean(value));
  if (given.length === 0) return null;
  if (given.length < 4) {
    const missing = Object.entries(fields).filter(([, value]) => !value).map(([name]) => name.toUpperCase());
    problems.push(`почта настроена наполовину, не заданы: ${missing.join(', ')} (либо задайте всё, либо ничего)`);
    return null;
  }

  const port = parsePort(env.SMTP_PORT ?? '587', problems);
  return {
    host: fields.host as string,
    port,
    user: fields.user as string,
    password: fields.password as string,
    from: fields.from as string,
  };
}

function optionalEmail(value: string | undefined, problems: string[]): string | null {
  const normalized = value === undefined || value.trim() === '' ? null : normalizeEmail(value);
  if (normalized !== null && !isEmail(normalized)) problems.push('ADMIN_EMAIL must be a valid email address');
  return normalized;
}

function required(value: string | undefined, name: string, problems: string[]): string | null {
  const trimmed = value?.trim();
  if (!trimmed) {
    problems.push(`${name} не задана`);
    return null;
  }
  return trimmed;
}

function parsePort(value: string, problems: string[]): number {
  const port = Number(value);
  if (!Number.isInteger(port) || port < 1 || port > 65_535) {
    problems.push('PORT должен быть целым числом от 1 до 65535');
    return 0;
  }
  return port;
}

function isOrigin(value: string): boolean {
  let url: URL;
  try {
    url = new URL(value);
  } catch {
    return false;
  }
  return (url.protocol === 'http:' || url.protocol === 'https:')
    && url.pathname === '/'
    && !value.endsWith('/')
    && url.search === ''
    && url.hash === '';
}
