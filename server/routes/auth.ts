import type { FastifyInstance, FastifyPluginAsync, FastifyReply, FastifyRequest } from 'fastify';

import { appPath } from '../appPath';

import {
  claimUnverifiedAccount,
  createPasswordAccount,
  findByEmail,
  findById,
  findOrCreateOAuthUser,
  readAccountUser,
  setPassword,
  unlinkProvider,
} from '../auth/accounts';
import { isEmail, normalizeEmail } from '../auth/email';
import { consumeEmailToken, issueEmailToken } from '../auth/emailTokens';
import { dummyPasswordHash, hashPassword, passwordProblem, verifyPassword } from '../auth/password';
import { setPasswordLetter } from '../mail/letters';
import type { Letter } from '../mail/mailer';
import {
  beginLogin,
  clearLoginCookies,
  readLoginCookies,
  safeNextPath,
} from '../auth/loginState';
import {
  PROVIDER_TITLES,
  isProviderName,
  oauthProviders,
  type OAuthProvider,
  type ProviderName,
} from '../auth/oauthProviders';
import { missingEnvNames } from '../auth/providerEnv';
import {
  destroyAllSessions,
  destroySession,
  readSession,
  requireSession,
  rotateSession,
  safeEqual,
} from '../auth/session';
import { ApiError, unauthenticated } from '../errors';
import { passwordFormRateKey, sessionRateKey } from '../rateLimit';

/**
 * Вход: пароль либо внешний провайдер (Google, Яндекс ID).
 *
 * Контракт: раздел «Аутентификация» в `docs/backend-api.md`. Здесь живёт только порядок
 * шагов; знание о конкретных провайдерах заперто в `auth/oauthProviders.ts`, работа с
 * cookie начатого входа — в `auth/loginState.ts`, аккаунт — в `auth/accounts.ts`.
 *
 * Сквозное правило всего файла: **никакой промежуточный исход не создаёт сессию**.
 * Подделанный `state`, отказ в согласии, сбой обмена кода — всё это заканчивается
 * редиректом на страницу с пометкой исхода и снятием cookie начатого входа, и ни одна из
 * этих веток не оставляет за собой ни строки в базе.
 */
/** Маршруты под общим потолком: только те, где перебирают и где считается `scrypt`. */
const CEILING_PATHS = new Set(['/api/auth/send-link', '/api/auth/login', '/api/auth/reset']);

export const authRoutes: FastifyPluginAsync = async (app) => {
  // Cookie помечаются `Secure`, если площадка работает по https. Локальная разработка идёт
  // по http, и жёсткое `true` там просто выбросило бы cookie молча.
  const secureCookies = new URL(app.config.publicOrigin).protocol === 'https:';

  // Пределы из таблицы «Лимиты и квоты» (ключи — в `server/rateLimit.ts`). Начало входа и
  // возврат считаются по IP: сессии в этот момент ещё нет, а перебор `state` — это как раз
  // попытка без сессии.
  const loginLimit = { config: { rateLimit: { max: 20, timeWindow: '10 minutes' } } };
  const sessionLimit = {
    config: { rateLimit: { max: 120, timeWindow: '1 minute', keyGenerator: sessionRateKey } },
  };

  // Пределы для форм с паролем строже общих: здесь перебирают, а не работают. Считается по
  // паре «адрес почты + сеть» (`passwordFormRateKey`), поэтому промахи одного учителя не
  // закрывают вход всему кабинету, сидящему за общим NAT.
  const passwordLimit = {
    config: {
      rateLimit: { max: 10, timeWindow: '10 minutes', keyGenerator: passwordFormRateKey, hook: 'preHandler' as const },
    },
  };

  /**
   * Грубый потолок на всю область входа, поверх пределов отдельных маршрутов.
   *
   * Считается по одному адресу запроса и нужен ровно там, где пер-аккаунтный предел по
   * построению бессилен: подбор одного пароля по списку из тысячи чужих адресов даёт новый
   * счётчик на каждый адрес. Он же прикрывает процессор — каждая попытка входа считает
   * `scrypt` (десятки миллисекунд и 32 МиБ), в том числе для несуществующих адресов, так
   * что без потолка один клиент без cookie занимает ядро и заставляет ждать всех.
   *
   * Значение выбрано так, чтобы кабинет за общим NAT его не встретил: шестьдесят обращений
   * за десять минут — это десяток учителей, каждый с несколькими промахами.
   *
   * Считает только те три маршрута, где есть что перебирать и где тратится `scrypt`.
   * Проверка входа и выход под него не попадают намеренно: `/me` клиент дёргает при каждом
   * открытии страницы, и класс за общим NAT исчерпал бы такой счётчик за перемену — а
   * `429` там означал бы для учителя «не удалось проверить вход» при живой сессии. У обоих
   * есть свой предел по сессии, у возврата от провайдера — свой по адресу.
   *
   * Стоит на `onRequest`, то есть до разбора тела: отказ не тратит ни байта на чтение.
   */
  const ipCeiling = app.createRateLimit({
    max: 60,
    timeWindow: '10 minutes',
    keyGenerator: (request) => `auth-ip:${request.ip}`,
  });
  app.addHook('onRequest', async (request) => {
    // Сверяется подобранный маршрут, а не адрес из запроса. Роутер декодирует путь при
    // подборе, а `request.url` остаётся сырым: `/api/auth/%6Cogin` доходит до обработчика
    // `/login`, считает `scrypt` — и мимо набора строк проходит незамеченным. Замен на
    // процентное кодирование бесконечно много, сравнивать текст адреса бессмысленно.
    if (!CEILING_PATHS.has(request.routeOptions.url ?? '')) return;
    const verdict = await ipCeiling(request);
    // Проверяется именно `isExceeded`: `isAllowed` у этой библиотеки отрицателен и когда
    // предел далеко не выбран (в её собственных примерах условие тоже составное).
    if (!verdict.isAllowed && verdict.isExceeded) {
      request.log.warn({ ip: request.ip }, 'превышен общий предел обращений к входу');
      throw new ApiError(429, 'rate-limited', 'Слишком много попыток входа. Попробуйте через несколько минут.');
    }
  });

  /**
   * «Пришлите ссылку для входа» — одно действие и на заведение аккаунта, и на забытый
   * пароль.
   *
   * Раздельных кнопок нет намеренно. На сервере эти случаи почти неразличимы: и там и там
   * человек называет адрес и получает ссылку, по которой задаёт пароль. Заставлять его
   * сначала решить, кто он здесь — новый или уже бывавший, — значит требовать ответа на
   * вопрос, который площадке безразличен, и ошибаться в котором легко: учитель, забывший,
   * что регистрировался год назад, нажал бы «завести аккаунт» и получил бы отказ.
   *
   * Ответ **одинаков** при любом состоянии адреса: `204` и молчание. Иначе форма
   * превращается в способ узнать, есть ли у человека здесь аккаунт. Разница уходит в
   * письмо, которое видит только владелец ящика: заведён аккаунт или восстанавливается.
   *
   * Пароль здесь не принимается, и это главное решение всей подсистемы. Задай его тот, кто
   * заполнил форму, — и переход настоящего владельца по ссылке **узаконивал** бы чужой
   * пароль: сервер не отличает владельца адреса от указавшего чужой (D-065).
   */
  app.post<{ Body: { email?: unknown } }>('/send-link', passwordLimit, async (request, reply) => {
    const email = readEmail(request.body?.email);
    const account = await findByEmail(app.db, email);

    // Неизвестный адрес — это заведение аккаунта; занятый, но неподтверждённый — не
    // препятствие: прав на адрес у такой записи нет, и письмо просто уходит владельцу ящика.
    const userId = account?.id ?? await createPasswordAccount(app.db, email);
    if (userId !== null) {
      const token = await issueEmailToken(app.db, userId);
      const isNew = !account?.emailVerified;
      await sendQuietly(app, setPasswordLetter(email, app.config.publicOrigin, token, isNew), request);
    }
    return reply.status(204).send();
  });

  /**
   * Вход паролем.
   *
   * Все причины отказа сведены в один ответ: нет такого адреса, неверный пароль, пароль ещё
   * не задан, адрес не подтверждён — снаружи это `401` с одним и тем же текстом. Различать
   * их значит рассказывать подбирающему, по какому адресу продолжать. По той же причине
   * сверка идёт даже тогда, когда сверять не с чем: иначе разницу выдало бы время ответа.
   */
  app.post<{ Body: { email?: unknown; password?: unknown } }>(
    '/login',
    passwordLimit,
    async (request, reply) => {
      const email = readEmail(request.body?.email);
      const password = readPassword(request.body?.password, { checkStrength: false });

      const account = await findByEmail(app.db, email);
      const stored = account?.passwordHash ?? await dummyPasswordHash();
      const matches = await verifyPassword(password, stored);
      if (!account || account.passwordHash === null || !matches || !account.emailVerified) {
        request.log.info({ ip: request.ip }, 'вход паролем не удался');
        throw new ApiError(401, 'bad-credentials', 'Неверный адрес или пароль.');
      }

      await rotateSession(app.db, request, reply, account.id, secureCookies);
      return reply.status(204).send();
    },
  );

  /**
   * Пароль по ссылке из письма — он же вход и подтверждение адреса.
   *
   * Забирает адрес у того, кто владения не доказал: его пароль и привязанные записи
   * провайдеров исчезают. Гасит **все** сессии аккаунта, а не только чужие: пароль
   * восстанавливают как раз тогда, когда в аккаунт кто-то вошёл, и оставить его сессию
   * живой значит не сделать ничего.
   */
  app.post<{ Body: { token?: unknown; password?: unknown } }>(
    '/reset',
    passwordLimit,
    async (request, reply) => {
      const token = typeof request.body?.token === 'string' ? request.body.token : '';
      // Стойкость проверяется до гашения токена: неудачная попытка не сжигает ссылку.
      const password = readPassword(request.body?.password);

      const userId = token ? await consumeEmailToken(app.db, token) : null;
      if (userId === null) {
        throw new ApiError(400, 'reset-token', 'Ссылка недействительна или устарела. Запросите её заново.');
      }

      // Хеш считается до открытия транзакции: `scrypt` занимает десятки миллисекунд, и
      // держать на них соединение с базой незачем.
      const passwordHash = await hashPassword(password);

      // Захват адреса и новый пароль — одной транзакцией. Порознь обрыв между ними оставил
      // бы аккаунт наполовину отобранным: адрес уже подтверждён, а привязка прежнего
      // держателя цела, — и повторная попытка это не чинит, потому что захват срабатывает
      // только на неподтверждённом аккаунте. Внутри порядок тоже важен: сначала забрать
      // (это снимает прежний пароль), потом поставить новый, иначе он был бы стёрт следом.
      await app.db.transaction(async (tx) => {
        await claimUnverifiedAccount(tx, userId);
        await setPassword(tx, userId, passwordHash);
      });
      await destroyAllSessions(app.db, userId);
      await rotateSession(app.db, request, reply, userId, secureCookies);
      return reply.status(204).send();
    },
  );


  /**
   * Смена пароля изнутри сессии. Прежний пароль обязателен, если он есть: сессия могла
   * остаться открытой на чужом компьютере, и без этой проверки её хватило бы, чтобы
   * запереть настоящего владельца снаружи. У аккаунта, заведённого через провайдера,
   * прежнего пароля нет — там это заведение первого.
   *
   * Остальные сессии аккаунта закрываются: смену пароля обычно затевают именно потому, что
   * доступом завладел кто-то ещё.
   */
  app.post<{ Body: { current?: unknown; next?: unknown } }>(
    '/password',
    sessionLimit,
    async (request, reply) => {
      const userId = await requireSession(app.db, request);
      const account = await findById(app.db, userId);
      if (!account) throw unauthenticated();

      if (account.passwordHash !== null) {
        const current = typeof request.body?.current === 'string' ? request.body.current : '';
        if (!await verifyPassword(current, account.passwordHash)) {
          throw new ApiError(403, 'bad-credentials', 'Прежний пароль не совпал.');
        }
      }

      await setPassword(app.db, userId, await hashPassword(readPassword(request.body?.next)));
      // Смысл смены пароля обычно в том, что доступ утёк. Оставить чужую сессию живой на
      // все её тридцать суток значит не сделать ничего; своя переживает смену, потому что
      // выдаётся заново сразу же.
      await destroyAllSessions(app.db, userId);
      await rotateSession(app.db, request, reply, userId, secureCookies);
      return reply.status(204).send();
    },
  );

  /**
   * Отвязать способ входа.
   *
   * Существует потому, что привязка иначе необратима: нажав «Через Google» не в том
   * аккаунте, учитель навсегда переадресовал бы свою кнопку в чужую библиотеку и починить
   * это из интерфейса было бы нечем. Последний способ входа отвязать нельзя — аккаунт без
   * пароля и без привязок недостижим.
   */
  app.delete<{ Params: { provider: string } }>('/:provider', sessionLimit, async (request, reply) => {
    const userId = await requireSession(app.db, request);
    if (!isProviderName(request.params.provider)) {
      throw new ApiError(400, 'unknown-provider', 'Такой способ входа не поддерживается.');
    }

    const outcome = await unlinkProvider(app.db, userId, request.params.provider);
    if (outcome === 'last-way-in') {
      throw new ApiError(
        409,
        'last-way-in',
        'Это единственный способ войти в аккаунт. Сначала задайте пароль или добавьте другой сервис.',
      );
    }
    return reply.status(204).send();
  });

  // 302 к провайдеру; cookie `oauth_state` и `oauth_verifier` (PKCE) ставятся здесь.
  app.get<{ Params: { provider: string }; Querystring: { next?: string } }>(
    '/:provider',
    loginLimit,
    async (request, reply) => {
      const provider = resolveProvider(request, request.params.provider);
      const challenge = beginLogin(reply, secureCookies, safeNextPath(request.query.next));
      return reply.redirect(
        provider.authorizationUrl({
          state: challenge.state,
          codeChallenge: challenge.codeChallenge,
          redirectUri: callbackUri(app.config.publicOrigin, provider.name),
        }),
        302,
      );
    },
  );

  // Возврат от провайдера: сверка `state`, обмен кода на сервере, ротация сессии.
  app.get<{ Params: { provider: string }; Querystring: Record<string, string | undefined> }>(
    '/:provider/callback',
    loginLimit,
    async (request, reply) => {
      const provider = resolveProvider(request, request.params.provider);
      // Cookie начатого входа одноразовые: читаем их значения и тут же снимаем, чтобы ни
      // одна ветка ниже не смогла случайно оставить их браузеру.
      const login = readLoginCookies(request);
      clearLoginCookies(reply);

      const state = request.query.state;
      if (!state || !login.state || !safeEqual(state, login.state)) {
        // Это либо подделка, либо истёкшая cookie. Различить их нельзя, и обе одинаково
        // не дают войти, но в журнал причина попадает целиком.
        request.log.warn(
          { provider: provider.name, ip: request.ip, reason: login.state ? 'state не совпал' : 'cookie state отсутствует' },
          'вход отклонён на проверке state',
        );
        if (wantsJson(request)) {
          throw new ApiError(400, 'oauth-state', 'Вход не был завершён. Начните вход заново.');
        }
        return redirectTo(reply, appPath('?auth=failed'));
      }

      const error = request.query.error;
      if (error) {
        // Отказ в согласии — это решение учителя, а не поломка: интерфейс по `cancelled`
        // просто возвращается в обычное состояние.
        if (error === 'access_denied') return redirectTo(reply, appPath('?auth=cancelled'));
        request.log.warn({ provider: provider.name, error }, 'провайдер вернул ошибку вместо кода');
        return redirectTo(reply, appPath('?auth=failed'));
      }

      const code = request.query.code;
      if (!code || !login.verifier) {
        request.log.warn(
          { provider: provider.name, hasCode: Boolean(code) },
          'возврат от провайдера без кода или без PKCE-verifier',
        );
        return redirectTo(reply, appPath('?auth=failed'));
      }

      let userId: string;
      try {
        const profile = await provider.fetchProfile({
          code,
          codeVerifier: login.verifier,
          redirectUri: callbackUri(app.config.publicOrigin, provider.name),
        });
        // Если запрос пришёл с действующей сессией, это добавление способа входа в свой
        // аккаунт, а не вход: см. `findOrCreateOAuthUser`.
        userId = await findOrCreateOAuthUser(app.db, provider.name, profile, await readSession(app.db, request));
      } catch (cause) {
        // Сюда попадают и отказ провайдера в обмене (повторно использованный код —
        // обычный случай), и неполный профиль, и сбой базы. Для учителя это один и тот же
        // исход: войти не удалось, работа на месте, можно повторить.
        request.log.error({ err: cause, provider: provider.name }, 'обмен кода на профиль не удался');
        return redirectTo(reply, appPath('?auth=failed'));
      }

      // Ротация, а не выдача второй сессии: cookie, подсунутая жертве заранее, обязана
      // перестать работать ровно в момент её входа.
      await rotateSession(app.db, request, reply, userId, secureCookies);
      return redirectTo(reply, login.next ?? appPath());
    },
  );

  // Идемпотентен: без cookie или с недействительной — всё равно 204, никогда не 401.
  // Происхождение проверено хуком приложения (`server/requestOrigin.ts`) до этого места.
  app.post('/logout', sessionLimit, async (request, reply) => {
    await destroySession(app.db, request, reply);
    return reply.status(204).send();
  });

  // 200 в форме `AuthUser` либо 401 `unauthenticated` — ожидаемый ответ при старте.
  app.get('/me', sessionLimit, async (request) => {
    const userId = await requireSession(app.db, request);
    const user = await readAccountUser(app.db, userId);
    // Сессия пережила своего пользователя (аккаунт удалён) — для клиента это «не вошёл».
    if (!user) throw unauthenticated();
    return user;
  });
};

/**
 * Провайдер по имени из адреса — либо отказ по контракту.
 *
 * Две причины отказа сведены в один ответ намеренно. «Такого провайдера не бывает» и
 * «этот провайдер на этой площадке не заведён» снаружи неразличимы и требуют от клиента
 * ровно одного и того же: способа входа здесь нет, повтор бессмысленен, надо выбрать
 * другой. Поэтому оба — `400 unknown-provider`, а не `500`: ненастроенный провайдер это
 * состояние развёртывания, а не сбой, и он не должен ни попадать в счётчик внутренних
 * ошибок, ни обещать учителю, что «попробуйте позже» поможет.
 *
 * Разница между причинами достаётся журналу: там названы недостающие переменные окружения.
 * В ответ они не попадают — имена переменных сервера не дело браузера.
 */
function resolveProvider(request: FastifyRequest, name: string): OAuthProvider {
  if (!isProviderName(name)) {
    throw new ApiError(400, 'unknown-provider', 'Такой способ входа не поддерживается.');
  }
  const provider = oauthProviders().get(name);
  if (!provider) {
    request.log.warn(
      { provider: name, missing: missingEnvNames(name) },
      'способ входа не настроен: в окружении нет переменных приложения провайдера',
    );
    throw new ApiError(
      400,
      'unknown-provider',
      `Вход через ${PROVIDER_TITLES[name]} на этой площадке не настроен. Выберите другой способ входа.`,
    );
  }
  return provider;
}

/**
 * Адрес из тела запроса. Отказ по форме адреса — единственная проверка, которую можно
 * сделать не отправляя письма; всё остальное решает дошедшее письмо.
 */
function readEmail(raw: unknown): string {
  const value = typeof raw === 'string' ? normalizeEmail(raw) : '';
  if (!isEmail(value)) {
    throw new ApiError(400, 'bad-email', 'Проверьте адрес почты: похоже, в нём опечатка.');
  }
  return value;
}

/**
 * Пароль из тела запроса. При входе стойкость не проверяется намеренно: пределы длины
 * могли смениться с тех пор, как пароль завели, и отказывать человеку во входе из-за
 * нового правила нельзя — он не поймёт, что произошло, и не сможет ничего исправить.
 */
function readPassword(raw: unknown, options: { checkStrength?: boolean } = {}): string {
  const value = typeof raw === 'string' ? raw : '';
  if (options.checkStrength === false) return value;
  const problem = passwordProblem(value);
  if (problem !== null) throw new ApiError(400, 'weak-password', problem);
  return value;
}

/**
 * Отправляет письмо, не роняя запрос.
 *
 * Сбой почты не должен превращаться в `500` на форме регистрации: аккаунт уже заведён, и
 * рассказывать об этом отказом бессмысленно — повтор создаст ровно ту же ситуацию. В
 * журнал это попадает как ошибка, потому что для владельца площадки оно ею и является:
 * учитель ждёт письма, которого не будет.
 */
async function sendQuietly(app: FastifyInstance, letter: Letter, request: FastifyRequest): Promise<void> {
  try {
    await app.mailer.send(letter);
  } catch (cause) {
    request.log.error({ err: cause, subject: letter.subject }, 'письмо не ушло, а человек его ждёт');
  }
}

function callbackUri(publicOrigin: string, provider: ProviderName): string {
  return `${publicOrigin}/api/auth/${provider}/callback`;
}

/** Ветка для интеграционных тестов: браузер сюда не попадает, он ходит навигацией. */
function wantsJson(request: FastifyRequest): boolean {
  return String(request.headers.accept ?? '').includes('application/json');
}

function redirectTo(reply: FastifyReply, location: string): FastifyReply {
  return reply.redirect(location, 302);
}

