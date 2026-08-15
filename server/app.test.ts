import { describe, expect, it } from 'vitest';

import { ApiError, INTERNAL_ERROR_MESSAGE } from './errors';
import { DOCUMENT_READS_PER_MINUTE, DOCUMENT_WRITES_PER_MINUTE } from './rateLimit';
import { TEST_CONFIG, createTestApp, useTestDatabase } from './testing/harness';

type InjectMethod = 'GET' | 'POST' | 'PUT' | 'DELETE';

const database = useTestDatabase();

/** Заголовок, который на изменяющем запросе проставляет сам браузер. См. `./requestOrigin.ts`. */
const SAME_ORIGIN = { origin: TEST_CONFIG.publicOrigin };

/** Все изменяющие маршруты контракта: правило происхождения обязано покрывать каждый. */
const MUTATING_ROUTES: [InjectMethod, string][] = [
  ['PUT', '/api/scenes/scene_1'],
  ['DELETE', '/api/scenes/scene_1'],
  ['PUT', '/api/draft'],
  ['POST', '/api/shares'],
  ['POST', '/api/auth/logout'],
];

describe('приложение', () => {
  it('отвечает на проверку живости и подтверждает связь с базой', async () => {
    const app = await createTestApp(database.db);
    const response = await app.inject({ method: 'GET', url: '/api/health' });
    expect(response.statusCode).toBe(200);
    expect(response.json()).toEqual({ status: 'ok' });
    expect(response.headers['content-type']).toContain('application/json');
  });

  it('отдаёт неизвестный путь под /api как JSON, а не как разметку', async () => {
    const app = await createTestApp(database.db);
    const response = await app.inject({ method: 'GET', url: '/api/nothing-here' });
    expect(response.statusCode).toBe(404);
    expect(response.headers['content-type']).toContain('application/json');
    expect(response.json()).toEqual({ error: { code: 'not-found', message: expect.any(String) } });
  });

  /**
   * Клиент этих ответов не получает — он шлёт то, что описано в контракте. Получает их
   * тот, кто клиента пишет, и разница между «опечатался в адресе» и «перепутал метод»
   * экономит ему полчаса. Заодно проверяется, что текст про ссылку на снимок не отдаётся
   * на адреса, к публикациям отношения не имеющие.
   */
  it('отличает неизвестный адрес от неверного метода на известном', async () => {
    const app = await createTestApp(database.db);

    const unknown = await app.inject({ method: 'GET', url: '/api/nothing-here' });
    expect(unknown.json().error.message).not.toContain('ссылк');

    for (const [method, url] of [
      ['DELETE', '/api/shares/kZ3rQ1pXbN7fH2sV'],
      ['POST', '/api/scenes'],
      ['DELETE', '/api/draft'],
    ] as [InjectMethod, string][]) {
      const response = await app.inject({ method, url, headers: SAME_ORIGIN });
      expect([url, response.statusCode]).toEqual([url, 405]);
      expect([url, response.json().error.code]).toEqual([url, 'method-not-allowed']);
      expect([url, response.headers.allow]).toEqual([url, expect.stringContaining('GET')]);
    }
  });

  it('объявляет все маршруты контракта и ни одного не оставляет заготовкой', async () => {
    const app = await createTestApp(database.db);
    const routes: [InjectMethod, string][] = [
      ['GET', '/api/auth/google'],
      ['GET', '/api/auth/google/callback'],
      ['POST', '/api/auth/logout'],
      ['GET', '/api/auth/me'],
      ['GET', '/api/scenes'],
      ['PUT', '/api/scenes/scene_1'],
      ['DELETE', '/api/scenes/scene_1'],
      ['GET', '/api/draft'],
      ['PUT', '/api/draft'],
      ['POST', '/api/shares'],
      ['GET', '/api/shares'],
      ['GET', '/api/shares/kZ3rQ1pXbN7fH2sV'],
    ];
    for (const [method, url] of routes) {
      const response = await app.inject({ method, url });
      // Маршрут зарегистрирован: неизвестный путь под /api даёт 404 `not-found`
      // (см. соседний тест), а `not-implemented` остался бы от заготовки каркаса.
      expect([url, response.statusCode]).not.toEqual([url, 501]);
      const code = response.statusCode === 204 ? null : response.json().error?.code ?? null;
      expect([url, code]).not.toEqual([url, 'not-implemented']);
      // `not-found` здесь не признак незарегистрированного маршрута: у публичного чтения
      // снимка это законный ответ о самом снимке. Для остальных путей он означал бы, что
      // запрос провалился в обработчик неизвестного пути.
      if (!url.startsWith('/api/shares/')) {
        expect([url, code]).not.toEqual([url, 'not-found']);
      }
    }
  });

  /**
   * Инвариант уровня приложения, а не отдельной области: маршрут, забывший спросить
   * сессию, — это чужая библиотека, отданная анониму. Проверяются только GET: у PUT и
   * POST разбор тела и проверка происхождения срабатывают раньше сессии, и код ответа
   * там законно другой.
   */
  it('не отдаёт данные аккаунта без сессии', async () => {
    const app = await createTestApp(database.db);
    for (const url of ['/api/scenes', '/api/draft', '/api/shares', '/api/auth/me']) {
      const response = await app.inject({ method: 'GET', url });
      expect([url, response.statusCode]).toEqual([url, 401]);
      expect([url, response.json().error.code]).toEqual([url, 'unauthenticated']);
    }
  });

  it('отдаёт брошенную ApiError в общей форме тела', async () => {
    const app = await createTestApp(database.db);
    app.get('/api/test-conflict', async () => {
      throw new ApiError(409, 'conflict', 'Сцена изменена на другом устройстве.', {
        current: { seq: 133, deleted: false, document: null },
      });
    });
    const response = await app.inject({ method: 'GET', url: '/api/test-conflict' });
    expect(response.statusCode).toBe(409);
    expect(response.json()).toEqual({
      error: { code: 'conflict', message: 'Сцена изменена на другом устройстве.' },
      current: { seq: 133, deleted: false, document: null },
    });
  });

  it('не выпускает наружу подробности внутреннего сбоя, но пишет их в журнал', async () => {
    const logged: string[] = [];
    const app = await createTestApp(database.db, {
      logger: { level: 'error', stream: { write: (line: string) => void logged.push(line) } },
    });
    app.get('/api/test-broken', async () => {
      throw new Error('пароль базы qwerty, таблица sessions');
    });

    const response = await app.inject({ method: 'GET', url: '/api/test-broken' });
    expect(response.statusCode).toBe(500);
    expect(response.json()).toEqual({ error: { code: 'internal', message: INTERNAL_ERROR_MESSAGE } });
    expect(response.body).not.toContain('qwerty');
    expect(logged.join('\n')).toContain('qwerty');
  });

  /**
   * Заголовок происхождения в этих трёх запросах не украшение: проверка стоит на
   * `onRequest`, то есть **до** разбора тела, и запрос без него до разбора не доходит вовсе.
   * Настоящий браузер этот заголовок шлёт всегда, поэтому запрос без него — не «повреждённое
   * тело со своей страницы», а чужой запрос, и код у него другой по построению.
   */
  it('превращает повреждённый JSON в ошибку контракта, а не в сбой сервера', async () => {
    const app = await createTestApp(database.db);
    const response = await app.inject({
      method: 'PUT',
      url: '/api/draft',
      headers: { ...SAME_ORIGIN, 'content-type': 'application/json' },
      payload: '{"documentId": ',
    });
    expect(response.statusCode).toBe(400);
    expect(response.json().error.code).toBe('invalid-json');
  });

  it('отвергает тело не в JSON кодом контракта, а не родным для Fastify 415', async () => {
    const app = await createTestApp(database.db);
    const response = await app.inject({
      method: 'PUT',
      url: '/api/draft',
      headers: { ...SAME_ORIGIN, 'content-type': 'application/xml' },
      payload: '<document/>',
    });
    expect(response.statusCode).toBe(400);
    expect(response.json().error.code).toBe('unsupported-content-type');
  });

  it('обрывает тело сверх предела запроса', async () => {
    const app = await createTestApp(database.db);
    const response = await app.inject({
      method: 'PUT',
      url: '/api/draft',
      headers: { ...SAME_ORIGIN, 'content-type': 'application/json' },
      payload: JSON.stringify({ payload: 'x'.repeat(3 * 1024 * 1024) }),
    });
    expect(response.statusCode).toBe(413);
    expect(response.json().error.code).toBe('body-too-large');
  });
});

/**
 * Проверка происхождения — правило уровня приложения, а не области: раньше оно жило тремя
 * независимыми копиями в аутентификации, документах и публикациях, и обработчик, забывший
 * её вызвать, ничем бы себя не выдал. Здесь она проверяется списком маршрутов целиком,
 * чтобы новый изменяющий маршрут либо попал под правило, либо уронил этот тест.
 */
describe('происхождение изменяющего запроса', () => {
  it('отвергает любой изменяющий маршрут без заголовков происхождения', async () => {
    const app = await createTestApp(database.db);
    for (const [method, url] of MUTATING_ROUTES) {
      const response = await app.inject({ method, url });
      expect([method, url, response.statusCode]).toEqual([method, url, 403]);
      expect([url, response.json().error.code]).toEqual([url, 'forbidden-origin']);
    }
  });

  it('отвергает изменяющий маршрут с чужого origin', async () => {
    const app = await createTestApp(database.db);
    for (const [method, url] of MUTATING_ROUTES) {
      const response = await app.inject({ method, url, headers: { origin: 'https://attacker.example' } });
      expect([method, url, response.statusCode]).toEqual([method, url, 403]);
    }
  });

  it('пропускает запрос со своего origin и запрос с Sec-Fetch-Site: same-origin', async () => {
    const app = await createTestApp(database.db);
    // Дальше запрос упирается в отсутствие сессии или в предусловие — важно, что не в 403.
    for (const headers of [SAME_ORIGIN, { 'sec-fetch-site': 'same-origin' }]) {
      for (const [method, url] of MUTATING_ROUTES) {
        const response = await app.inject({ method, url, headers });
        expect([method, url, response.statusCode]).not.toEqual([method, url, 403]);
      }
    }
  });

  it('не трогает чтения: без заголовков происхождения они отвечают по-своему', async () => {
    const app = await createTestApp(database.db);
    for (const url of ['/api/health', '/api/scenes', '/api/draft', '/api/shares', '/api/auth/me']) {
      const response = await app.inject({ method: 'GET', url });
      expect([url, response.statusCode]).not.toEqual([url, 403]);
    }
  });

  /**
   * Возврат от провайдера — переход по адресу, который делает сам провайдер: заголовка
   * происхождения площадки у него нет и быть не может. Правило по методу, а не по списку
   * маршрутов, ровно поэтому: `GET` под него не попадает никогда.
   */
  it('пропускает возврат OAuth без заголовков происхождения до самого обработчика', async () => {
    const app = await createTestApp(database.db);
    const response = await app.inject({ method: 'GET', url: '/api/auth/google/callback?code=x&state=y' });
    // Ответ здесь — отказ маршрута (в этом файле провайдеры не настроены), а не отказ хука:
    // важно, что запрос до маршрута дошёл. Полный вход с этим же возвратом и без единого
    // заголовка происхождения проходит в `routes/auth.test.ts`.
    expect(response.statusCode).not.toBe(403);
    expect(response.json().error.code).toBe('unknown-provider');
  });
});

describe('пределы частоты', () => {
  it('ограничивает чтения документов и считает записи отдельно', async () => {
    const app = await createTestApp(database.db);
    // Ключ анонимного запроса — адрес; сессия здесь не нужна, предел стоит до обработчика.
    for (let index = 0; index < DOCUMENT_READS_PER_MINUTE; index += 1) {
      const allowed = await app.inject({ method: 'GET', url: '/api/scenes' });
      expect([index, allowed.statusCode]).toEqual([index, 401]);
    }

    const limited = await app.inject({ method: 'GET', url: '/api/scenes' });
    expect(limited.statusCode).toBe(429);
    expect(limited.json().error.code).toBe('rate-limited');
    // Контракт требует срок в заголовке: клиент показывает его человеку дословно.
    expect(limited.headers['retry-after']).toBeDefined();

    // Записи — отдельная группа со своим, вчетверо большим пределом: исчерпанное чтение не
    // должно закрывать отправку работы, иначе один зациклившийся pull запирал бы push.
    const write = () => app.inject({
      method: 'PUT',
      url: '/api/draft',
      headers: { ...SAME_ORIGIN, 'content-type': 'application/json' },
      payload: JSON.stringify({}),
    });
    for (let index = 0; index < DOCUMENT_WRITES_PER_MINUTE; index += 1) {
      const allowed = await write();
      expect([index, allowed.statusCode]).toEqual([index, 401]);
    }
    expect((await write()).statusCode).toBe(429);
  });
});
