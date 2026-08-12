/**
 * Конфигурация сервера из переменных окружения.
 *
 * Проверка выполняется один раз при старте и падает на первой же неполной настройке, а не
 * на первом запросе: сервер, поднявшийся без `DATABASE_URL`, выглядит живым для
 * uptime-пинга и отвечает `500` учителю — это худший из возможных отказов. Все проблемы
 * собираются и сообщаются разом, чтобы правка окружения не превращалась в цикл
 * «запустил — узнал про следующую».
 */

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

  const port = parsePort(env.PORT ?? '3000', problems);
  const logLevel = env.LOG_LEVEL ?? 'info';
  if (!LOG_LEVELS.has(logLevel)) {
    problems.push(`LOG_LEVEL должен быть одним из: ${[...LOG_LEVELS].join(', ')}`);
  }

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
  };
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
