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
import { requestLocale } from '../requestLocale';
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
 * Sign-in: a password or an external provider (Google, Yandex ID).
 *
 * The contract: the "Authentication" section of `docs/backend-api.md`. Only the order of
 * steps lives here; knowledge of the concrete providers is locked in `auth/oauthProviders.ts`,
 * work with the cookies of a started sign-in is in `auth/loginState.ts`, the account is in `auth/accounts.ts`.
 *
 * The cross-cutting rule of the whole file: **no intermediate outcome creates a session**.
 * A forged `state`, a refusal of consent, a failure of the code exchange — all of these end
 * with a redirect to a page marked with the outcome and with the cookies of the started
 * sign-in cleared, and none of these branches leaves a single row in the database behind.
 */
/** Routes under the common ceiling: only those where guessing happens and `scrypt` is computed. */
const CEILING_PATHS = new Set(['/api/auth/send-link', '/api/auth/login', '/api/auth/reset']);

export const authRoutes: FastifyPluginAsync = async (app) => {
  // Cookies are marked `Secure` if the platform runs over https. Local development goes over
  // http, and a hard `true` there would simply make the cookie get dropped silently.
  const secureCookies = new URL(app.config.publicOrigin).protocol === 'https:';

  // Limits from the "Limits and quotas" table (keys are in `server/rateLimit.ts`). The start of sign-in and
  // the return are counted by IP: there is no session at that moment yet, and guessing `state`
  // is precisely an attempt without a session.
  const loginLimit = { config: { rateLimit: { max: 20, timeWindow: '10 minutes' } } };
  const sessionLimit = {
    config: { rateLimit: { max: 120, timeWindow: '1 minute', keyGenerator: sessionRateKey } },
  };

  // Limits for the password forms are stricter than the general ones: guessing happens here,
  // not work. Counted by the pair "email address + network" (`passwordFormRateKey`), so one
  // teacher's misses do not lock out a whole classroom behind a shared NAT.
  const passwordLimit = {
    config: {
      rateLimit: { max: 10, timeWindow: '10 minutes', keyGenerator: passwordFormRateKey, hook: 'preHandler' as const },
    },
  };

  /**
   * A coarse ceiling over the whole sign-in area, on top of the limits of individual routes.
   *
   * It is counted by one request address and is needed exactly where a per-account limit is
   * powerless by construction: guessing one password against a list of a thousand other
   * people's addresses gives a new counter for each address. It also protects the processor —
   * every sign-in attempt computes `scrypt` (tens of milliseconds and 32 MiB), including for
   * nonexistent addresses, so without a ceiling one client with no cookie occupies a core and
   * makes everyone wait.
   *
   * The value is chosen so that a classroom behind a shared NAT does not meet it: sixty requests
   * in ten minutes is a dozen teachers, each with a few misses.
   *
   * It counts only those three routes where there is something to guess and where `scrypt` is
   * spent. The sign-in check and sign-out deliberately fall outside it: the client calls `/me`
   * on every page open, and a class behind a shared NAT would exhaust such a counter in a
   * break — and a `429` there would mean "could not check the sign-in" to the teacher with a
   * live session. Both have their own limit per session, the provider return has its own per address.
   *
   * It stands on `onRequest`, that is before the body is parsed: a refusal spends not a byte on reading.
   */
  const ipCeiling = app.createRateLimit({
    max: 60,
    timeWindow: '10 minutes',
    keyGenerator: (request) => `auth-ip:${request.ip}`,
  });
  app.addHook('onRequest', async (request) => {
    // The matched route is compared, not the address from the request. The router decodes the
    // path when matching, while `request.url` stays raw: `/api/auth/%6Cogin` reaches the
    // `/login` handler, computes `scrypt` — and slips past a set of strings unnoticed. There
    // are infinitely many percent-encoding substitutions, comparing the address text is pointless.
    if (!CEILING_PATHS.has(request.routeOptions.url ?? '')) return;
    const verdict = await ipCeiling(request);
    // Specifically `isExceeded` is checked: this library's `isAllowed` is negative even when the
    // limit is far from used up (in its own examples the condition is compound too).
    if (!verdict.isAllowed && verdict.isExceeded) {
      request.log.warn({ ip: request.ip }, 'overall limit on sign-in requests exceeded');
      throw new ApiError(429, 'rate-limited', 'Слишком много попыток входа. Попробуйте через несколько минут.');
    }
  });

  /**
   * "Send me a sign-in link" — one action both for creating an account and for a forgotten
   * password.
   *
   * There are deliberately no separate buttons. On the server these cases are almost
   * indistinguishable: in both a person names an address and receives a link by which they set
   * a password. Making them first decide who they are here — new or already seen — means
   * demanding an answer to a question the platform does not care about, and which is easy to
   * get wrong: a teacher who forgot they registered a year ago would press "create an account"
   * and get a refusal.
   *
   * The response is **the same** for any state of the address: `204` and silence. Otherwise the
   * form turns into a way to learn whether a person has an account here. The difference goes
   * into the letter, which only the mailbox owner sees: an account is created or recovered.
   *
   * A password is not accepted here, and this is the main decision of the whole subsystem. Were
   * it set by whoever filled in the form, the real owner's following the link would
   * **legitimize** someone else's password: the server does not tell the owner of an address
   * from someone who named another's (D-065).
   */
  app.post<{ Body: { email?: unknown } }>('/send-link', passwordLimit, async (request, reply) => {
    const email = readEmail(request.body?.email);
    const account = await findByEmail(app.db, email);

    // An unknown address is the creation of an account; a taken but unverified one is no
    // obstacle: such a record has no rights to the address, and the letter simply goes to the mailbox owner.
    const userId = account?.id ?? await createPasswordAccount(app.db, email);
    if (userId !== null) {
      const token = await issueEmailToken(app.db, userId);
      const isNew = !account?.emailVerified;
      await sendQuietly(app, setPasswordLetter(email, app.config.publicOrigin, token, isNew, requestLocale(request)), request);
    }
    return reply.status(204).send();
  });

  /**
   * Password sign-in.
   *
   * All reasons for refusal are reduced to one response: no such address, a wrong password, a
   * password not yet set, an unverified address — from outside it is a `401` with the same text.
   * To tell them apart would tell the guesser which address to continue with. For the same
   * reason the comparison runs even when there is nothing to compare with: otherwise the
   * response time would give the difference away.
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
        request.log.info({ ip: request.ip }, 'password sign-in failed');
        throw new ApiError(401, 'bad-credentials', 'Неверный адрес или пароль.');
      }

      await rotateSession(app.db, request, reply, account.id, secureCookies);
      return reply.status(204).send();
    },
  );

  /**
   * A password by the link from the letter — it is both sign-in and address confirmation.
   *
   * It takes the address from whoever did not prove ownership: their password and linked
   * provider records disappear. It kills **all** sessions of the account, not only the foreign
   * ones: a password is recovered exactly when someone has got into the account, and leaving
   * their session alive means doing nothing.
   */
  app.post<{ Body: { token?: unknown; password?: unknown } }>(
    '/reset',
    passwordLimit,
    async (request, reply) => {
      const token = typeof request.body?.token === 'string' ? request.body.token : '';
      // Strength is checked before the token is consumed: a failed attempt does not burn the link.
      const password = readPassword(request.body?.password);

      const userId = token ? await consumeEmailToken(app.db, token) : null;
      if (userId === null) {
        throw new ApiError(400, 'reset-token', 'Ссылка недействительна или устарела. Запросите её заново.');
      }

      // The hash is computed before the transaction is opened: `scrypt` takes tens of
      // milliseconds, and there is no reason to hold a database connection for them.
      const passwordHash = await hashPassword(password);

      // Taking the address and the new password — in one transaction. Separately, a break
      // between them would leave the account half taken away: the address is already verified
      // while the previous holder's links are intact — and a retry does not fix it, because
      // the takeover works only on an unverified account. Inside, the order matters too: first
      // take (that removes the previous password), then set the new one, otherwise it would be erased right after.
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
   * Changing the password from inside a session. The previous password is required if there is
   * one: the session could have stayed open on someone else's computer, and without this check
   * it would be enough to lock the real owner out. An account created through a provider has no
   * previous password — there this is the setting of the first one.
   *
   * The other sessions of the account are closed: a password change is usually started exactly
   * because someone else has taken over access.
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
      // The point of changing a password is usually that access has leaked. Leaving a foreign
      // session alive for all its thirty days means doing nothing; one's own survives the change
      // because it is issued again right away.
      await destroyAllSessions(app.db, userId);
      await rotateSession(app.db, request, reply, userId, secureCookies);
      return reply.status(204).send();
    },
  );

  /**
   * Unlink a way to sign in.
   *
   * It exists because otherwise linking is irreversible: by pressing «Через Google» in the wrong
   * account, a teacher would forever redirect their button into someone else's library and
   * there would be nothing to repair it with from the interface. The last way to sign in cannot
   * be unlinked — an account without a password and without links is unreachable.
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

  // 302 to the provider; the cookies `oauth_state` and `oauth_verifier` (PKCE) are set here.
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

  // The return from the provider: `state` check, code exchange on the server, session rotation.
  app.get<{ Params: { provider: string }; Querystring: Record<string, string | undefined> }>(
    '/:provider/callback',
    loginLimit,
    async (request, reply) => {
      const provider = resolveProvider(request, request.params.provider);
      // The cookies of a started sign-in are one-time: their values are read and cleared at
      // once, so that no branch below could accidentally leave them to the browser.
      const login = readLoginCookies(request);
      clearLoginCookies(reply);

      const state = request.query.state;
      if (!state || !login.state || !safeEqual(state, login.state)) {
        // This is either a forgery or an expired cookie. They cannot be told apart, and both
        // equally prevent signing in, but the cause goes into the log in full.
        request.log.warn(
          { provider: provider.name, ip: request.ip, reason: login.state ? 'state mismatch' : 'state cookie missing' },
          'sign-in rejected at the state check',
        );
        if (wantsJson(request)) {
          throw new ApiError(400, 'oauth-state', 'Вход не был завершён. Начните вход заново.');
        }
        return redirectTo(reply, appPath('?auth=failed'));
      }

      const error = request.query.error;
      if (error) {
        // A refusal of consent is the teacher's decision, not a breakdown: on `cancelled` the
        // interface simply returns to its ordinary state.
        if (error === 'access_denied') return redirectTo(reply, appPath('?auth=cancelled'));
        request.log.warn({ provider: provider.name, error }, 'provider returned an error instead of a code');
        return redirectTo(reply, appPath('?auth=failed'));
      }

      const code = request.query.code;
      if (!code || !login.verifier) {
        request.log.warn(
          { provider: provider.name, hasCode: Boolean(code) },
          'return from the provider without a code or without the PKCE verifier',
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
        // If the request came with a valid session, this is adding a way to sign in to one's own
        // account, not a sign-in: see `findOrCreateOAuthUser`.
        userId = await findOrCreateOAuthUser(app.db, provider.name, profile, await readSession(app.db, request));
      } catch (cause) {
        // This covers both the provider's refusal of the exchange (a reused code is the
        // ordinary case), and an incomplete profile, and a database failure. For the teacher it
        // is one and the same outcome: signing in failed, the work is in place, one can retry.
        request.log.error({ err: cause, provider: provider.name }, 'code-to-profile exchange failed');
        return redirectTo(reply, appPath('?auth=failed'));
      }

      // Rotation, not issuing a second session: a cookie planted on the victim in advance must
      // stop working exactly at the moment of their sign-in.
      await rotateSession(app.db, request, reply, userId, secureCookies);
      return redirectTo(reply, login.next ?? appPath());
    },
  );

  // Idempotent: without a cookie or with an invalid one — still 204, never 401.
  // The origin has been checked by the application hook (`server/requestOrigin.ts`) before this point.
  app.post('/logout', sessionLimit, async (request, reply) => {
    await destroySession(app.db, request, reply);
    return reply.status(204).send();
  });

  // 200 in the form of `AuthUser` or 401 `unauthenticated` — an expected response at startup.
  app.get('/me', sessionLimit, async (request) => {
    const userId = await requireSession(app.db, request);
    const user = await readAccountUser(app.db, userId);
    // The session outlived its user (the account was deleted) — for the client this means "not signed in".
    if (!user) throw unauthenticated();
    return user;
  });
};

/**
 * The provider by the name from the address — or a refusal per the contract.
 *
 * Two reasons for refusal are deliberately reduced to one response. "There is no such
 * provider" and "this provider is not set up on this platform" are indistinguishable from
 * outside and demand exactly the same thing from the client: there is no way to sign in here,
 * a retry is pointless, another must be chosen. So both are `400 unknown-provider`, not `500`:
 * an unconfigured provider is a state of the deployment, not a failure, and it must neither
 * land in the counter of internal errors nor promise the teacher that "try later" will help.
 *
 * The difference between the reasons goes to the log: the missing environment variables are
 * named there. They do not get into the response — the names of server variables are not the browser's business.
 */
function resolveProvider(request: FastifyRequest, name: string): OAuthProvider {
  if (!isProviderName(name)) {
    throw new ApiError(400, 'unknown-provider', 'Такой способ входа не поддерживается.');
  }
  const provider = oauthProviders().get(name);
  if (!provider) {
    request.log.warn(
      { provider: name, missing: missingEnvNames(name) },
      'sign-in method not configured: the provider application variables are missing from the environment',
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
 * The address from the request body. A refusal on the form of the address is the only check
 * that can be done without sending a letter; everything else is decided by the letter that arrived.
 */
function readEmail(raw: unknown): string {
  const value = typeof raw === 'string' ? normalizeEmail(raw) : '';
  if (!isEmail(value)) {
    throw new ApiError(400, 'bad-email', 'Проверьте адрес почты: похоже, в нём опечатка.');
  }
  return value;
}

/**
 * The password from the request body. At sign-in the strength is deliberately not checked:
 * the length limits may have changed since the password was set, and refusing a person to sign
 * in because of a new rule is not acceptable — they would not understand what happened and
 * could not fix anything.
 */
function readPassword(raw: unknown, options: { checkStrength?: boolean } = {}): string {
  const value = typeof raw === 'string' ? raw : '';
  if (options.checkStrength === false) return value;
  const problem = passwordProblem(value);
  if (problem !== null) throw new ApiError(400, 'weak-password', problem);
  return value;
}

/**
 * Sends a letter without bringing the request down.
 *
 * A mail failure must not turn into a `500` on the registration form: the account is already
 * created, and reporting that by a refusal is pointless — a retry would create exactly the
 * same situation. It goes to the log as an error, because for the platform's owner it is one:
 * the teacher is waiting for a letter that will not come.
 */
async function sendQuietly(app: FastifyInstance, letter: Letter, request: FastifyRequest): Promise<void> {
  try {
    await app.mailer.send(letter);
  } catch (cause) {
    request.log.error({ err: cause, subject: letter.subject }, 'the letter was not sent and a person is waiting for it');
  }
}

function callbackUri(publicOrigin: string, provider: ProviderName): string {
  return `${publicOrigin}/api/auth/${provider}/callback`;
}

/** A branch for the integration tests: the browser does not get here, it goes by navigation. */
function wantsJson(request: FastifyRequest): boolean {
  return String(request.headers.accept ?? '').includes('application/json');
}

function redirectTo(reply: FastifyReply, location: string): FastifyReply {
  return reply.redirect(location, 302);
}
