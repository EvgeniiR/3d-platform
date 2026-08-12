import { createHash } from 'node:crypto';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import type { FastifyInstance, LightMyRequestResponse } from 'fastify';

import {
  setOAuthProviders,
  type OAuthProvider,
  type ProviderName,
  type ProviderProfile,
} from '../auth/oauthProviders';
import { createTestApp, useTestDatabase } from '../testing/harness';

/**
 * Вход целиком, без единого обращения в сеть.
 *
 * В реестр провайдеров подставлен поддельный: он раздаёт профиль по коду и, как настоящий,
 * отказывается обменивать код второй раз. Всё остальное — маршруты, cookie, база — здесь
 * настоящее, поэтому проверяется именно то, что делает наш сервер вокруг ответа провайдера:
 * сверка `state`, PKCE, ротация сессии и то, что аккаунты не склеиваются по почте.
 */

const database = useTestDatabase();

const GOOGLE_TEACHER: ProviderProfile = {
  providerUserId: 'google-1',
  displayName: 'Мария Ивановна',
  email: 'teacher@example.com',
  photoUrl: 'https://example.test/google-1.png',
};

/** Тот же адрес почты, что у Google, но другой провайдер — это другой человек, пока не доказано обратное. */
const YANDEX_TEACHER: ProviderProfile = {
  providerUserId: 'yandex-1',
  displayName: 'Мария И.',
  email: 'teacher@example.com',
  photoUrl: 'https://example.test/yandex-1.png',
};

/** Тот же аккаунт Google, но профиль у провайдера с тех пор изменился. */
const GOOGLE_TEACHER_RENAMED: ProviderProfile = {
  providerUserId: 'google-1',
  displayName: 'Мария Ивановна Петрова',
  email: 'maria@example.com',
  photoUrl: 'https://example.test/google-1-new.png',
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
    google: fakeProvider('google', { 'code-g': GOOGLE_TEACHER, 'code-g2': GOOGLE_TEACHER_RENAMED }),
    // VK намеренно не настроен: на нём проверяется ветка «провайдер не заведён».
    vk: null,
    yandex: fakeProvider('yandex', { 'code-y': YANDEX_TEACHER }),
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
    expect(response.headers.location).toBe('/');
    expect(session).not.toBe('');
    expect(await countRows('users')).toBe(1);
    expect(await countRows('identities')).toBe(1);
    expect(await countRows('sessions')).toBe(1);

    const me = await app.inject({ method: 'GET', url: '/api/auth/me', cookies: { session } });
    expect(me.statusCode).toBe(200);
    expect(me.json()).toEqual({
      uid: expect.any(String),
      email: 'teacher@example.com',
      displayName: 'Мария Ивановна',
      photoURL: 'https://example.test/google-1.png',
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
    expect(response.headers.location).toBe('/?auth=failed');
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
    expect(response.headers.location).toBe('/?auth=failed');
    expect(await countRows('sessions')).toBe(0);
  });

  it('отвергает state, для которого нет cookie: истёкшая или чужая ссылка', async () => {
    const app = await createTestApp(database.db);
    const response = await app.inject({
      method: 'GET',
      url: '/api/auth/google/callback?code=code-g&state=что-угодно',
    });
    expect(response.headers.location).toBe('/?auth=failed');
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
    expect(first.headers.location).toBe('/');

    // Тот же адрес и те же cookie ещё раз: провайдер отказывает в повторном обмене,
    // и второй сессии не появляется.
    const replay = await app.inject({ method: 'GET', url, cookies: started.cookies });
    expect(replay.statusCode).toBe(302);
    expect(replay.headers.location).toBe('/?auth=failed');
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
    expect(response.headers.location).toBe('/?auth=cancelled');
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
    expect(response.headers.location).toBe('/?auth=failed');
    expect(await countRows('sessions')).toBe(0);
  });

  it('не создаёт сессию, когда обмен кода не удался', async () => {
    const app = await createTestApp(database.db);
    const { response, session } = await signIn(app, { code: 'code-которого-нет' });
    expect(response.headers.location).toBe('/?auth=failed');
    expect(session).toBe('');
    expect(await countRows('users')).toBe(0);
  });
});

describe('аккаунты', () => {
  it('не связывает аккаунты по адресу почты: два провайдера — два аккаунта', async () => {
    const app = await createTestApp(database.db);
    const google = await signIn(app, { provider: 'google', code: 'code-g' });
    const yandex = await signIn(app, { provider: 'yandex', code: 'code-y' });

    const googleMe = await app.inject({ method: 'GET', url: '/api/auth/me', cookies: { session: google.session } });
    const yandexMe = await app.inject({ method: 'GET', url: '/api/auth/me', cookies: { session: yandex.session } });

    expect(googleMe.json().email).toBe(yandexMe.json().email);
    expect(googleMe.json().uid).not.toBe(yandexMe.json().uid);
    expect(await countRows('users')).toBe(2);
    expect(await countRows('identities')).toBe(2);
  });

  it('повторный вход тем же провайдером находит тот же аккаунт и обновляет профиль', async () => {
    const app = await createTestApp(database.db);
    const first = await signIn(app, { code: 'code-g' });
    const firstMe = await app.inject({ method: 'GET', url: '/api/auth/me', cookies: { session: first.session } });

    const second = await signIn(app, { code: 'code-g2' });
    const secondMe = await app.inject({ method: 'GET', url: '/api/auth/me', cookies: { session: second.session } });

    expect(secondMe.json().uid).toBe(firstMe.json().uid);
    expect(await countRows('users')).toBe(1);
    expect(await countRows('identities')).toBe(1);
    // Имя и почта у провайдера изменились — показываем свежие.
    expect(secondMe.json()).toMatchObject({
      displayName: 'Мария Ивановна Петрова',
      email: 'maria@example.com',
      photoURL: 'https://example.test/google-1-new.png',
    });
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
    const user = await database.db.query<{ id: string }>('insert into users default values returning id');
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
    const app = await createTestApp(database.db);
    const response = await app.inject({ method: 'GET', url: '/api/auth/vk' });

    // Не заведённый в окружении провайдер — предсказуемое состояние развёртывания:
    // способа входа здесь нет, повторять нечего, счётчик внутренних сбоев не двигается.
    expect(response.statusCode).toBe(400);
    expect(response.json().error.code).toBe('unknown-provider');
    expect(response.json().error.message).toContain('VK ID');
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
