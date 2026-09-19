import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';

/**
 * Единая форма ошибки из `docs/backend-api.md` и её единственный вход наружу.
 *
 * Клиент принимает решения только по паре «HTTP-статус + `code`», а `message` показывает
 * учителю дословно: `CloudSync` кладёт текст исключения в `CloudStatus.error` и в
 * `OutboxOperation.lastError`. Поэтому сообщение — законченный русский текст про работу
 * учителя, без кодов, идентификаторов и слова «ошибка сервера».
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
  | 'oauth-state'
  // Вход паролем. `bad-credentials` намеренно один на все причины отказа: неверный пароль,
  // несуществующий адрес и аккаунт без пароля снаружи неразличимы.
  | 'bad-credentials'
  | 'bad-email'
  | 'last-way-in'
  | 'weak-password'
  | 'reset-token'
  | 'unauthenticated'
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
  // Только на время каркаса: маршрут объявлен, но ещё не написан. В контракте этого кода
  // нет и быть не должно — он исчезает вместе с последней заготовкой.
  | 'not-implemented';

/** Форма `DocumentIssue` (`src/app/persist.ts`): для журнала и тестов, не для показа. */
export interface ApiErrorDetail {
  readonly path: string;
  readonly message: string;
}

export interface ApiErrorOptions {
  readonly details?: readonly ApiErrorDetail[];
  /** Тело `current` ответа `409`; форма зависит от эндпоинта и описана в контракте. */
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
 * Текст ответа `500`. Нейтральный и одинаковый для любого внутреннего сбоя: наружу не
 * уходит ни причина, ни имя таблицы, ни стек — только в журнал.
 */
export const INTERNAL_ERROR_MESSAGE =
  'Не удалось связаться с облаком. Работа сохранена локально, попробуйте повторить позже.';

export function unauthenticated(): ApiError {
  return new ApiError(401, 'unauthenticated', 'Чтобы работать с облаком, войдите в аккаунт.');
}

/**
 * Неизвестный адрес под `/api`. Текст намеренно нейтрален: этот же ответ отдаётся на любой
 * незнакомый путь, и говорить про ссылку на снимок здесь не о чем — для неё есть
 * `shareNotFound`.
 */
export function notFound(): ApiError {
  return new ApiError(404, 'not-found', 'Такого адреса на этой площадке нет.');
}

/** Снимка по этому адресу нет — и это единственная причина его отсутствия (D-026). */
export function shareNotFound(): ApiError {
  return new ApiError(404, 'not-found', 'Такой ссылки не существует.');
}

/** Заготовка маршрута: объявлен в фабрике, но ещё не написан. */
export function notImplemented(): ApiError {
  return new ApiError(501, 'not-implemented', 'Эта часть облака ещё не включена.');
}

interface ErrorBody {
  error: { code: ApiErrorCode; message: string; details?: readonly ApiErrorDetail[] };
  current?: unknown;
}

export function errorBody(error: ApiError): ErrorBody {
  const body: ErrorBody = { error: { code: error.code, message: error.message } };
  if (error.details) body.error.details = error.details;
  if (error.current !== undefined) body.current = error.current;
  return body;
}

/**
 * Ошибки самого Fastify (разбор тела, тип содержимого, предел размера) обязаны выходить в
 * той же форме, иначе клиент, разбирающий ответ, наткнётся на чужую структуру ровно там,
 * где ему хуже всего — при отправке работы.
 */
function fromFrameworkError(error: FastifyError): ApiError | null {
  switch (error.code) {
    case 'FST_ERR_CTP_INVALID_MEDIA_TYPE':
      // Контракт требует именно 400, а не родной для Fastify 415: клиент различает
      // ответы по паре «статус + code», и лишний статус в таблице ему не нужен.
      return new ApiError(400, 'unsupported-content-type', 'Запрос отправлен в неподдерживаемом формате.');
    case 'FST_ERR_CTP_INVALID_JSON_BODY':
    case 'FST_ERR_CTP_EMPTY_JSON_BODY':
      return new ApiError(400, 'invalid-json', 'Запрос повреждён и не может быть прочитан.');
    case 'FST_ERR_CTP_BODY_TOO_LARGE':
      return new ApiError(413, 'body-too-large', 'Работа слишком большая для облака. Она сохранена локально.');
    default:
      // `@fastify/rate-limit` бросает обычную ошибку со статусом 429 и своим кодом.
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
    // Под `/api` не отдаётся ни HTML, ни SPA-заглушка: клиентский разбор ответа не должен
    // натыкаться на разметку вместо JSON.
    //
    // Путь, существующий под другим методом, — это не «нет такого адреса», а «сюда так не
    // ходят». Клиент такого ответа не получает (он шлёт то, что описано в контракте), но
    // тот, кто пишет клиента, получает — и разница между «опечатался в адресе» и
    // «перепутал метод» экономит ему полчаса.
    const allowed = ['GET', 'POST', 'PUT', 'DELETE'].filter(
      (method) => method !== request.method && app.findRoute({ method, url: request.url }) !== null,
    );
    if (allowed.length > 0) {
      const error = new ApiError(405, 'method-not-allowed', 'К этому адресу так не обращаются.');
      return reply.status(error.status).header('allow', allowed.join(', ')).send(errorBody(error));
    }
    const error = notFound();
    return reply.status(error.status).send(errorBody(error));
  });

  app.setErrorHandler((raw: FastifyError, request: FastifyRequest, reply: FastifyReply) => {
    const known = raw instanceof ApiError ? raw : fromFrameworkError(raw);
    if (known) {
      if (known.status >= 500) request.log.error({ err: raw }, 'внутренний сбой');
      return reply.status(known.status).send(errorBody(known));
    }
    // Всё неопознанное — внутренний сбой: наружу нейтральный текст, в журнал причина
    // целиком. Это единственное место, где решается, что именно не утекает.
    request.log.error({ err: raw }, 'необработанный сбой обработчика');
    const internal = new ApiError(500, 'internal', INTERNAL_ERROR_MESSAGE);
    return reply.status(internal.status).send(errorBody(internal));
  });
}
