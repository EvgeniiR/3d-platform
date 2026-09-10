import { createHash } from 'node:crypto';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import type { FastifyInstance, LightMyRequestResponse } from 'fastify';

import {
  setOAuthProviders,
  type OAuthProvider,
  type ProviderName,
  type ProviderProfile,
} from '../auth/oauthProviders';
import { collectingMailer, createTestApp, useTestDatabase } from '../testing/harness';

/**
 * Вход целиком, без единого обращения в сеть.
 *
 * В реестр провайдеров подставлен поддельный: он раздаёт профиль по коду и, как настоящий,
 * отказывается обменивать код второй раз. Всё остальное — маршруты, cookie, база — здесь
 * настоящее, поэтому проверяется именно то, что делает наш сервер вокруг ответа провайдера:
 * сверка `state`, PKCE, ротация сессии и то, что идентичности разных провайдеров не
 * склеиваются между собой.
 */

const database = useTestDatabase();

const TEACHER_EMAIL = 'teacher@example.com';

const GOOGLE_TEACHER: ProviderProfile = {
  providerUserId: 'google-1',
  email: TEACHER_EMAIL,
  emailVerified: true,
};

/** Другой провайдер и другой человек: адрес другой, сливать не с чем. */
const YANDEX_TEACHER: ProviderProfile = {
  providerUserId: 'yandex-1',
  email: 'another@example.com',
  emailVerified: true,
};

/** Тот же аккаунт Google при повторном входе: код одноразовый, профиль тот же. */
const GOOGLE_TEACHER_AGAIN: ProviderProfile = GOOGLE_TEACHER;

/** Тот же адрес, что у учителя с паролем, но провайдер его не проверял. */
const GOOGLE_UNVERIFIED: ProviderProfile = {
  providerUserId: 'google-2',
  email: TEACHER_EMAIL,
  emailVerified: false,
};

/** Яндекс с адресом учителя: проверка слияния подтверждённого с подтверждённым. */
const YANDEX_SAME_ADDRESS: ProviderProfile = {
  providerUserId: 'yandex-2',
  email: TEACHER_EMAIL,
  emailVerified: true,
};

function fakeProvider(name: ProviderName, profiles: Record<string, ProviderProfile>): OAuthProvider {
  const used = new Set<string>();
  return {
    name,
    authorizationUrl: ({ state, codeChallenge, redirectUri }) => {
      const url = new URL(`https://provider.test/${name}/authorize`);
      url.searchParams.set('state', state);
      url.searchParams.set('code_challenge', codeChallenge);
      url.searchParams.set('code_challenge_method', 'S256');
      url.searchParams.set('redirect_uri', redirectUri);
      return url.toString();
    },
    fetchProfile: async ({ code, codeVerifier }) => {
      if (codeVerifier.length < 43) throw new Error('PKCE: code_verifier не доехал до обмена');
      // Настоящий провайдер обменивает код ровно один раз: повтор — отказ, а не второй вход.
      if (used.has(code)) throw new Error('код уже был обменян');
      used.add(code);
      const profile = profiles[code];
      if (!profile) throw new Error('неизвестный код');
      return profile;
    },
  };
}

beforeEach(() => {
  // Реестр собирается один раз на тест: провайдер обязан помнить уже обменянные коды,
  // а пересобранный на каждое обращение забывал бы их и пропускал повтор.
  const providers: Record<ProviderName, OAuthProvider | null> = {
    google: fakeProvider('google', {
      'code-g': GOOGLE_TEACHER,
      'code-g2': GOOGLE_TEACHER_AGAIN,
      'code-unverified': GOOGLE_UNVERIFIED,
      'code-unverified-again': GOOGLE_UNVERIFIED,
      'code-second-google': { providerUserId: 'google-9', email: 'personal@example.com', emailVerified: true },
    }),
    yandex: fakeProvider('yandex', { 'code-y': YANDEX_TEACHER, 'code-y-same': YANDEX_SAME_ADDRESS }),
  };
  setOAuthProviders({ get: (name) => providers[name] });
});

afterEach(() => {
  setOAuthProviders(null);
});

interface InjectedCookie {
  readonly name: string;
  readonly value: string;
  readonly path?: string;
  readonly maxAge?: number;
  readonly httpOnly?: boolean;
  readonly secure?: boolean;
  readonly sameSite?: string;
  readonly expires?: Date;
}

function cookieMap(response: LightMyRequestResponse): Map<string, InjectedCookie> {
  const map = new Map<string, InjectedCookie>();
  for (const cookie of response.cookies as unknown as InjectedCookie[]) map.set(cookie.name, cookie);
  return map;
}

interface StartedLogin {
  readonly response: LightMyRequestResponse;
  readonly state: string;
  readonly verifier: string;
  readonly cookies: Record<string, string>;
}

async function startLogin(app: FastifyInstance, provider = 'google', query = ''): Promise<StartedLogin> {
  const response = await app.inject({ method: 'GET', url: `/api/auth/${provider}${query}` });
  const jar = cookieMap(response);
  const cookies: Record<string, string> = {};
  for (const [name, cookie] of jar) {
    if (cookie.value !== '') cookies[name] = cookie.value;
  }
  return {
    response,
    state: jar.get('oauth_state')?.value ?? '',
    verifier: jar.get('oauth_verifier')?.value ?? '',
    cookies,
  };
}

/** Полный вход: начало, возврат от провайдера, полученная cookie сессии. */
async function signIn(
  app: FastifyInstance,
  options: { provider?: string; code?: string; session?: string } = {},
): Promise<{ response: LightMyRequestResponse; session: string }> {
  const provider = options.provider ?? 'google';
  const started = await startLogin(app, provider);
  const cookies = { ...started.cookies };
  if (options.session) cookies.session = options.session;
  const response = await app.inject({
    method: 'GET',
    url: `/api/auth/${provider}/callback?code=${options.code ?? 'code-g'}&state=${encodeURIComponent(started.state)}`,
    cookies,
  });
  return { response, session: cookieMap(response).get('session')?.value ?? '' };
}

async function countRows(table: 'users' | 'sessions' | 'identities'): Promise<number> {
  const result = await database.db.query<{ n: number }>(`select count(*)::int as n from ${table}`);
  return result.rows[0].n;
}

const SAME_ORIGIN = { origin: 'http://localhost:5173' };

describe('начало входа', () => {
  it('ведёт к провайдеру и оставляет одноразовые cookie state и PKCE', async () => {
    const app = await createTestApp(database.db);
    const started = await startLogin(app);

    expect(started.response.statusCode).toBe(302);
    const location = new URL(started.response.headers.location as string);
    expect(location.origin).toBe('https://provider.test');
    expect(location.searchParams.get('state')).toBe(started.state);
    expect(location.searchParams.get('redirect_uri')).toBe('http://localhost:5173/api/auth/google/callback');

    // В адрес уходит хеш verifier'а, а сам verifier остаётся в браузере: перехваченный
    // код без него не обменивается.
    const challenge = createHash('sha256').update(started.verifier).digest('base64url');
    expect(location.searchParams.get('code_challenge')).toBe(challenge);
    expect(location.searchParams.get('code_challenge_method')).toBe('S256');
    expect(location.search).not.toContain(started.verifier);
    expect(started.verifier.length).toBeGreaterThanOrEqual(43);

    const jar = cookieMap(started.response);
    for (const name of ['oauth_state', 'oauth_verifier']) {
      const cookie = jar.get(name);
      expect([name, cookie?.httpOnly, cookie?.path, cookie?.maxAge, cookie?.sameSite?.toLowerCase()])
        .toEqual([name, true, '/api/auth', 600, 'lax']);
    }
  });

  it('помечает cookie входа Secure, когда площадка работает по https', async () => {
    const app = await createTestApp(database.db, { config: { publicOrigin: 'https://example.org' } });
    const started = await startLogin(app);
    expect(cookieMap(started.response).get('oauth_state')?.secure).toBe(true);
    expect(new URL(started.response.headers.location as string).searchParams.get('redirect_uri'))
      .toBe('https://example.org/api/auth/google/callback');
  });

  it('отвергает неизвестного провайдера и не начинает вход', async () => {
    const app = await createTestApp(database.db);
    const response = await app.inject({ method: 'GET', url: '/api/auth/facebook' });
    expect(response.statusCode).toBe(400);
    expect(response.json().error.code).toBe('unknown-provider');
    expect(cookieMap(response).has('oauth_state')).toBe(false);
  });

  it('отвергает неизвестного провайдера и в возврате', async () => {
    const app = await createTestApp(database.db);
    const response = await app.inject({ method: 'GET', url: '/api/auth/facebook/callback?code=x&state=y' });
    expect(response.statusCode).toBe(400);
    expect(response.json().error.code).toBe('unknown-provider');
  });

  it('запоминает возврат только на собственный путь', async () => {
    const app = await createTestApp(database.db);
    const good = await startLogin(app, 'google', '?next=%2Fscenes%2F9e7c');
    expect(good.cookies.oauth_next).toBe('/scenes/9e7c');

    for (const hostile of ['//evil.example', 'https://evil.example/', '/\\evil.example']) {
      const started = await startLogin(app, 'google', `?next=${encodeURIComponent(hostile)}`);
      expect([hostile, started.cookies.oauth_next]).toEqual([hostile, undefined]);
    }
  });
});

describe('возврат от провайдера', () => {
  it('заводит аккаунт, ставит сессию и уводит на площадку', async () => {
    const app = await createTestApp(database.db);
    const { response, session } = await signIn(app);

    expect(response.statusCode).toBe(302);
    expect(response.headers.location).toBe('/stereometry/');
    expect(session).not.toBe('');
    expect(await countRows('users')).toBe(1);
    expect(await countRows('identities')).toBe(1);
    expect(await countRows('sessions')).toBe(1);

    const me = await app.inject({ method: 'GET', url: '/api/auth/me', cookies: { session } });
    expect(me.statusCode).toBe(200);
    // Весь профиль, который площадка знает о вошедшем: идентификатор и провайдер.
    // Весь профиль, который площадка знает о вошедшем: адрес и способы в него войти.
    expect(me.json()).toEqual({
      uid: expect.any(String),
      email: TEACHER_EMAIL,
      emailVerified: true,
      hasPassword: false,
      providers: ['google'],
    });
  });

  it('возвращает на сохранённый путь и снимает cookie входа при успехе', async () => {
    const app = await createTestApp(database.db);
    const started = await startLogin(app, 'google', '?next=%2Fscenes%2F9e7c');
    const response = await app.inject({
      method: 'GET',
      url: `/api/auth/google/callback?code=code-g&state=${encodeURIComponent(started.state)}`,
      cookies: started.cookies,
    });

    expect(response.headers.location).toBe('/scenes/9e7c');
    const jar = cookieMap(response);
    for (const name of ['oauth_state', 'oauth_verifier', 'oauth_next']) {
      expect([name, jar.get(name)?.value]).toEqual([name, '']);
    }
  });

  it('отвергает подделанный state и не оставляет за собой ничего', async () => {
    const app = await createTestApp(database.db);
    const started = await startLogin(app);
    const response = await app.inject({
      method: 'GET',
      url: '/api/auth/google/callback?code=code-g&state=подделка',
      cookies: started.cookies,
    });

    expect(response.statusCode).toBe(302);
    expect(response.headers.location).toBe('/stereometry/?auth=failed');
    expect(cookieMap(response).has('session')).toBe(false);
    expect(await countRows('users')).toBe(0);
    expect(await countRows('sessions')).toBe(0);
    // Cookie начатого входа сняты: повторить подделку с тем же state не выйдет.
    expect(cookieMap(response).get('oauth_state')?.value).toBe('');
  });

  it('отвергает возврат без state', async () => {
    const app = await createTestApp(database.db);
    const started = await startLogin(app);
    const response = await app.inject({
      method: 'GET',
      url: '/api/auth/google/callback?code=code-g',
      cookies: started.cookies,
    });
    expect(response.headers.location).toBe('/stereometry/?auth=failed');
    expect(await countRows('sessions')).toBe(0);
  });

  it('отвергает state, для которого нет cookie: истёкшая или чужая ссылка', async () => {
    const app = await createTestApp(database.db);
    const response = await app.inject({
      method: 'GET',
      url: '/api/auth/google/callback?code=code-g&state=что-угодно',
    });
    expect(response.headers.location).toBe('/stereometry/?auth=failed');
    expect(await countRows('sessions')).toBe(0);
  });

  it('отвечает кодом контракта на проверку state, когда его просят в JSON', async () => {
    const app = await createTestApp(database.db);
    const started = await startLogin(app);
    const response = await app.inject({
      method: 'GET',
      url: '/api/auth/google/callback?code=code-g&state=подделка',
      cookies: started.cookies,
      headers: { accept: 'application/json' },
    });
    expect(response.statusCode).toBe(400);
    expect(response.json().error.code).toBe('oauth-state');
    expect(await countRows('sessions')).toBe(0);
  });

  it('не обменивает код второй раз', async () => {
    const app = await createTestApp(database.db);
    const started = await startLogin(app);
    const url = `/api/auth/google/callback?code=code-g&state=${encodeURIComponent(started.state)}`;
    const first = await app.inject({ method: 'GET', url, cookies: started.cookies });
    expect(first.headers.location).toBe('/stereometry/');

    // Тот же адрес и те же cookie ещё раз: провайдер отказывает в повторном обмене,
    // и второй сессии не появляется.
    const replay = await app.inject({ method: 'GET', url, cookies: started.cookies });
    expect(replay.statusCode).toBe(302);
    expect(replay.headers.location).toBe('/stereometry/?auth=failed');
    expect(cookieMap(replay).has('session')).toBe(false);
    expect(await countRows('sessions')).toBe(1);
    expect(await countRows('users')).toBe(1);
  });

  it('спокойно принимает отказ учителя в согласии', async () => {
    const app = await createTestApp(database.db);
    const started = await startLogin(app);
    const response = await app.inject({
      method: 'GET',
      url: `/api/auth/google/callback?error=access_denied&state=${encodeURIComponent(started.state)}`,
      cookies: started.cookies,
    });

    expect(response.statusCode).toBe(302);
    expect(response.headers.location).toBe('/stereometry/?auth=cancelled');
    expect(await countRows('users')).toBe(0);
    expect(await countRows('sessions')).toBe(0);
    expect(cookieMap(response).get('oauth_verifier')?.value).toBe('');
  });

  it('считает любую другую ошибку провайдера несостоявшимся входом', async () => {
    const app = await createTestApp(database.db);
    const started = await startLogin(app);
    const response = await app.inject({
      method: 'GET',
      url: `/api/auth/google/callback?error=server_error&state=${encodeURIComponent(started.state)}`,
      cookies: started.cookies,
    });
    expect(response.headers.location).toBe('/stereometry/?auth=failed');
    expect(await countRows('sessions')).toBe(0);
  });

  it('не создаёт сессию, когда обмен кода не удался', async () => {
    const app = await createTestApp(database.db);
    const { response, session } = await signIn(app, { code: 'code-которого-нет' });
    expect(response.headers.location).toBe('/stereometry/?auth=failed');
    expect(session).toBe('');
    expect(await countRows('users')).toBe(0);
  });
});

describe('аккаунты', () => {
  it('разные адреса у двух провайдеров — два независимых аккаунта', async () => {
    const app = await createTestApp(database.db);
    const google = await signIn(app, { provider: 'google', code: 'code-g' });
    const yandex = await signIn(app, { provider: 'yandex', code: 'code-y' });

    const googleMe = await app.inject({ method: 'GET', url: '/api/auth/me', cookies: { session: google.session } });
    const yandexMe = await app.inject({ method: 'GET', url: '/api/auth/me', cookies: { session: yandex.session } });

    expect(googleMe.json().uid).not.toBe(yandexMe.json().uid);
    expect(await countRows('users')).toBe(2);
    expect(await countRows('identities')).toBe(2);
  });

  it('один подтверждённый адрес у двух провайдеров — один аккаунт с двумя способами входа', async () => {
    const app = await createTestApp(database.db);
    const google = await signIn(app, { provider: 'google', code: 'code-g' });
    const yandex = await signIn(app, { provider: 'yandex', code: 'code-y-same' });

    const googleMe = await app.inject({ method: 'GET', url: '/api/auth/me', cookies: { session: google.session } });
    const yandexMe = await app.inject({ method: 'GET', url: '/api/auth/me', cookies: { session: yandex.session } });

    // Ради этого адрес и стал идентичностью: учитель попадает в свою библиотеку любым путём.
    expect(yandexMe.json().uid).toBe(googleMe.json().uid);
    expect(yandexMe.json().providers).toEqual(['google', 'yandex']);
    expect(await countRows('users')).toBe(1);
    expect(await countRows('identities')).toBe(2);
  });

  it('повторный вход тем же провайдером находит тот же аккаунт', async () => {
    const app = await createTestApp(database.db);
    const first = await signIn(app, { code: 'code-g' });
    const firstMe = await app.inject({ method: 'GET', url: '/api/auth/me', cookies: { session: first.session } });

    const second = await signIn(app, { code: 'code-g2' });
    const secondMe = await app.inject({ method: 'GET', url: '/api/auth/me', cookies: { session: second.session } });

    expect(secondMe.json().uid).toBe(firstMe.json().uid);
    expect(await countRows('users')).toBe(1);
    expect(await countRows('identities')).toBe(1);
    expect(secondMe.json()).toMatchObject({ uid: firstMe.json().uid, providers: ['google'] });
  });

  it('меняет сессию при входе: подсунутая заранее cookie перестаёт работать', async () => {
    const app = await createTestApp(database.db);
    const first = await signIn(app, { code: 'code-g' });
    expect((await app.inject({ method: 'GET', url: '/api/auth/me', cookies: { session: first.session } })).statusCode)
      .toBe(200);

    // Вход при уже имеющейся cookie — ровно то, чем пользуется фиксация сессии.
    const second = await signIn(app, { code: 'code-g2', session: first.session });
    expect(second.session).not.toBe('');
    expect(second.session).not.toBe(first.session);
    expect(await countRows('sessions')).toBe(1);

    const withOld = await app.inject({ method: 'GET', url: '/api/auth/me', cookies: { session: first.session } });
    expect(withOld.statusCode).toBe(401);
    const withNew = await app.inject({ method: 'GET', url: '/api/auth/me', cookies: { session: second.session } });
    expect(withNew.statusCode).toBe(200);
  });
});

describe('состояние сессии', () => {
  it('без cookie отвечает 401 — это ожидаемый ответ при старте', async () => {
    const app = await createTestApp(database.db);
    const response = await app.inject({ method: 'GET', url: '/api/auth/me' });
    expect(response.statusCode).toBe(401);
    expect(response.json().error.code).toBe('unauthenticated');
  });

  it('с протухшей сессией отвечает 401 и убирает мёртвую запись', async () => {
    const app = await createTestApp(database.db);
    const user = await database.db.query<{ id: string }>(
      "insert into users (email, email_verified) values ('expired@example.com', true) returning id",
    );
    const token = 'протухший-токен';
    await database.db.query(
      'insert into sessions (token_hash, user_id, expires_at) values ($1, $2, $3)',
      [createHash('sha256').update(token, 'utf8').digest(), user.rows[0].id, new Date(Date.now() - 1000)],
    );

    const response = await app.inject({ method: 'GET', url: '/api/auth/me', cookies: { session: token } });
    expect(response.statusCode).toBe(401);
    expect(response.json().error.code).toBe('unauthenticated');
    expect(await countRows('sessions')).toBe(0);
  });

  it('с неизвестным токеном отвечает 401', async () => {
    const app = await createTestApp(database.db);
    const response = await app.inject({ method: 'GET', url: '/api/auth/me', cookies: { session: 'нет-такого' } });
    expect(response.statusCode).toBe(401);
  });
});

describe('выход', () => {
  it('снимает cookie и удаляет запись сессии', async () => {
    const app = await createTestApp(database.db);
    const { session } = await signIn(app);

    const response = await app.inject({
      method: 'POST',
      url: '/api/auth/logout',
      cookies: { session },
      headers: SAME_ORIGIN,
    });

    expect(response.statusCode).toBe(204);
    expect(response.body).toBe('');
    expect(cookieMap(response).get('session')?.value).toBe('');
    expect(await countRows('sessions')).toBe(0);
    expect((await app.inject({ method: 'GET', url: '/api/auth/me', cookies: { session } })).statusCode).toBe(401);
    // Аккаунт выход не трогает: местные данные учителя переживают выход и вход.
    expect(await countRows('users')).toBe(1);
  });

  it('идемпотентен: без cookie и с недействительной всё равно 204', async () => {
    const app = await createTestApp(database.db);
    const withoutCookie = await app.inject({ method: 'POST', url: '/api/auth/logout', headers: SAME_ORIGIN });
    expect(withoutCookie.statusCode).toBe(204);

    const withDeadCookie = await app.inject({
      method: 'POST',
      url: '/api/auth/logout',
      cookies: { session: 'нет-такого' },
      headers: SAME_ORIGIN,
    });
    expect(withDeadCookie.statusCode).toBe(204);
  });

  /**
   * Проверка происхождения стоит хуком приложения на всех изменяющих методах
   * (`server/requestOrigin.ts`), и возврат от провайдера обязан её пережить: это `GET`,
   * переход по адресу, который делает сам провайдер — ни `Origin` площадки, ни
   * `Sec-Fetch-Site: same-origin` у него нет и быть не может.
   */
  it('завершает вход возвратом провайдера без единого заголовка происхождения', async () => {
    const app = await createTestApp(database.db);
    const started = await startLogin(app);
    const response = await app.inject({
      method: 'GET',
      url: `/api/auth/google/callback?code=code-g&state=${encodeURIComponent(started.state)}`,
      cookies: started.cookies,
      // Заголовков происхождения нет намеренно: так этот запрос и приходит из браузера.
      headers: { 'sec-fetch-site': 'cross-site' },
    });

    expect(response.statusCode).toBe(302);
    expect(cookieMap(response).get('session')?.value).toBeTruthy();
    expect(await countRows('sessions')).toBe(1);
  });

  it('принимает выход по Sec-Fetch-Site и отвергает запрос с чужой страницы', async () => {
    const app = await createTestApp(database.db);
    const { session } = await signIn(app);

    const foreign = await app.inject({
      method: 'POST',
      url: '/api/auth/logout',
      cookies: { session },
      headers: { origin: 'https://evil.example' },
    });
    expect(foreign.statusCode).toBe(403);
    expect(foreign.json().error.code).toBe('forbidden-origin');
    expect(await countRows('sessions')).toBe(1);

    const own = await app.inject({
      method: 'POST',
      url: '/api/auth/logout',
      cookies: { session },
      headers: { 'sec-fetch-site': 'same-origin' },
    });
    expect(own.statusCode).toBe(204);
    expect(await countRows('sessions')).toBe(0);
  });
});

describe('ненастроенный провайдер', () => {
  it('отвечает отказом по контракту, а не внутренней ошибкой', async () => {
    // Реестр без единого настроенного провайдера — площадка, где завели только пароль.
    setOAuthProviders({ get: () => null });
    const app = await createTestApp(database.db);
    const response = await app.inject({ method: 'GET', url: '/api/auth/yandex' });

    // Не заведённый в окружении провайдер — предсказуемое состояние развёртывания:
    // способа входа здесь нет, повторять нечего, счётчик внутренних сбоев не двигается.
    expect(response.statusCode).toBe(400);
    expect(response.json().error.code).toBe('unknown-provider');
    expect(response.json().error.message).toContain('Яндекс ID');
    expect(cookieMap(response).has('oauth_state')).toBe(false);
  });

  it('без переменных окружения не падает, а называет их в журнале', async () => {
    // Настоящий реестр, собираемый по окружению: переменных провайдеров в тестах нет.
    setOAuthProviders(null);
    const logged: string[] = [];
    const app = await createTestApp(database.db, {
      logger: { level: 'warn', stream: { write: (line: string) => void logged.push(line) } },
    });

    const response = await app.inject({ method: 'GET', url: '/api/auth/google' });
    expect(response.statusCode).toBe(400);
    expect(response.json().error.code).toBe('unknown-provider');
    // Наружу имена переменных сервера не уходят — только в журнал администратору.
    expect(response.body).not.toContain('OAUTH_GOOGLE_CLIENT_ID');
    expect(logged.join('\n')).toContain('OAUTH_GOOGLE_CLIENT_ID');
    expect(logged.join('\n')).toContain('OAUTH_GOOGLE_CLIENT_SECRET');
  });

  it('поднимает провайдера по переменным окружения и ведёт на его страницу согласия', async () => {
    process.env.OAUTH_GOOGLE_CLIENT_ID = 'client-id-из-окружения';
    process.env.OAUTH_GOOGLE_CLIENT_SECRET = 'секрет-который-не-уходит-в-браузер';
    setOAuthProviders(null);
    try {
      const app = await createTestApp(database.db);
      const started = await startLogin(app);

      const location = new URL(started.response.headers.location as string);
      expect(location.origin + location.pathname).toBe('https://accounts.google.com/o/oauth2/v2/auth');
      expect(location.searchParams.get('client_id')).toBe('client-id-из-окружения');
      expect(location.searchParams.get('response_type')).toBe('code');
      expect(location.searchParams.get('code_challenge_method')).toBe('S256');
      expect(location.searchParams.get('state')).toBe(started.state);
      // Секрет приложения живёт только на сервере: в адресе согласия его нет.
      expect(started.response.headers.location).not.toContain('секрет-который-не-уходит-в-браузер');
    } finally {
      delete process.env.OAUTH_GOOGLE_CLIENT_ID;
      delete process.env.OAUTH_GOOGLE_CLIENT_SECRET;
    }
  });
});

/**
 * Вход паролем целиком: заведение аккаунта, подтверждение адреса, вход, восстановление.
 *
 * Письма собираются в память — не ради изоляции от сети (её в прогоне и так нет), а
 * потому, что ссылка из письма и есть единственный способ получить токен: наружу он не
 * уходит больше нигде, и тест ходит тем же путём, что учитель.
 */
describe('вход паролем', () => {
  const PASSWORD = 'сорок два кузнечика';
  const EMAIL = 'ivanova@example.com';

  async function appWithMail(): Promise<{ app: FastifyInstance; mail: ReturnType<typeof collectingMailer> }> {
    const mail = collectingMailer();
    return { app: await createTestApp(database.db, { mailer: mail }), mail };
  }

  function post(app: FastifyInstance, url: string, payload: unknown): Promise<LightMyRequestResponse> {
    return app.inject({ method: 'POST', url, payload: payload as object, headers: SAME_ORIGIN });
  }

  /** Токен из последнего письма: он приходит только в ссылке и больше нигде. */
  function tokenFrom(mail: ReturnType<typeof collectingMailer>, email = EMAIL): string {
    return decodeURIComponent((mail.linkTo(email) ?? '').split('#reset=')[1] ?? '');
  }

  /** Заведение аккаунта целиком: адрес, письмо, пароль по ссылке. Возвращает сессию. */
  async function register(
    app: FastifyInstance,
    mail: ReturnType<typeof collectingMailer>,
    email = EMAIL,
    password = PASSWORD,
  ): Promise<string> {
    await post(app, '/api/auth/send-link', { email });
    const done = await post(app, '/api/auth/reset', { token: tokenFrom(mail, email), password });
    return cookieMap(done).get('session')?.value ?? '';
  }

  it('заводит аккаунт по адресу, а пароль задаётся по ссылке из письма', async () => {
    const { app, mail } = await appWithMail();

    await post(app, '/api/auth/send-link', { email: EMAIL });
    expect(mail.lastTo(EMAIL)?.subject).toBe('MathPlatform · Стереометрия: задайте пароль');
    // Пока по ссылке не перешли, аккаунт есть, но войти им нельзя ничем.
    expect((await post(app, '/api/auth/login', { email: EMAIL, password: PASSWORD })).statusCode).toBe(401);

    const done = await post(app, '/api/auth/reset', { token: tokenFrom(mail), password: PASSWORD });
    expect(done.statusCode).toBe(204);

    const session = cookieMap(done).get('session')?.value ?? '';
    const me = await app.inject({ method: 'GET', url: '/api/auth/me', cookies: { session } });
    expect(me.json()).toEqual({
      uid: expect.any(String),
      email: EMAIL,
      emailVerified: true,
      hasPassword: true,
      providers: [],
    });
  });

  it('на занятый адрес отвечает так же, второго аккаунта не заводит и пароль не трогает', async () => {
    const { app, mail } = await appWithMail();
    await register(app, mail);

    const second = await post(app, '/api/auth/send-link', { email: EMAIL });
    // Ответ неотличим от того, что получает новый адрес: иначе форма показывает, есть ли
    // здесь такой аккаунт. Разница только в теме письма, которое видит владелец ящика.
    expect(second.statusCode).toBe(204);
    expect(mail.lastTo(EMAIL)?.subject).toBe('MathPlatform · Стереометрия: восстановление доступа');
    expect(await countRows('users')).toBe(1);
    // Пока по новой ссылке не перешли, прежний пароль работает.
    expect((await post(app, '/api/auth/login', { email: EMAIL, password: PASSWORD })).statusCode).toBe(204);
  });

  it('неверный пароль и несуществующий адрес отвечают одинаково', async () => {
    const { app, mail } = await appWithMail();
    await register(app, mail);

    const wrongPassword = await post(app, '/api/auth/login', { email: EMAIL, password: 'не тот пароль совсем' });
    const noAccount = await post(app, '/api/auth/login', { email: 'никого@example.com', password: PASSWORD });

    expect(wrongPassword.statusCode).toBe(401);
    expect(noAccount.statusCode).toBe(401);
    expect(wrongPassword.json()).toEqual(noAccount.json());
  });

  it('отвергает кривой адрес до всякой отправки, а короткий пароль — при задании', async () => {
    const { app, mail } = await appWithMail();

    expect((await post(app, '/api/auth/send-link', { email: 'не адрес' })).json().error.code).toBe('bad-email');
    expect(mail.letters).toHaveLength(0);
    expect(await countRows('users')).toBe(0);

    await post(app, '/api/auth/send-link', { email: EMAIL });
    const token = tokenFrom(mail);
    expect((await post(app, '/api/auth/reset', { token, password: 'короткий' })).json().error.code)
      .toBe('weak-password');
    // Ссылка не сгорела от неудачной попытки: пароль проверяется до гашения токена.
    expect((await post(app, '/api/auth/reset', { token, password: PASSWORD })).statusCode).toBe(204);
  });

  it('восстановление: письмо, новый пароль и смерть всех прежних сессий', async () => {
    const { app, mail } = await appWithMail();
    const oldSession = await register(app, mail);

    await post(app, '/api/auth/send-link', { email: EMAIL });
    expect(mail.lastTo(EMAIL)?.subject).toBe('MathPlatform · Стереометрия: восстановление доступа');
    const token = tokenFrom(mail);

    const reset = await post(app, '/api/auth/reset', { token, password: 'новый длинный пароль' });
    expect(reset.statusCode).toBe(204);

    // Прежняя сессия мертва: восстанавливают пароль как раз тогда, когда в аккаунт вошёл чужой.
    expect((await app.inject({ method: 'GET', url: '/api/auth/me', cookies: { session: oldSession } })).statusCode)
      .toBe(401);
    // Новая выдана сразу, повторный вход не нужен.
    expect(cookieMap(reset).get('session')?.value).toBeTruthy();
    expect((await post(app, '/api/auth/login', { email: EMAIL, password: 'новый длинный пароль' })).statusCode).toBe(204);
    expect((await post(app, '/api/auth/login', { email: EMAIL, password: PASSWORD })).statusCode).toBe(401);
  });

  it('незнакомому адресу заводит аккаунт и шлёт ту же ссылку — снаружи отличий нет', async () => {
    const { app, mail } = await appWithMail();
    const response = await post(app, '/api/auth/send-link', { email: 'никого@example.com' });
    expect(response.statusCode).toBe(204);
    expect(mail.lastTo('никого@example.com')?.subject).toBe('MathPlatform · Стереометрия: задайте пароль');
    // Войти этим аккаунтом нельзя, пока по ссылке не перешли: пароля у него нет.
    expect((await post(app, '/api/auth/login', { email: 'никого@example.com', password: PASSWORD })).statusCode)
      .toBe(401);
  });

  it('ссылка восстановления одноразовая', async () => {
    const { app, mail } = await appWithMail();
    await register(app, mail);
    await post(app, '/api/auth/send-link', { email: EMAIL });
    const token = tokenFrom(mail);

    expect((await post(app, '/api/auth/reset', { token, password: 'первый новый пароль' })).statusCode).toBe(204);
    expect((await post(app, '/api/auth/reset', { token, password: 'второй новый пароль' })).json().error.code)
      .toBe('reset-token');
  });

  it('смена пароля изнутри сессии требует прежнего', async () => {
    const { app, mail } = await appWithMail();
    const session = await register(app, mail);

    const wrong = await app.inject({
      method: 'POST',
      url: '/api/auth/password',
      payload: { current: 'не тот пароль совсем', next: 'какой-то новый пароль' },
      headers: SAME_ORIGIN,
      cookies: { session },
    });
    expect(wrong.statusCode).toBe(403);

    const right = await app.inject({
      method: 'POST',
      url: '/api/auth/password',
      payload: { current: PASSWORD, next: 'какой-то новый пароль' },
      headers: SAME_ORIGIN,
      cookies: { session },
    });
    expect(right.statusCode).toBe(204);
    // Работа не прерывается: взамен сразу выдана новая cookie. А прежний токен мёртв —
    // пароль меняют как раз тогда, когда сессия утекла на чужой компьютер.
    const renewed = cookieMap(right).get('session')?.value ?? '';
    expect(renewed).not.toBe(session);
    expect((await app.inject({ method: 'GET', url: '/api/auth/me', cookies: { session: renewed } })).statusCode)
      .toBe(200);
    expect((await app.inject({ method: 'GET', url: '/api/auth/me', cookies: { session } })).statusCode).toBe(401);
  });
});

describe('пароль и провайдеры вместе', () => {
  const PASSWORD = 'сорок два кузнечика';

  /** Аккаунт с подтверждённым адресом и паролем: адрес, письмо, пароль по ссылке. */
  async function registerWithLetter(
    app: FastifyInstance,
    mail: ReturnType<typeof collectingMailer>,
    email: string,
    password: string,
  ): Promise<void> {
    await app.inject({ method: 'POST', url: '/api/auth/send-link', headers: SAME_ORIGIN, payload: { email } });
    const token = decodeURIComponent((mail.linkTo(email) ?? '').split('#reset=')[1] ?? '');
    await app.inject({
      method: 'POST', url: '/api/auth/reset', headers: SAME_ORIGIN, payload: { token, password },
    });
  }

  it('вход провайдером приводит в аккаунт с тем же подтверждённым адресом', async () => {
    const mail = collectingMailer();
    const app = await createTestApp(database.db, { mailer: mail });

    await registerWithLetter(app, mail, TEACHER_EMAIL, PASSWORD);

    const google = await signIn(app, { code: 'code-g' });
    const me = await app.inject({ method: 'GET', url: '/api/auth/me', cookies: { session: google.session } });

    expect(await countRows('users')).toBe(1);
    expect(me.json()).toMatchObject({ email: TEACHER_EMAIL, hasPassword: true, providers: ['google'] });
  });

  it('адрес забирает тот, кто доказал владение: пароль на неподтверждённом адресе обнуляется', async () => {
    const mail = collectingMailer();
    const app = await createTestApp(database.db, { mailer: mail });

    // Кто-то завёл аккаунт на чужой адрес — и дальше письма не видел, а значит пароля
    // задать не смог: запись висит без единого способа войти.
    await app.inject({
      method: 'POST', url: '/api/auth/send-link', headers: SAME_ORIGIN, payload: { email: TEACHER_EMAIL },
    });

    // Настоящая владелица входит через Google, который адрес проверил.
    const google = await signIn(app, { code: 'code-g' });
    const me = await app.inject({ method: 'GET', url: '/api/auth/me', cookies: { session: google.session } });

    expect(await countRows('users')).toBe(1);
    expect(me.json()).toMatchObject({ email: TEACHER_EMAIL, emailVerified: true, hasPassword: false });
    // Чужой пароль перестал существовать вместе с попыткой занять адрес.
    const login = await app.inject({
      method: 'POST', url: '/api/auth/login', headers: SAME_ORIGIN,
      payload: { email: TEACHER_EMAIL, password: PASSWORD },
    });
    expect(login.statusCode).toBe(401);
  });

  it('провайдер с неподтверждённым адресом не входит в чужой аккаунт', async () => {
    const mail = collectingMailer();
    const app = await createTestApp(database.db, { mailer: mail });

    await registerWithLetter(app, mail, TEACHER_EMAIL, PASSWORD);

    // Google не поручился за адрес — значит и слить его с чужим аккаунтом нельзя.
    const attempt = await signIn(app, { code: 'code-unverified' });
    expect(attempt.session).toBe('');
    expect(attempt.response.headers.location).toBe('/stereometry/?auth=failed');
    expect(await countRows('users')).toBe(1);
    expect(await countRows('identities')).toBe(0);
  });
});

/**
 * Продление cookie сессии не должно спорить с её сменой.
 *
 * Хук `onSend` досылает продлённую cookie, если сессия давно не обновлялась. Обработчик,
 * который в том же запросе выдал новую сессию, обязан эту метку снять: иначе в ответе
 * оказываются два `Set-Cookie`, и браузер применяет последний — с токеном, только что
 * удалённым из базы.
 */
describe('продление cookie и смена сессии', () => {
  const PASSWORD = 'сорок два кузнечика';
  const EMAIL = 'renewal@example.com';

  /** Состаривает сессию: продление срабатывает, когда до конца срока больше суток. */
  async function ageSession(session: string): Promise<void> {
    const { createHash } = await import('node:crypto');
    await database.db.query(
      'update sessions set expires_at = $2 where token_hash = $1',
      [createHash('sha256').update(session, 'utf8').digest(), new Date(Date.now() + 20 * 24 * 60 * 60 * 1000)],
    );
  }

  it('после смены пароля отдаёт ровно одну cookie, и она рабочая', async () => {
    const mail = collectingMailer();
    const app = await createTestApp(database.db, { mailer: mail });

    await app.inject({ method: 'POST', url: '/api/auth/send-link', headers: SAME_ORIGIN, payload: { email: EMAIL } });
    const token = decodeURIComponent((mail.linkTo(EMAIL) ?? '').split('#reset=')[1] ?? '');
    const started = await app.inject({
      method: 'POST', url: '/api/auth/reset', headers: SAME_ORIGIN, payload: { token, password: PASSWORD },
    });
    const session = cookieMap(started).get('session')?.value ?? '';
    await ageSession(session);

    const changed = await app.inject({
      method: 'POST',
      url: '/api/auth/password',
      headers: SAME_ORIGIN,
      cookies: { session },
      payload: { current: PASSWORD, next: 'ещё один длинный пароль' },
    });

    const issued = (changed.cookies as unknown as { name: string; value: string }[])
      .filter((cookie) => cookie.name === 'session');
    expect(issued).toHaveLength(1);
    expect((await app.inject({ method: 'GET', url: '/api/auth/me', cookies: { session: issued[0].value } })).statusCode)
      .toBe(200);
  });

  it('выход не возвращает продлённую cookie мёртвой сессии', async () => {
    const mail = collectingMailer();
    const app = await createTestApp(database.db, { mailer: mail });

    await app.inject({ method: 'POST', url: '/api/auth/send-link', headers: SAME_ORIGIN, payload: { email: EMAIL } });
    const token = decodeURIComponent((mail.linkTo(EMAIL) ?? '').split('#reset=')[1] ?? '');
    const started = await app.inject({
      method: 'POST', url: '/api/auth/reset', headers: SAME_ORIGIN, payload: { token, password: PASSWORD },
    });
    const session = cookieMap(started).get('session')?.value ?? '';
    await ageSession(session);

    const out = await app.inject({ method: 'POST', url: '/api/auth/logout', headers: SAME_ORIGIN, cookies: { session } });
    expect(out.statusCode).toBe(204);
    expect((await app.inject({ method: 'GET', url: '/api/auth/me', cookies: { session } })).statusCode).toBe(401);
    for (const cookie of out.cookies as unknown as { name: string; value: string }[]) {
      if (cookie.name === 'session') expect(cookie.value).toBe('');
    }
  });
});

/**
 * Пределы частоты на входе: два разных, и каждый закрывает то, чего не закрывает другой.
 */
describe('пределы попыток входа', () => {
  it('перебор одного аккаунта режется, а сосед по общей сети продолжает работать', async () => {
    const app = await createTestApp(database.db);
    const attempt = (email: string): Promise<LightMyRequestResponse> => app.inject({
      method: 'POST', url: '/api/auth/login', headers: SAME_ORIGIN,
      payload: { email, password: 'какой-то неверный пароль' },
    });

    const codes: number[] = [];
    for (let i = 0; i < 12; i += 1) codes.push((await attempt('one@example.com')).statusCode);
    expect(codes.slice(0, 10).every((code) => code === 401)).toBe(true);
    expect(codes.slice(10)).toEqual([429, 429]);

    // Тот же адрес запроса, другой аккаунт: за школьным NAT сидит целый кабинет, и промахи
    // одного учителя не должны закрывать вход остальным.
    expect((await attempt('two@example.com')).statusCode).toBe(401);
  });

  it('общий потолок по адресу запроса останавливает перебор по списку чужих адресов', async () => {
    const app = await createTestApp(database.db);
    const codes: number[] = [];
    // Каждый раз новый адрес — пер-аккаунтный предел такой перебор не видит по построению.
    // Проверяется на `/forgot`: он под тем же потолком, но не считает `scrypt`, поэтому
    // шесть десятков обращений укладываются в обычный тест, а не в минуту ожидания.
    for (let i = 0; i < 62; i += 1) {
      const response = await app.inject({
        method: 'POST', url: '/api/auth/send-link', headers: SAME_ORIGIN,
        payload: { email: `teacher-${i}@example.com` },
      });
      codes.push(response.statusCode);
    }
    expect(codes.slice(0, 60).every((code) => code === 204)).toBe(true);
    expect(codes.slice(60)).toEqual([429, 429]);
  });
});

/**
 * Добавление способа входа изнутри сессии.
 *
 * Без этого пути учитель, чей провайдер не подтверждает адрес, терял кнопку провайдера
 * навсегда: адрес занят его же аккаунтом, привязки нет, слияние по неподтверждённому
 * адресу запрещено — и каждая попытка кончалась бы «войти этим способом не получилось».
 */
describe('привязка провайдера к своему аккаунту', () => {
  const PASSWORD = 'сорок два кузнечика';

  it('вход провайдером при открытой сессии добавляет способ входа, а не заводит второй аккаунт', async () => {
    const mail = collectingMailer();
    const app = await createTestApp(database.db, { mailer: mail });

    // Аккаунт заведён паролем на адрес, за который Google не поручается.
    await app.inject({
      method: 'POST', url: '/api/auth/send-link', headers: SAME_ORIGIN, payload: { email: TEACHER_EMAIL },
    });
    const token = decodeURIComponent((mail.linkTo(TEACHER_EMAIL) ?? '').split('#reset=')[1] ?? '');
    const started = await app.inject({
      method: 'POST', url: '/api/auth/reset', headers: SAME_ORIGIN, payload: { token, password: PASSWORD },
    });
    const session = cookieMap(started).get('session')?.value ?? '';

    // «Через Google» изнутри открытой сессии, провайдер адрес не подтверждает.
    const linked = await signIn(app, { code: 'code-unverified', session });
    const me = await app.inject({ method: 'GET', url: '/api/auth/me', cookies: { session: linked.session } });

    expect(await countRows('users')).toBe(1);
    expect(me.json()).toMatchObject({ email: TEACHER_EMAIL, hasPassword: true, providers: ['google'] });

    // И теперь этим провайдером можно входить обычным порядком, уже без сессии.
    const again = await signIn(app, { code: 'code-unverified-again' });
    const meAgain = await app.inject({ method: 'GET', url: '/api/auth/me', cookies: { session: again.session } });
    expect(meAgain.json().uid).toBe(me.json().uid);
    expect(await countRows('users')).toBe(1);
  });
});

/**
 * Общий потолок не должен задевать то, что не является перебором.
 *
 * `/me` клиент запрашивает при каждом открытии страницы, `/logout` — при каждом выходе.
 * Класс за школьным NAT исчерпал бы счётчик за перемену, и учитель увидел бы «не удалось
 * проверить вход» при живой сессии.
 */
describe('область общего потолка', () => {
  it('проверка входа не тратит счётчик перебора и не отказывает', async () => {
    const app = await createTestApp(database.db);
    const codes: number[] = [];
    for (let i = 0; i < 70; i += 1) {
      codes.push((await app.inject({ method: 'GET', url: '/api/auth/me' })).statusCode);
    }
    // Все семьдесят — обычное «не вошёл», ни одного отказа по частоте.
    expect(codes.every((code) => code === 401)).toBe(true);

    // И счётчик перебора при этом остался нетронутым.
    const link = await app.inject({
      method: 'POST', url: '/api/auth/send-link', headers: SAME_ORIGIN, payload: { email: 'after@example.com' },
    });
    expect(link.statusCode).toBe(204);
  });
});

/**
 * Отвязка способа входа — единственная защита от необратимости привязки.
 */
describe('отвязка провайдера', () => {
  const PASSWORD = 'сорок два кузнечика';

  /** Аккаунт с паролем и привязанным Google. */
  async function accountWithBoth(): Promise<{ app: FastifyInstance; session: string }> {
    const mail = collectingMailer();
    const app = await createTestApp(database.db, { mailer: mail });
    await app.inject({
      method: 'POST', url: '/api/auth/send-link', headers: SAME_ORIGIN, payload: { email: TEACHER_EMAIL },
    });
    const token = decodeURIComponent((mail.linkTo(TEACHER_EMAIL) ?? '').split('#reset=')[1] ?? '');
    const started = await app.inject({
      method: 'POST', url: '/api/auth/reset', headers: SAME_ORIGIN, payload: { token, password: PASSWORD },
    });
    const withPassword = cookieMap(started).get('session')?.value ?? '';
    const linked = await signIn(app, { code: 'code-g', session: withPassword });
    return { app, session: linked.session };
  }

  it('отвязывает провайдера, оставляя пароль рабочим', async () => {
    const { app, session } = await accountWithBoth();

    const removed = await app.inject({
      method: 'DELETE', url: '/api/auth/google', headers: SAME_ORIGIN, cookies: { session },
    });
    expect(removed.statusCode).toBe(204);

    const me = await app.inject({ method: 'GET', url: '/api/auth/me', cookies: { session } });
    expect(me.json().providers).toEqual([]);
    expect(await countRows('identities')).toBe(0);

    // Вход паролем цел, а вход через Google заводит уже отдельный аккаунт.
    const entered = await app.inject({
      method: 'POST', url: '/api/auth/login', headers: SAME_ORIGIN,
      payload: { email: TEACHER_EMAIL, password: PASSWORD },
    });
    expect(entered.statusCode).toBe(204);
  });

  it('не отдаёт последний способ войти', async () => {
    const app = await createTestApp(database.db);
    // Аккаунт заведён провайдером: пароля нет, привязка одна.
    const google = await signIn(app, { code: 'code-g' });

    const refused = await app.inject({
      method: 'DELETE', url: '/api/auth/google', headers: SAME_ORIGIN, cookies: { session: google.session },
    });
    expect(refused.statusCode).toBe(409);
    expect(refused.json().error.code).toBe('last-way-in');
    expect(await countRows('identities')).toBe(1);
  });
});

/**
 * Потолок нельзя обойти, написав тот же путь иначе.
 *
 * Роутер декодирует адрес при подборе маршрута, а сырой `request.url` остаётся с
 * процентными кодами: сравнение текстом пропускало бы `/api/auth/%6Cogin` мимо счётчика,
 * хотя обработчик входа при этом отрабатывает и считает `scrypt`.
 */
describe('потолок и написание пути', () => {
  it('кодированный путь считается тем же маршрутом', async () => {
    const app = await createTestApp(database.db);
    const codes: number[] = [];
    for (let i = 0; i < 62; i += 1) {
      const response = await app.inject({
        method: 'POST',
        // `%73` — это `s`: для роутера тот же `send-link`, для строкового сравнения — другой
        // путь. Проверяется на нём, а не на входе, чтобы шесть десятков обращений не считали
        // столько же `scrypt` и уложились в обычный тест.
        url: '/api/auth/%73end-link',
        headers: SAME_ORIGIN,
        payload: { email: `teacher-${i}@example.com` },
      });
      codes.push(response.statusCode);
    }
    expect(codes.slice(-2)).toEqual([429, 429]);
  });
});

/**
 * Два аккаунта одного провайдера у одного человека — рабочий и личный. Отвязка снимает
 * обе записи разом, поэтому считать их как два способа входа нельзя.
 */
describe('отвязка при двух записях одного провайдера', () => {
  it('не оставляет аккаунт без единого способа войти', async () => {
    const app = await createTestApp(database.db);
    const first = await signIn(app, { code: 'code-g' });
    // Второй google-аккаунт того же человека, привязанный изнутри сессии. Возврат от
    // провайдера всегда меняет сессию, поэтому дальше работает уже новая cookie.
    const second = await signIn(app, { code: 'code-second-google', session: first.session });

    const me = await app.inject({ method: 'GET', url: '/api/auth/me', cookies: { session: second.session } });
    expect(me.json().providers).toEqual(['google', 'google']);
    expect(me.json().hasPassword).toBe(false);

    const refused = await app.inject({
      method: 'DELETE', url: '/api/auth/google', headers: SAME_ORIGIN, cookies: { session: second.session },
    });
    expect(refused.statusCode).toBe(409);
    expect(await countRows('identities')).toBe(2);
  });
});
