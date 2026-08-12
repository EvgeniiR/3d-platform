import { createHash } from 'node:crypto';
import type { FastifyInstance } from 'fastify';
import { describe, expect, it } from 'vitest';

import { CLOUD_PAYLOAD_MAX_BYTES, CLOUD_TITLE_MAX_BYTES } from '../../src/app/cloudLimits';
import type { DocumentState } from '../../src/app/document';
import { parseShareRecord, stateFromShareFetch, type ShareFetchOutcome } from '../../src/app/share';
import { createInitialState, toDocumentState } from '../../src/app/store';
import { SESSION_TTL_MS } from '../auth/session';
import { TEST_CONFIG, createTestApp, useTestDatabase } from '../testing/harness';

/**
 * Публикации по контракту (`docs/backend-api.md`, раздел «Публикации»).
 *
 * Проверяется не только счастливый путь: снимок неотзываем, поэтому цена ошибки здесь
 * несимметрична. Лишний отказ — неприятность, а вот запись не того содержимого, чужой
 * снимок в списке или переписанная публикация — это уже сломанная ссылка, отданная классу,
 * и починить её нечем.
 */
const database = useTestDatabase();

const SHARE_ID = 'kZ3rQ1pXbN7fH2sV';
const OTHER_SHARE_ID = 'aB1cD2eF3gH4iJ5k';
const CREATED_AT = '2026-08-10T10:44:00.000Z';

async function createUser(name = 'Учитель'): Promise<string> {
  const inserted = await database.db.query<{ id: string }>(
    'insert into users (display_name) values ($1) returning id',
    [name],
  );
  return inserted.rows[0].id;
}

/**
 * Заводит сессию прямо в базе: вход через провайдера — чужая область, а публикациям от
 * него нужен ровно факт «эта cookie принадлежит этому пользователю».
 */
async function signIn(userId: string, token: string): Promise<string> {
  await database.db.query(
    'insert into sessions (token_hash, user_id, expires_at) values ($1, $2, $3)',
    [createHash('sha256').update(token, 'utf8').digest(), userId, new Date(Date.now() + SESSION_TTL_MS)],
  );
  return token;
}

async function signedInApp(token: string, name?: string): Promise<{ app: FastifyInstance; userId: string }> {
  const userId = await createUser(name);
  await signIn(userId, token);
  return { app: await createTestApp(database.db), userId };
}

function document(overrides: Partial<DocumentState> = {}): DocumentState {
  return { ...toDocumentState(createInitialState()), ...overrides };
}

function shareBody(payload: DocumentState, overrides: Record<string, unknown> = {}): Record<string, unknown> {
  return {
    format: 'stereometry-share',
    version: 1,
    shareId: SHARE_ID,
    createdAt: CREATED_AT,
    title: 'Сечение куба',
    payload,
    ...overrides,
  };
}

interface PublishOptions {
  readonly token?: string;
  /** `false` — запрос без заголовков происхождения, каким его пришлёт чужая страница. */
  readonly sameOrigin?: boolean;
}

function publish(app: FastifyInstance, body: unknown, options: PublishOptions = {}) {
  const headers: Record<string, string> = { 'content-type': 'application/json' };
  if (options.sameOrigin !== false) headers.origin = TEST_CONFIG.publicOrigin;
  return app.inject({
    method: 'POST',
    url: '/api/shares',
    headers,
    cookies: options.token ? { session: options.token } : {},
    payload: JSON.stringify(body),
  });
}

function countShares(): Promise<{ shares: number; payloads: number }> {
  return database.db
    .query<{ shares: number; payloads: number }>(
      'select (select count(*) from shares)::int as shares,'
      + ' (select count(*) from share_payloads)::int as payloads',
    )
    .then((result) => result.rows[0]);
}

describe('POST /api/shares', () => {
  it('публикует снимок и отдаёт его адрес', async () => {
    const { app, userId } = await signedInApp('token-1');
    const response = await publish(app, shareBody(document()), { token: 'token-1' });

    expect([response.statusCode, response.json()]).toEqual([201, { shareId: SHARE_ID }]);
    const stored = await database.db.query('select owner_id, title, created_at from shares');
    expect(stored.rows).toEqual([{ owner_id: userId, title: 'Сечение куба', created_at: CREATED_AT }]);
  });

  it('не принимает публикацию без входа', async () => {
    const app = await createTestApp(database.db);
    const response = await publish(app, shareBody(document()));

    expect(response.statusCode).toBe(401);
    expect(response.json().error.code).toBe('unauthenticated');
    expect(await countShares()).toEqual({ shares: 0, payloads: 0 });
  });

  it('отвергает запрос со стороннего сайта до всякой записи', async () => {
    const { app } = await signedInApp('token-1');
    const response = await publish(app, shareBody(document()), { token: 'token-1', sameOrigin: false });

    expect(response.statusCode).toBe(403);
    expect(response.json().error.code).toBe('forbidden-origin');
    expect(await countShares()).toEqual({ shares: 0, payloads: 0 });
  });

  it('считает точный повтор того же владельца успехом, а не коллизией', async () => {
    // Потерянный ответ — обычный ход событий, а запись неизменяема: «уже записано ровно
    // это» и «записал сейчас» неразличимы по последствиям.
    const { app } = await signedInApp('token-1');
    const body = shareBody(document());

    const first = await publish(app, body, { token: 'token-1' });
    const second = await publish(app, body, { token: 'token-1' });

    expect([first.statusCode, second.statusCode]).toEqual([201, 201]);
    expect(second.json()).toEqual({ shareId: SHARE_ID });
    expect(await countShares()).toEqual({ shares: 1, payloads: 1 });
  });

  it('отвергает тот же адрес с другим содержимым и оставляет снимок прежним', async () => {
    const { app } = await signedInApp('token-1');
    const published = document();
    await publish(app, shareBody(published), { token: 'token-1' });

    const response = await publish(app, shareBody(published, { title: 'Другое название' }), { token: 'token-1' });

    expect(response.statusCode).toBe(409);
    expect(response.json().error.code).toBe('share-exists');
    // Тела `current` у этого 409 нет: чужой снимок наружу не отдаётся ни в каком виде.
    expect(response.json().current).toBeUndefined();
    const stored = await database.db.query('select title from shares');
    expect(stored.rows).toEqual([{ title: 'Сечение куба' }]);
  });

  it('не даёт занять чужой адрес и не показывает чужое содержимое', async () => {
    const first = await signedInApp('token-1', 'Первый');
    await publish(first.app, shareBody(document()), { token: 'token-1' });

    const second = await signedInApp('token-2', 'Второй');
    const response = await publish(second.app, shareBody(document(), { title: 'Моя работа' }), { token: 'token-2' });

    expect(response.statusCode).toBe(409);
    expect(response.json()).toEqual({ error: { code: 'share-exists', message: expect.any(String) } });
    const stored = await database.db.query('select owner_id, title from shares');
    expect(stored.rows).toEqual([{ owner_id: first.userId, title: 'Сечение куба' }]);
  });

  it('назначает владельца по сессии и не берёт его из тела запроса', async () => {
    // В правилах Firestore владелец приезжал полем документа и сверялся с uid запроса;
    // здесь поля владельца в контракте нет вовсе, и присланное не должно значить ничего —
    // иначе публикацию можно было бы записать на чужое имя.
    const stranger = await signedInApp('token-2', 'Второй');
    const mine = await signedInApp('token-1', 'Первый');

    const response = await publish(
      mine.app,
      shareBody(document(), { owner: stranger.userId, ownerId: stranger.userId }),
      { token: 'token-1' },
    );

    expect(response.statusCode).toBe(201);
    const stored = await database.db.query('select owner_id from shares');
    expect(stored.rows).toEqual([{ owner_id: mine.userId }]);
    const strangerList = await stranger.app.inject({
      method: 'GET',
      url: '/api/shares',
      cookies: { session: 'token-2' },
    });
    expect(strangerList.json()).toEqual({ shares: [] });
  });

  it('отвергает идентификатор ссылки неверного формата', async () => {
    const { app } = await signedInApp('token-1');
    const response = await publish(app, shareBody(document(), { shareId: 'слишком-короткий' }), { token: 'token-1' });

    expect(response.statusCode).toBe(400);
    expect(response.json().error.code).toBe('invalid-share-id');
  });

  it('отвергает непонятную работу и называет места ошибок', async () => {
    const { app } = await signedInApp('token-1');
    const response = await publish(app, shareBody({ format: 'что-то своё' } as unknown as DocumentState), {
      token: 'token-1',
    });

    expect(response.statusCode).toBe(400);
    expect(response.json().error.code).toBe('invalid-document');
    expect(response.json().error.details).toEqual([{ path: 'format', message: expect.any(String) }]);
    expect(await countShares()).toEqual({ shares: 0, payloads: 0 });
  });

  it('отвергает запись публикации незнакомого формата', async () => {
    const { app } = await signedInApp('token-1');
    const response = await publish(app, shareBody(document(), { version: 2 }), { token: 'token-1' });

    expect(response.statusCode).toBe(400);
    expect(response.json().error.code).toBe('invalid-document');
  });

  it('отвергает работу сверх облачного предела', async () => {
    const { app } = await signedInApp('token-1');
    // Размер считается от константы, а не от числа: предел меняется, и тест, знающий его
    // наизусть, после следующего подъёма молча превратился бы в проверку счастливого пути.
    // Кириллица — два байта на символ, поэтому половина предела в символах и есть предел в
    // байтах; лишний символ уводит за него, оставаясь далеко от предела тела запроса.
    const huge = document({
      statement: { mode: 'plain', text: 'я'.repeat(CLOUD_PAYLOAD_MAX_BYTES / 2 + 1), edited: true },
    });
    const response = await publish(app, shareBody(huge), { token: 'token-1' });

    expect(response.statusCode).toBe(413);
    expect(response.json().error.code).toBe('payload-too-large');
    expect(await countShares()).toEqual({ shares: 0, payloads: 0 });
  });

  it('отвергает название сверх облачного предела', async () => {
    const { app } = await signedInApp('token-1');
    // Половина предела в двухбайтовых символах — ровно предел; на символ больше — за ним.
    const title = 'я'.repeat(CLOUD_TITLE_MAX_BYTES / 2 + 1);
    const response = await publish(app, shareBody(document(), { title }), { token: 'token-1' });

    expect(response.statusCode).toBe(413);
    expect(response.json().error.code).toBe('title-too-large');
  });

  it('не позволяет изменить уже опубликованный снимок даже в обход маршрута', async () => {
    const { app } = await signedInApp('token-1');
    await publish(app, shareBody(document()), { token: 'token-1' });

    // Неизменяемость держит база, а не договорённость «мы не пишем UPDATE»: маршрута,
    // который бы это сделал, нет вовсе, но запрет обязан пережить и его появление.
    await expect(
      database.db.query('update shares set title = $1 where share_id = $2', ['Подменённое', SHARE_ID]),
    ).rejects.toThrow(/immutable/);
  });

  it('ограничивает публикации по времени, а не по числу', async () => {
    // Квоты на публикации нет намеренно: она была бы стеной, которую учитель никогда не
    // разберёт. Рост сдерживает rate limit — он отпускает сам.
    const { app } = await signedInApp('token-1');
    const responses = [];
    for (let index = 0; index < 11; index += 1) {
      const shareId = `kZ3rQ1pXbN7fH2s${index % 10}`;
      responses.push(await publish(app, shareBody(document(), { shareId }), { token: 'token-1' }));
    }

    expect(responses.slice(0, 10).map((response) => response.statusCode)).toEqual(Array(10).fill(201));
    const last = responses[10];
    expect(last.statusCode).toBe(429);
    expect(last.json().error.code).toBe('rate-limited');
    expect(last.headers['retry-after']).toBeDefined();
  });
});

describe('GET /api/shares/:shareId', () => {
  it('отдаёт снимок кому угодно без входа', async () => {
    const { app } = await signedInApp('token-1');
    const published = document();
    await publish(app, shareBody(published), { token: 'token-1' });

    const anonymous = await createTestApp(database.db);
    const response = await anonymous.inject({ method: 'GET', url: `/api/shares/${SHARE_ID}` });

    expect(response.statusCode).toBe(200);
    const record = parseShareRecord(response.json());
    expect(record).not.toBeNull();
    expect(record?.shareId).toBe(SHARE_ID);
    expect(record?.title).toBe('Сечение куба');
    expect(record?.createdAt).toBe(CREATED_AT);
    // Ответ ложится в `ShareFetchOutcome.ready` — это часть контракта, а не деталь клиента.
    const outcome: ShareFetchOutcome = { kind: 'ready', record: record! };
    expect(stateFromShareFetch(SHARE_ID, outcome)).toEqual({
      kind: 'ready',
      document: published,
      title: 'Сечение куба',
    });
  });

  it('отвечает 404 на несуществующий снимок — единственную причину его отсутствия', async () => {
    const app = await createTestApp(database.db);
    const response = await app.inject({ method: 'GET', url: `/api/shares/${OTHER_SHARE_ID}` });

    expect(response.statusCode).toBe(404);
    expect(response.json().error.code).toBe('not-found');
    expect(stateFromShareFetch(OTHER_SHARE_ID, { kind: 'not-found' })).toEqual({
      kind: 'not-found',
      shareId: OTHER_SHARE_ID,
    });
  });

  it('не знает отзыва: снимок переживает любую попытку его убрать', async () => {
    // Наследник кейса «владелец удаляет свою публикацию» из правил Firestore: отзыва
    // больше нет (D-026), поэтому проверяется не код отказа, а то, что ссылка продолжает
    // открываться. Ссылка, отданная классу, не может перестать работать ни по какой
    // причине — в том числе по желанию автора.
    const { app } = await signedInApp('token-1');
    await publish(app, shareBody(document()), { token: 'token-1' });

    for (const method of ['DELETE', 'PUT'] as const) {
      const response = await app.inject({
        method,
        url: `/api/shares/${SHARE_ID}`,
        cookies: { session: 'token-1' },
        headers: { origin: TEST_CONFIG.publicOrigin, 'content-type': 'application/json' },
        payload: JSON.stringify(shareBody(document(), { title: 'Подменённое' })),
      });
      expect([method, response.statusCode < 300]).toEqual([method, false]);
    }

    const reader = await createTestApp(database.db);
    const stillThere = await reader.inject({ method: 'GET', url: `/api/shares/${SHARE_ID}` });
    expect(stillThere.statusCode).toBe(200);
    expect(stillThere.json().title).toBe('Сечение куба');
  });

  it('отвергает повреждённый адрес ссылки', async () => {
    const app = await createTestApp(database.db);
    const response = await app.inject({ method: 'GET', url: '/api/shares/не-адрес' });

    expect(response.statusCode).toBe(400);
    expect(response.json().error.code).toBe('invalid-share-id');
  });
});

describe('GET /api/shares', () => {
  it('перечисляет только свои снимки и не отдаёт их содержимое', async () => {
    const mine = await signedInApp('token-1', 'Первый');
    await publish(mine.app, shareBody(document()), { token: 'token-1' });
    await publish(mine.app, shareBody(document(), { shareId: OTHER_SHARE_ID, title: 'Пирамида', createdAt: '2026-08-11T10:44:00.000Z' }), { token: 'token-1' });

    const stranger = await signedInApp('token-2', 'Второй');
    await publish(stranger.app, shareBody(document(), { shareId: 'zZ9yY8xX7wW6vV5u', title: 'Чужая' }), {
      token: 'token-2',
    });

    const response = await mine.app.inject({ method: 'GET', url: '/api/shares', cookies: { session: 'token-1' } });

    expect(response.statusCode).toBe(200);
    // Порядок задаёт сервер: `created_at desc`. Содержимое в список не входит вовсе.
    expect(response.json()).toEqual({
      shares: [
        { shareId: OTHER_SHARE_ID, title: 'Пирамида', createdAt: '2026-08-11T10:44:00.000Z' },
        { shareId: SHARE_ID, title: 'Сечение куба', createdAt: CREATED_AT },
      ],
    });
    expect(response.body).not.toContain('Чужая');
    expect(response.body).not.toContain('stereometry-document');
  });

  it('не перечисляет снимки анонимному запросу', async () => {
    const { app } = await signedInApp('token-1');
    await publish(app, shareBody(document()), { token: 'token-1' });

    // Случайный `shareId` защищает снимок ровно до тех пор, пока коллекцию нельзя
    // перечислить, поэтому список без входа не существует даже пустым.
    const response = await app.inject({ method: 'GET', url: '/api/shares' });

    expect(response.statusCode).toBe(401);
    expect(response.json().error.code).toBe('unauthenticated');
  });

  it('не даёт запросить чужой список параметром адреса', async () => {
    // В Firestore список был фильтром запроса, и правило обязано было проверять сам фильтр
    // («rules are not filters»). Здесь фильтр один и он не выбирается клиентом: владелец
    // берётся из сессии, а любой параметр адреса на выборку не влияет.
    const stranger = await signedInApp('token-2', 'Второй');
    await publish(stranger.app, shareBody(document(), { title: 'Чужая' }), { token: 'token-2' });

    const mine = await signedInApp('token-1', 'Первый');
    for (const query of [`?owner=${stranger.userId}`, `?ownerId=${stranger.userId}`, '?owner=']) {
      const response = await mine.app.inject({
        method: 'GET',
        url: `/api/shares${query}`,
        cookies: { session: 'token-1' },
      });
      expect([query, response.statusCode]).toEqual([query, 200]);
      expect([query, response.json()]).toEqual([query, { shares: [] }]);
    }
  });

  it('отдаёт пустой список, а не отказ, когда публикаций нет', async () => {
    const { app } = await signedInApp('token-1');
    const response = await app.inject({ method: 'GET', url: '/api/shares', cookies: { session: 'token-1' } });

    expect([response.statusCode, response.json()]).toEqual([200, { shares: [] }]);
  });
});

describe('удаление аккаунта', () => {
  it('оставляет ссылку рабочей и не отдаёт её ни в чей список', async () => {
    // «Ссылка не перестанет работать ни по какой причине» — уход учителя с площадки тоже
    // причина. Владелец обнуляется (`on delete set null`, миграция `0003`), снимок остаётся.
    const owner = await signedInApp('token-1', 'Ушедший');
    await publish(owner.app, shareBody(document()), { token: 'token-1' });
    await database.db.query('delete from users where id = $1', [owner.userId]);

    const reader = await createTestApp(database.db);
    const byLink = await reader.inject({ method: 'GET', url: `/api/shares/${SHARE_ID}` });
    expect(byLink.statusCode).toBe(200);
    expect(byLink.json().title).toBe('Сечение куба');

    // Ни в чьём списке обезличенного снимка нет — в том числе у нового владельца площадки.
    const stranger = await signedInApp('token-2', 'Другой');
    const listed = await stranger.app.inject({ method: 'GET', url: '/api/shares', cookies: { session: 'token-2' } });
    expect(listed.json()).toEqual({ shares: [] });
  });

  it('не отдаёт освободившийся адрес другому учителю', async () => {
    const owner = await signedInApp('token-1', 'Ушедший');
    await publish(owner.app, shareBody(document()), { token: 'token-1' });
    await database.db.query('delete from users where id = $1', [owner.userId]);

    const stranger = await signedInApp('token-2', 'Другой');
    const response = await publish(stranger.app, shareBody(document(), { title: 'Моя работа' }), { token: 'token-2' });

    // Адрес занят навсегда: занявший его снимок продолжает открываться по ссылке, и
    // подменять его содержимое нельзя ровно так же, как у живого аккаунта.
    expect(response.statusCode).toBe(409);
    expect(response.json().error.code).toBe('share-exists');
    const stored = await database.db.query('select owner_id, title from shares');
    expect(stored.rows).toEqual([{ owner_id: null, title: 'Сечение куба' }]);
  });
});

describe('дедупликация содержимого', () => {
  it('хранит одно тело на две публикации одной и той же сцены', async () => {
    // Типовой сценарий: опубликовал, заметил опечатку в адресе, опубликовал заново.
    const { app } = await signedInApp('token-1');
    const published = document();

    await publish(app, shareBody(published), { token: 'token-1' });
    await publish(app, shareBody(published, { shareId: OTHER_SHARE_ID }), { token: 'token-1' });

    expect(await countShares()).toEqual({ shares: 2, payloads: 1 });
  });

  it('не склеивает разные работы', async () => {
    const { app } = await signedInApp('token-1');
    const first = document();
    const second = document({ scene: { ...first.scene, title: 'Пирамида' } });

    await publish(app, shareBody(first), { token: 'token-1' });
    await publish(app, shareBody(second, { shareId: OTHER_SHARE_ID }), { token: 'token-1' });

    expect(await countShares()).toEqual({ shares: 2, payloads: 2 });
  });

  it('отдаёт каждому снимку ровно его собственное содержимое', async () => {
    const { app } = await signedInApp('token-1');
    const first = document();
    const second = document({ scene: { ...first.scene, title: 'Пирамида' } });
    await publish(app, shareBody(first), { token: 'token-1' });
    await publish(app, shareBody(second, { shareId: OTHER_SHARE_ID }), { token: 'token-1' });

    const reader = await createTestApp(database.db);
    const one = await reader.inject({ method: 'GET', url: `/api/shares/${SHARE_ID}` });
    const other = await reader.inject({ method: 'GET', url: `/api/shares/${OTHER_SHARE_ID}` });

    expect(one.json().payload).toEqual(first);
    expect(other.json().payload).toEqual(second);
  });
});
