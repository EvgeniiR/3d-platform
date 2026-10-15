/**
 * Server configuration from environment variables.
 *
 * Validation runs once at startup and fails on the first incomplete setting rather than on
 * the first request: a server that came up without `DATABASE_URL` looks alive to an uptime
 * ping and answers the teacher with `500` — the worst possible failure. All problems are
 * collected and reported together, so that fixing the environment does not turn into a loop of
 * "started it — learned about the next one".
 */

import { isEmail, normalizeEmail } from './auth/email';

/** The hard limit of a request body (2 MiB) — the same in Fastify and in Caddy. The value is
 * deliberately not equal to the `payload` limit: it covers a document together with its
 * envelope with room to spare and does not change when the document limit is raised. */
export const REQUEST_BODY_MAX_BYTES = 2 * 1024 * 1024;

export interface ServerConfig {
  readonly nodeEnv: 'development' | 'test' | 'production';
  readonly host: string;
  readonly port: number;
  readonly logLevel: string;
  /** PostgreSQL connection string. */
  readonly databaseUrl: string;
  /**
   * The platform's own origin, for example `https://example.org`. Needed by the check of
   * mutating requests (`403 forbidden-origin`) and for building the OAuth redirect URI.
   */
  readonly publicOrigin: string;
  /** The one account allowed to read the private aggregate dashboard, or null to disable it. */
  readonly adminEmail: string | null;
  /** City database in MMDB format for the visitors' country and region, or null to skip location. */
  readonly geoDatabase: string | null;
  /**
   * Sending of letters. `null` means mail is not configured: letters go to the log, not to the
   * network. That is a working state for development but not for a production machine, where
   * without letters one can neither confirm an address nor recover a password; the server says
   * so at startup.
   */
  readonly mail: MailConfig | null;
}

export interface MailConfig {
  readonly host: string;
  readonly port: number;
  readonly user: string;
  readonly password: string;
  /** Address in the "From" field. Its domain must match the one signed in DKIM. */
  readonly from: string;
}

const LOG_LEVELS = new Set(['fatal', 'error', 'warn', 'info', 'debug', 'trace', 'silent']);

export function loadConfig(env: NodeJS.ProcessEnv = process.env): ServerConfig {
  const problems: string[] = [];

  const nodeEnv = env.NODE_ENV ?? 'development';
  if (nodeEnv !== 'development' && nodeEnv !== 'test' && nodeEnv !== 'production') {
    problems.push('NODE_ENV must be development, test or production');
  }

  const databaseUrl = required(env.DATABASE_URL, 'DATABASE_URL', problems);
  const publicOrigin = required(env.PUBLIC_ORIGIN, 'PUBLIC_ORIGIN', problems);
  if (publicOrigin !== null && !isOrigin(publicOrigin)) {
    problems.push('PUBLIC_ORIGIN must be an origin like https://example.org, without a path or a trailing slash');
  }

  const adminEmail = optionalEmail(env.ADMIN_EMAIL, problems);
  const geoDatabase = env.GEOIP_DATABASE?.trim() || null;

  const port = parsePort(env.PORT ?? '3000', problems);
  const logLevel = env.LOG_LEVEL ?? 'info';
  if (!LOG_LEVELS.has(logLevel)) {
    problems.push(`LOG_LEVEL must be one of: ${[...LOG_LEVELS].join(', ')}`);
  }

  const mail = loadMail(env, problems);

  if (problems.length > 0) {
    throw new Error(`The server cannot start because its environment is incomplete:\n- ${problems.join('\n- ')}`);
  }

  return {
    nodeEnv: nodeEnv as ServerConfig['nodeEnv'],
    // By default only localhost is listened on: the server faces the outside through Caddy, not by itself.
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
 * Mail is configured entirely or not at all. Half the settings is not "partly works" but a
 * silent failure at the moment a teacher is waiting for a letter: a sender address without an
 * SMTP password fails on the very first send, that is at registration, not at startup.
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
    const missing = Object.entries(fields)
      .filter(([, value]) => !value)
      .map(([name]) => name.toUpperCase());
    problems.push(`email is partially configured; missing: ${missing.join(', ')} (configure all email settings or none)`);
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
    problems.push(`${name} is not set`);
    return null;
  }
  return trimmed;
}

function parsePort(value: string, problems: string[]): number {
  const port = Number(value);
  if (!Number.isInteger(port) || port < 1 || port > 65_535) {
    problems.push('PORT must be an integer from 1 to 65535');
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
  return (
    (url.protocol === 'http:' || url.protocol === 'https:') &&
    url.pathname === '/' &&
    !value.endsWith('/') &&
    url.search === '' &&
    url.hash === ''
  );
}
