import type { FastifyPluginAsync, FastifyReply, FastifyRequest } from 'fastify';

import { findOrCreateUser, readAccountUser } from '../auth/accounts';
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
  destroySession,
  requireSession,
  rotateSession,
  safeEqual,
} from '../auth/session';
import { ApiError, unauthenticated } from '../errors';
import { sessionRateKey } from '../rateLimit';

/**
 * Вход: только OAuth (Google, VK ID, Yandex ID), паролей нет.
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
        return redirectTo(reply, '/?auth=failed');
      }

      const error = request.query.error;
      if (error) {
        // Отказ в согласии — это решение учителя, а не поломка: интерфейс по `cancelled`
        // просто возвращается в обычное состояние.
        if (error === 'access_denied') return redirectTo(reply, '/?auth=cancelled');
        request.log.warn({ provider: provider.name, error }, 'провайдер вернул ошибку вместо кода');
        return redirectTo(reply, '/?auth=failed');
      }

      const code = request.query.code;
      if (!code || !login.verifier) {
        request.log.warn(
          { provider: provider.name, hasCode: Boolean(code) },
          'возврат от провайдера без кода или без PKCE-verifier',
        );
        return redirectTo(reply, '/?auth=failed');
      }

      let userId: string;
      try {
        const profile = await provider.fetchProfile({
          code,
          codeVerifier: login.verifier,
          redirectUri: callbackUri(app.config.publicOrigin, provider.name),
          callbackParams: stringParams(request.query),
        });
        userId = await findOrCreateUser(app.db, provider.name, profile);
      } catch (cause) {
        // Сюда попадают и отказ провайдера в обмене (повторно использованный код —
        // обычный случай), и неполный профиль, и сбой базы. Для учителя это один и тот же
        // исход: войти не удалось, работа на месте, можно повторить.
        request.log.error({ err: cause, provider: provider.name }, 'обмен кода на профиль не удался');
        return redirectTo(reply, '/?auth=failed');
      }

      // Ротация, а не выдача второй сессии: cookie, подсунутая жертве заранее, обязана
      // перестать работать ровно в момент её входа.
      await rotateSession(app.db, request, reply, userId, secureCookies);
      return redirectTo(reply, login.next ?? '/');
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

function stringParams(query: Record<string, string | undefined>): Record<string, string> {
  const params: Record<string, string> = {};
  for (const [key, value] of Object.entries(query)) {
    if (typeof value === 'string') params[key] = value;
  }
  return params;
}
