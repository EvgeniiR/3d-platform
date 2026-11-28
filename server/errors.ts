import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';
import { requestLocale } from './requestLocale';
import { tr } from '../src/i18n/messages';
import type { AppLocale } from '../src/i18n/locale';
import { PASSWORD_MAX_LENGTH, PASSWORD_MIN_LENGTH } from '../src/auth/passwordRule';

/**
 * The single error shape from `docs/backend-api.md` and its only way out.
 *
 * The client decides only by the pair "HTTP status + `code`" and shows `message` to the
 * teacher verbatim: `CloudSync` puts the exception text into `CloudStatus.error` and into
 * `OutboxOperation.lastError`. So the message is a complete Russian text about the
 * teacher's work, without codes, identifiers or the words "server error".
 */
export type ApiErrorCode =
  | 'invalid-publication'
  | 'invalid-public-name'
  | 'profile-required'
  | 'publication-exists'
  | 'invalid-discussion'
  | 'favorites-limit'
  | 'comment-exists'
  | 'invalid-telemetry'
  | 'invalid-json'
  | 'unsupported-content-type'
  | 'invalid-document'
  | 'inconsistent-envelope'
  | 'invalid-document-id'
  | 'invalid-share-id'
  | 'invalid-cursor'
  | 'missing-precondition'
  | 'unknown-provider'
  | 'unknown-auth-subject'
  | 'email-unavailable'
  | 'oauth-state'
  // Password sign-in. `bad-credentials` is deliberately one code for every reason for refusal:
  // a wrong password, a nonexistent address and an account without a password are
  // indistinguishable from outside.
  | 'bad-credentials'
  | 'bad-email'
  | 'last-way-in'
  | 'weak-password'
  | 'reset-token'
  // The registration link was opened outside the browser that submitted the form: the pending
  // password is not applied, the person sets one by the same link instead.
  | 'confirm-elsewhere'
  | 'unauthenticated'
  | 'account-mismatch'
  | 'account-scope-required'
  | 'forbidden-origin'
  | 'quota-scenes'
  | 'quota-bytes'
  | 'not-found'
  | 'method-not-allowed'
  | 'conflict'
  | 'share-exists'
  | 'payload-too-large'
  | 'title-too-large'
  | 'body-too-large'
  | 'rate-limited'
  | 'internal'
  // Only for the duration of the scaffolding: the route is declared but not yet written. This
  // code is not in the contract and must not be: it disappears with the last stub.
  | 'not-implemented';

/** Parameterized refusals keep their stable meaning even when their exact wording varies. */
const ENGLISH_ERROR_FALLBACKS: Record<ApiErrorCode, string> = {
  'invalid-publication': 'Check the problem title and description, then try publishing again.',
  'invalid-public-name': 'Choose a public name or nickname within the length limit shown.',
  'profile-required': 'Set a public name in your account before publishing, commenting, or rating a problem.',
  'publication-exists': 'This publication already exists. Open your publications to find it.',
  'invalid-discussion': 'Check the comment or rating and try again.',
  'favorites-limit': 'Your favorites list is full. Remove an item before adding another.',
  'comment-exists': 'This comment has already been posted.',
  'invalid-telemetry': 'The usage event could not be accepted.',
  'invalid-json': 'This request could not be read. Try again.',
  'unsupported-content-type': 'The request uses an unsupported format.',
  'invalid-document': 'This lesson could not be read. Keep the original file and check it in the application.',
  'inconsistent-envelope': 'The saved lesson and its identifying information do not match. Export your work and try again.',
  'invalid-document-id': 'The address for this saved lesson is invalid.',
  'invalid-share-id': 'This sharing link is invalid.',
  'invalid-cursor': 'The library update could not be read. Refresh and try again.',
  'missing-precondition': 'The lesson version could not be checked. Refresh the library before saving again.',
  'unknown-provider': 'This sign-in method is not available. Use another sign-in method.',
  'unknown-auth-subject': 'Sign-in from this page is not supported.',
  'email-unavailable': 'Email registration and recovery are unavailable. Try another sign-in method.',
  'oauth-state': 'Sign-in could not be completed. Try signing in again.',
  'bad-credentials': 'The email address or password is incorrect.',
  'bad-email': 'Enter a valid email address.',
  'last-way-in': 'Add another sign-in method before removing the only one available for your account.',
  'weak-password': `Use a password of ${PASSWORD_MIN_LENGTH} to ${PASSWORD_MAX_LENGTH} characters.`,
  'reset-token': 'This link is invalid or has expired. Request a new one.',
  'confirm-elsewhere': 'This link was opened in a different browser than the one used to register. Set a password to finish.',
  unauthenticated: 'Sign in to use cloud storage.',
  'account-mismatch': 'The account in this tab changed. Your work is saved on this device.',
  'account-scope-required': 'Reload the page to continue syncing with cloud storage.',
  'forbidden-origin': 'Open the application on its own website and try again.',
  'quota-scenes': 'Your cloud library is full. Your work is saved locally; remove an old lesson and try again.',
  'quota-bytes': 'Your cloud storage is full. Your work is saved locally; free some space and try again.',
  'not-found': 'This item could not be found.',
  'method-not-allowed': 'This action is not available at this address.',
  conflict: 'This lesson changed on another device. Both versions will be kept.',
  'share-exists': 'This sharing link has already been created.',
  'payload-too-large': 'This lesson is too large for cloud storage. Your work is saved locally.',
  'title-too-large': 'The title is too long. Shorten it and try again.',
  'body-too-large': 'This lesson is too large for cloud storage. Your work is saved locally.',
  'rate-limited': 'Too many requests. Wait a little and try again.',
  internal: 'Cloud storage could not be reached. Your work is saved locally; try again later.',
  'not-implemented': 'This part of cloud storage is not available yet.',
};

/** Shape of `DocumentIssue` (`src/app/persist.ts`): for the log and tests, not for display. */
export interface ApiErrorDetail {
  readonly path: string;
  readonly message: string;
}

export interface ApiErrorOptions {
  readonly details?: readonly ApiErrorDetail[];
  /** Body `current` of a `409` response; its shape depends on the endpoint and is described in the
   * contract. */
  readonly current?: unknown;
  readonly cause?: unknown;
}

export class ApiError extends Error {
  readonly status: number;
  readonly code: ApiErrorCode;
  readonly details?: readonly ApiErrorDetail[];
  readonly current?: unknown;

  constructor(status: number, code: ApiErrorCode, message: string, options: ApiErrorOptions = {}) {
    super(message, options.cause === undefined ? undefined : { cause: options.cause });
    this.name = 'ApiError';
    this.status = status;
    this.code = code;
    if (options.details) this.details = options.details;
    if (options.current !== undefined) this.current = options.current;
  }
}

/**
 * Text of the `500` response. Neutral and identical for any internal failure: neither the
 * cause, nor a table name, nor a stack goes out — only into the log.
 */
export const INTERNAL_ERROR_MESSAGE = 'Не удалось связаться с облаком. Работа сохранена локально, попробуйте повторить позже.';

export function unauthenticated(): ApiError {
  return new ApiError(401, 'unauthenticated', 'Чтобы работать с облаком, войдите в аккаунт.');
}

/**
 * An unknown address under `/api`. The text is deliberately neutral: this same response is
 * given for any unfamiliar path, and there is nothing to say here about a snapshot link — it
 * has its own
 * `shareNotFound`.
 */
export function notFound(): ApiError {
  return new ApiError(404, 'not-found', 'Такого адреса на этой площадке нет.');
}

/** There is no snapshot at this address, and that is the only reason it is absent (D-026). */
export function shareNotFound(): ApiError {
  return new ApiError(404, 'not-found', 'Такой ссылки не существует.');
}

interface ErrorBody {
  error: { code: ApiErrorCode; message: string; details?: readonly ApiErrorDetail[] };
  current?: unknown;
}

function errorBody(error: ApiError, locale: AppLocale = 'ru'): ErrorBody {
  const translated = tr(error.message, [], locale);
  const message = locale === 'en' && translated === error.message ? ENGLISH_ERROR_FALLBACKS[error.code] : translated;
  const body: ErrorBody = { error: { code: error.code, message } };
  if (error.details) body.error.details = error.details;
  if (error.current !== undefined) body.current = error.current;
  return body;
}

/**
 * Errors of Fastify itself (body parsing, content type, size limit) must come out in the same
 * shape, otherwise a client parsing the response runs into a foreign structure exactly where
 * it is worst for it — when submitting work.
 */
function fromFrameworkError(error: FastifyError): ApiError | null {
  switch (error.code) {
    case 'FST_ERR_CTP_INVALID_MEDIA_TYPE':
      // The contract requires exactly 400, not Fastify's native 415: the client tells responses
      // apart by the pair "status + code", and an extra status in the table is not needed.
      return new ApiError(400, 'unsupported-content-type', 'Запрос отправлен в неподдерживаемом формате.');
    case 'FST_ERR_CTP_INVALID_JSON_BODY':
    case 'FST_ERR_CTP_EMPTY_JSON_BODY':
      return new ApiError(400, 'invalid-json', 'Запрос повреждён и не может быть прочитан.');
    case 'FST_ERR_CTP_BODY_TOO_LARGE':
      return new ApiError(413, 'body-too-large', 'Работа слишком большая для облака. Она сохранена локально.');
    default:
      // `@fastify/rate-limit` throws an ordinary error with status 429 and its own code.
      if (error.statusCode === 429) {
        return new ApiError(429, 'rate-limited', 'Слишком много обращений к облаку подряд. Попробуйте чуть позже.');
      }
      return null;
  }
}

interface FastifyError extends Error {
  code?: string;
  statusCode?: number;
}

export function registerErrorHandling(app: FastifyInstance): void {
  app.setNotFoundHandler((request: FastifyRequest, reply: FastifyReply) => {
    reply.header('Vary', 'Accept-Language').header('Cache-Control', 'no-store');
    // Under `/api` neither HTML nor an SPA fallback is served: the client's response parsing
    // must not run into markup instead of JSON.
    //
    // A path that exists under another method is not "no such address" but "this is not how
    // it is called". The client never gets such a response (it sends what the contract
    // describes), but whoever writes a client does — and the difference between "mistyped the
    // address" and "mixed up the method" saves them half an hour.
    const allowed = ['GET', 'POST', 'PUT', 'DELETE'].filter(
      (method) => method !== request.method && app.findRoute({ method, url: request.url }) !== null,
    );
    if (allowed.length > 0) {
      const error = new ApiError(405, 'method-not-allowed', 'К этому адресу так не обращаются.');
      return reply
        .status(error.status)
        .header('allow', allowed.join(', '))
        .send(errorBody(error, requestLocale(request)));
    }
    const error = notFound();
    return reply.status(error.status).send(errorBody(error, requestLocale(request)));
  });

  app.setErrorHandler((raw: FastifyError, request: FastifyRequest, reply: FastifyReply) => {
    reply.header('Vary', 'Accept-Language').header('Cache-Control', 'no-store');
    const known = raw instanceof ApiError ? raw : fromFrameworkError(raw);
    if (known) {
      if (known.status >= 500) request.log.error({ err: raw }, 'internal failure');
      return reply.status(known.status).send(errorBody(known, requestLocale(request)));
    }
    // Everything unrecognized is an internal failure: a neutral text goes out, the whole cause
    // goes into the log. This is the only place that decides what exactly does not leak out.
    request.log.error({ err: raw }, 'unhandled handler failure');
    const internal = new ApiError(500, 'internal', INTERNAL_ERROR_MESSAGE);
    return reply.status(internal.status).send(errorBody(internal, requestLocale(request)));
  });
}
