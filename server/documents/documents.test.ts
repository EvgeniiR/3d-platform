import { createHash, randomBytes } from 'node:crypto';
import type { FastifyInstance, InjectOptions } from 'fastify';
import type { Response as InjectResponse } from 'light-my-request';
import { describe, expect, it } from 'vitest';

import { CLOUD_PAYLOAD_MAX_BYTES, CLOUD_TITLE_MAX_BYTES, utf8ByteSize } from '../../src/app/cloudLimits';
import { DOCUMENT_FORMAT, DOCUMENT_VERSION, type DocumentSource } from '../../src/app/document';
import { parseDocument } from '../../src/app/persist';
import { createTestApp, TEST_CONFIG, useTestDatabase } from '../testing/harness';
import { QUOTA_BYTES, QUOTA_SCENES } from './quota';

/**
 * Сцены и account draft проверяются одним файлом, потому что это один механизм: разные
 * адреса, одна таблица и одно правило записи — условный `UPDATE` по `seq` в транзакции с
 * инкрементом счётчика пользователя. Разводить их по двум сьютам значило бы дважды
 * поднимать PGlite ради проверки одного и того же кода.
 *
 * Тесты идут через `app.inject`, а не мимо HTTP: проверяется контракт целиком — коды,
 * заголовки и тело, — а не удобство внутренних функций.
 */

const database = useTestDatabase();

interface Account {
  readonly userId: string;
  readonly cookies: Record<string, string>;
}

async function createAccount(): Promise<Account> {
  const inserted = await database.db.query<{ id: string }>(
    'insert into users (email, email_verified)'
    + " values (gen_random_uuid()::text || '@example.test', true) returning id",
  );
  const userId = inserted.rows[0].id;
  // Сессия заводится напрямую в базе: вход через провайдера к области документов не
  // относится, а `requireSession` знает только про хеш токена.
  const token = randomBytes(32).toString('base64url');
  await database.db.query(
    'insert into sessions (token_hash, user_id, expires_at) values ($1, $2, $3)',
    [createHash('sha256').update(token, 'utf8').digest(), userId, new Date(Date.now() + 3_600_000)],
  );
  return { userId, cookies: { session: token } };
}

interface RecordInput {
  documentId?: string;
  revision?: number;
  title?: string;
  source?: DocumentSource;
  createdAt?: string;
  updatedAt?: string;
  text?: string;
}

interface DocumentRecordBody {
  documentId: string;
  revision: number;
  createdAt: string;
  updatedAt: string;
  source: DocumentSource;
  title: string;
  payload: unknown;
}

/**
 * Запись документа ровно той формы, которую соберёт клиент: оболочка согласована с
 * содержимым, потому что содержимое пропущено через тот же `parseDocument`.
 */
function documentRecord(input: RecordInput = {}): DocumentRecordBody {
  const documentId = input.documentId ?? 'scene_1';
  const revision = input.revision ?? 1;
  const title = input.title ?? 'Сечение куба';
  const source = input.source ?? 'user';
  const parsed = parseDocument({
    format: DOCUMENT_FORMAT,
    version: DOCUMENT_VERSION,
    documentId,
    revision,
    scene: { title, template: { id: 'cube', params: { a: '4' } } },
    taskKind: 'angle-lines',
    slots: { l1: ['A', 'C1'], l2: ['B', 'D'] },
    statement: { mode: 'plain', text: input.text ?? 'Найдите угол между прямыми.', edited: false },
    provenance: { source, templateId: 'cube', libraryTaskId: null },
  });
  if (!parsed.ok) throw new Error(`фикстура документа невалидна: ${JSON.stringify(parsed.errors)}`);
  return {
    documentId,
    revision,
    createdAt: input.createdAt ?? '2026-08-10T09:12:03.114Z',
    updatedAt: input.updatedAt ?? '2026-08-10T10:41:55.902Z',
    source,
    title,
    payload: parsed.document,
  };
}

type Precondition = number | '*' | 'none' | 'both';

function preconditionHeaders(precondition: Precondition): Record<string, string> {
  if (precondition === 'none') return {};
  if (precondition === 'both') return { 'if-match': '1', 'if-none-match': '*' };
  if (precondition === '*') return { 'if-none-match': '*' };
  return { 'if-match': String(precondition) };
}

function write(
  app: FastifyInstance,
  account: Account | null,
  options: InjectOptions & { precondition: Precondition; origin?: string | null },
): Promise<InjectResponse> {
  const { precondition, origin, ...rest } = options;
  const headers: Record<string, string> = { ...preconditionHeaders(precondition) };
  // Тип содержимого объявляется только вместе с телом: у `DELETE` тела нет, а пустое
  // `application/json` Fastify справедливо считает повреждённым запросом.
  if (rest.payload !== undefined) headers['content-type'] = 'application/json';
  if (origin !== null) headers.origin = origin ?? TEST_CONFIG.publicOrigin;
  return app.inject({ ...rest, headers, ...(account ? { cookies: account.cookies } : {}) });
}

function putScene(
  app: FastifyInstance,
  account: Account | null,
  body: DocumentRecordBody,
  precondition: Precondition,
  options: { origin?: string | null; url?: string } = {},
): Promise<InjectResponse> {
  return write(app, account, {
    method: 'PUT',
    url: options.url ?? `/api/scenes/${body.documentId}`,
    payload: body,
    precondition,
    ...(options.origin === undefined ? {} : { origin: options.origin }),
  });
}

function putDraft(
  app: FastifyInstance,
  account: Account | null,
  body: DocumentRecordBody,
  precondition: Precondition,
): Promise<InjectResponse> {
  return write(app, account, { method: 'PUT', url: '/api/draft', payload: body, precondition });
}

function deleteScene(
  app: FastifyInstance,
  account: Account | null,
  documentId: string,
  precondition: Precondition,
): Promise<InjectResponse> {
  return write(app, account, { method: 'DELETE', url: `/api/scenes/${documentId}`, precondition });
}

function get(app: FastifyInstance, account: Account | null, url: string): Promise<InjectResponse> {
  return app.inject({ method: 'GET', url, ...(account ? { cookies: account.cookies } : {}) });
}

/** Кладёт строки мимо HTTP: квоты проверяются на объёмах, которые незачем гонять через API. */
async function seedScenes(userId: string, count: number, payloadBytes: number): Promise<void> {
  await database.db.query(
    `insert into documents (user_id, kind, document_id, seq, title, revision, created_at, updated_at, source, payload)
     select $1, 'scene', 'seeded_' || i, i, 'Заготовка', 1, '2026-08-10T09:00:00.000Z', '2026-08-10T09:00:00.000Z',
            'user', repeat('a', $3)
       from generate_series(1, $2) as i`,
    [userId, count, payloadBytes],
  );
  await database.db.query('update users set doc_seq = $2 where id = $1', [userId, count]);
}

describe('документы: сцены', () => {
  it('создаёт сцену по If-None-Match и отдаёт её полным списком', async () => {
    const app = await createTestApp(database.db);
    const account = await createAccount();

    const created = await putScene(app, account, documentRecord(), '*');
    expect(created.statusCode).toBe(200);
    expect(created.json()).toEqual({ documentId: 'scene_1', seq: 1 });

    const list = await get(app, account, '/api/scenes');
    expect(list.statusCode).toBe(200);
    const body = list.json();
    expect(body.seq).toBe(1);
    expect(body.full).toBe(true);
    expect(body.deleted).toEqual([]);
    expect(body.changes).toHaveLength(1);
    expect(body.changes[0]).toMatchObject({
      seq: 1,
      documentId: 'scene_1',
      revision: 1,
      title: 'Сечение куба',
      source: 'user',
      createdAt: '2026-08-10T09:12:03.114Z',
      updatedAt: '2026-08-10T10:41:55.902Z',
    });
    // Payload возвращается объектом и остаётся разбираемым тем же валидатором.
    expect(parseDocument(body.changes[0].payload).ok).toBe(true);
  });

  it('обновляет сцену по If-Match и двигает seq строки', async () => {
    const app = await createTestApp(database.db);
    const account = await createAccount();
    await putScene(app, account, documentRecord(), '*');

    const updated = await putScene(
      app,
      account,
      documentRecord({ revision: 2, title: 'Сечение призмы', updatedAt: '2026-08-10T11:00:00.000Z' }),
      1,
    );
    expect(updated.statusCode).toBe(200);
    expect(updated.json()).toEqual({ documentId: 'scene_1', seq: 2 });

    const list = await get(app, account, '/api/scenes');
    expect(list.json().changes).toHaveLength(1);
    expect(list.json().changes[0]).toMatchObject({ seq: 2, revision: 2, title: 'Сечение призмы' });
  });

  it('не даёт писать без сессии и читать чужую библиотеку', async () => {
    const app = await createTestApp(database.db);
    const account = await createAccount();
    await putScene(app, account, documentRecord(), '*');

    const anonymousWrite = await putScene(app, null, documentRecord({ documentId: 'scene_2' }), '*');
    expect(anonymousWrite.statusCode).toBe(401);
    expect(anonymousWrite.json().error.code).toBe('unauthenticated');

    const anonymousRead = await get(app, null, '/api/scenes');
    expect(anonymousRead.statusCode).toBe(401);

    // Удаление разрушительно и требует сессии ровно так же, как запись: заголовок
    // происхождения у этого запроса свой, поэтому до сессии он доходит.
    const anonymousDelete = await deleteScene(app, null, 'scene_1', 1);
    expect(anonymousDelete.statusCode).toBe(401);
    expect(anonymousDelete.json().error.code).toBe('unauthenticated');
    expect((await get(app, account, '/api/scenes')).json().changes).toHaveLength(1);

    const stranger = await createAccount();
    expect((await get(app, stranger, '/api/scenes')).json()).toMatchObject({ seq: 0, full: true, changes: [] });
  });

  it('запись в тот же documentId другим человеком не трогает чужую строку', async () => {
    const app = await createTestApp(database.db);
    const owner = await createAccount();
    const stranger = await createAccount();
    await putScene(app, owner, documentRecord({ title: 'Работа владельца' }), '*');

    // Одинаковый идентификатор — это разные строки: ключ включает пользователя.
    const foreign = await putScene(app, stranger, documentRecord({ title: 'Чужая работа' }), '*');
    expect(foreign.statusCode).toBe(200);

    const ownerList = await get(app, owner, '/api/scenes');
    expect(ownerList.json().changes).toHaveLength(1);
    expect(ownerList.json().changes[0].title).toBe('Работа владельца');

    // И удаление чужой строкой не касается: у каждого своя.
    expect((await deleteScene(app, stranger, 'scene_1', 1)).statusCode).toBe(200);
    expect((await get(app, owner, '/api/scenes')).json().changes).toHaveLength(1);
  });

  it('требует ровно одно предусловие записи', async () => {
    const app = await createTestApp(database.db);
    const account = await createAccount();

    for (const precondition of ['none', 'both'] as const) {
      const response = await putScene(app, account, documentRecord(), precondition);
      expect(response.statusCode).toBe(400);
      expect(response.json().error.code).toBe('missing-precondition');
    }
    const weak = await write(app, account, {
      method: 'PUT',
      url: '/api/scenes/scene_1',
      payload: documentRecord(),
      precondition: 'none',
    });
    expect(weak.statusCode).toBe(400);

    const quoted = await app.inject({
      method: 'PUT',
      url: '/api/scenes/scene_1',
      headers: { 'content-type': 'application/json', origin: TEST_CONFIG.publicOrigin, 'if-match': 'W/"1"' },
      payload: documentRecord(),
      cookies: account.cookies,
    });
    expect(quoted.statusCode).toBe(400);
    expect(quoted.json().error.code).toBe('missing-precondition');
  });

  it('отвергает изменяющий запрос с чужого origin', async () => {
    const app = await createTestApp(database.db);
    const account = await createAccount();
    const response = await putScene(app, account, documentRecord(), '*', { origin: 'https://attacker.example' });
    expect(response.statusCode).toBe(403);
    expect(response.json().error.code).toBe('forbidden-origin');
    expect((await get(app, account, '/api/scenes')).json().changes).toEqual([]);
  });

  it('при устаревшем seq отвечает 409, и обе версии уцелели', async () => {
    const app = await createTestApp(database.db);
    const account = await createAccount();
    await putScene(app, account, documentRecord({ title: 'Общий предок' }), '*');

    // Устройство B успело записать свою правку.
    const theirs = documentRecord({ revision: 2, title: 'Правка B', updatedAt: '2026-08-10T12:00:00.000Z' });
    expect((await putScene(app, account, theirs, 1)).statusCode).toBe(200);

    // Устройство A видело сцену с seq 1 и пишет поверх — это и есть гонка pull/push.
    const mine = documentRecord({ revision: 2, title: 'Правка A', updatedAt: '2026-08-10T12:30:00.000Z' });
    const conflict = await putScene(app, account, mine, 1);
    expect(conflict.statusCode).toBe(409);
    const body = conflict.json();
    expect(body.error.code).toBe('conflict');
    expect(body.current.seq).toBe(2);
    expect(body.current.deleted).toBe(false);
    // Облачная версия приезжает целиком: клиент кладёт её рядом отдельной сценой.
    expect(body.current.document).toMatchObject({ documentId: 'scene_1', revision: 2, title: 'Правка B' });
    expect(parseDocument(body.current.document.payload).ok).toBe(true);

    const list = await get(app, account, '/api/scenes');
    expect(list.json().changes).toHaveLength(1);
    expect(list.json().changes[0].title).toBe('Правка B');
  });

  it('повтор той же записи после потерянного ответа даёт 200 и не создаёт дубликат', async () => {
    const app = await createTestApp(database.db);
    const account = await createAccount();
    await putScene(app, account, documentRecord(), '*');
    const record = documentRecord({ revision: 2, updatedAt: '2026-08-10T12:00:00.000Z' });
    const first = await putScene(app, account, record, 1);
    expect(first.json()).toEqual({ documentId: 'scene_1', seq: 2 });

    // Ответ до устройства не доехал: операция осталась в очереди и уходит ещё раз — с тем
    // же устаревшим `If-Match`. Это тот же факт, а не расхождение.
    const repeat = await putScene(app, account, record, 1);
    expect(repeat.statusCode).toBe(200);
    expect(repeat.json()).toEqual({ documentId: 'scene_1', seq: 2 });

    // Повтор не двигает ни счётчик, ни содержимое: второй копии работы не появилось.
    const list = await get(app, account, '/api/scenes');
    expect(list.json().seq).toBe(2);
    expect(list.json().changes).toHaveLength(1);

    // Повтор создания ведёт себя так же: `If-None-Match: *` поверх той же самой записи.
    const created = documentRecord({ documentId: 'scene_2' });
    const initial = await putScene(app, account, created, '*');
    const again = await putScene(app, account, created, '*');
    expect(again.statusCode).toBe(200);
    expect(again.json()).toEqual(initial.json());
    expect((await get(app, account, '/api/scenes')).json().changes).toHaveLength(2);
  });

  it('запись в другую сцену двигает счётчик, но не делает эту конфликтной', async () => {
    const app = await createTestApp(database.db);
    const account = await createAccount();
    await putScene(app, account, documentRecord({ documentId: 'scene_1' }), '*');
    await putScene(app, account, documentRecord({ documentId: 'scene_2' }), '*');
    await putScene(app, account, documentRecord({ documentId: 'scene_3' }), '*');

    // Счётчик ушёл на 3, но `seq` первой строки остался прежним — ложного 409 нет.
    const updated = await putScene(
      app,
      account,
      documentRecord({ documentId: 'scene_1', revision: 2, updatedAt: '2026-08-10T13:00:00.000Z' }),
      1,
    );
    expect(updated.statusCode).toBe(200);
    expect(updated.json()).toEqual({ documentId: 'scene_1', seq: 4 });
  });
});

describe('документы: инкрементальный список', () => {
  it('отдаёт только изменившееся и явный факт удаления', async () => {
    const app = await createTestApp(database.db);
    const account = await createAccount();
    await putScene(app, account, documentRecord({ documentId: 'scene_1' }), '*');
    await putScene(app, account, documentRecord({ documentId: 'scene_2' }), '*');
    const cursor = (await get(app, account, '/api/scenes')).json().seq;

    await putScene(
      app,
      account,
      documentRecord({ documentId: 'scene_2', revision: 2, updatedAt: '2026-08-10T14:00:00.000Z' }),
      2,
    );
    await deleteScene(app, account, 'scene_1', 1);

    const changes = await get(app, account, `/api/scenes?since=${cursor}`);
    expect(changes.statusCode).toBe(200);
    const body = changes.json();
    expect(body.full).toBe(false);
    expect(body.seq).toBe(4);
    // Неизменившегося в ответе нет вовсе; изменившееся — с полным payload.
    expect(body.changes.map((item: { documentId: string }) => item.documentId)).toEqual(['scene_2']);
    expect(body.changes[0].seq).toBe(3);
    // Удаление — явный факт, а не вывод из отсутствия в списке.
    expect(body.deleted).toEqual([{ seq: 4, documentId: 'scene_1' }]);

    // Курсор в хвосте: повторный запрос не отдаёт ничего.
    const nothing = await get(app, account, `/api/scenes?since=${body.seq}`);
    expect(nothing.json()).toMatchObject({ seq: 4, full: false, changes: [], deleted: [] });
  });

  it('полный список не содержит удалённых сцен и объявляет себя полным', async () => {
    const app = await createTestApp(database.db);
    const account = await createAccount();
    await putScene(app, account, documentRecord({ documentId: 'scene_1' }), '*');
    await putScene(app, account, documentRecord({ documentId: 'scene_2' }), '*');
    await deleteScene(app, account, 'scene_1', 1);

    const full = await get(app, account, '/api/scenes');
    expect(full.json()).toMatchObject({ full: true, deleted: [] });
    expect(full.json().changes.map((item: { documentId: string }) => item.documentId)).toEqual(['scene_2']);

    // Курсор больше текущего — из чужого аккаунта или после восстановления базы.
    const beyond = await get(app, account, '/api/scenes?since=9999');
    expect(beyond.json().full).toBe(true);
    expect(beyond.json().changes).toHaveLength(1);
  });

  it('отвергает нечисловой курсор', async () => {
    const app = await createTestApp(database.db);
    const account = await createAccount();
    const response = await get(app, account, '/api/scenes?since=вчера');
    expect(response.statusCode).toBe(400);
    expect(response.json().error.code).toBe('invalid-cursor');
  });
});

describe('документы: удаление', () => {
  it('оставляет tombstone, идемпотентно и не знает 404', async () => {
    const app = await createTestApp(database.db);
    const account = await createAccount();
    await putScene(app, account, documentRecord(), '*');

    const deleted = await deleteScene(app, account, 'scene_1', 1);
    expect(deleted.statusCode).toBe(200);
    expect(deleted.json()).toEqual({ documentId: 'scene_1', seq: 2 });

    const row = await database.db.query<{ deleted_at: Date | null; payload: string | null }>(
      "select deleted_at, payload from documents where user_id = $1 and kind = 'scene'",
      [account.userId],
    );
    // Строка остаётся, содержимое вычищено: место освобождается сразу.
    expect(row.rows).toHaveLength(1);
    expect(row.rows[0].payload).toBeNull();
    expect(row.rows[0].deleted_at).not.toBeNull();

    // Повтор удаления — тот же факт, независимо от предъявленного `If-Match`.
    const repeat = await deleteScene(app, account, 'scene_1', 1);
    expect(repeat.statusCode).toBe(200);
    expect(repeat.json()).toEqual({ documentId: 'scene_1', seq: 2 });

    // Строки не было никогда — тоже 200, с текущим счётчиком пользователя.
    const missing = await deleteScene(app, account, 'scene_missing', 7);
    expect(missing.statusCode).toBe(200);
    expect(missing.json()).toEqual({ documentId: 'scene_missing', seq: 2 });
  });

  it('отвечает 409 только когда живую строку изменили на другом устройстве', async () => {
    const app = await createTestApp(database.db);
    const account = await createAccount();
    await putScene(app, account, documentRecord(), '*');
    await putScene(app, account, documentRecord({ revision: 2, updatedAt: '2026-08-10T15:00:00.000Z' }), 1);

    const conflict = await deleteScene(app, account, 'scene_1', 1);
    expect(conflict.statusCode).toBe(409);
    expect(conflict.json().current).toMatchObject({ seq: 2, deleted: false });
    expect(conflict.json().current.document).toMatchObject({ revision: 2 });

    // Повтор с новым `seq` исполняет удаление: решение учителя должно быть выполнено.
    expect((await deleteScene(app, account, 'scene_1', 2)).statusCode).toBe(200);
  });

  it('не даёт воскресить удалённую сцену заголовком If-None-Match', async () => {
    const app = await createTestApp(database.db);
    const account = await createAccount();
    await putScene(app, account, documentRecord(), '*');
    await deleteScene(app, account, 'scene_1', 1);

    const resurrect = await putScene(app, account, documentRecord({ revision: 3 }), '*');
    expect(resurrect.statusCode).toBe(409);
    expect(resurrect.json().current).toEqual({ seq: 2, deleted: true, document: null });

    // Правка поверх удаления — тот же ответ: удаление побеждает в обе стороны.
    const overwrite = await putScene(app, account, documentRecord({ revision: 3 }), 1);
    expect(overwrite.statusCode).toBe(409);
    expect(overwrite.json().current.deleted).toBe(true);

    const row = await database.db.query("select payload from documents where kind = 'scene'");
    expect(row.rows[0]).toEqual({ payload: null });
  });

  it('на If-Match по несуществующей строке отвечает 409 с пустым current', async () => {
    const app = await createTestApp(database.db);
    const account = await createAccount();
    const response = await putScene(app, account, documentRecord(), 5);
    expect(response.statusCode).toBe(409);
    expect(response.json().current).toBeNull();
  });
});

describe('документы: серверная валидация и пределы', () => {
  it('отвергает невалидный документ до записи', async () => {
    const app = await createTestApp(database.db);
    const account = await createAccount();
    const record = documentRecord();
    const broken = { ...record, payload: { ...(record.payload as object), taskKind: 'нет такой задачи' } };

    const response = await putScene(app, account, broken as typeof record, '*');
    expect(response.statusCode).toBe(400);
    expect(response.json().error.code).toBe('invalid-document');
    expect(response.json().error.details[0]).toMatchObject({ path: 'taskKind' });

    // Формат и версия содержимого — тоже часть проверки: раньше их дублировала оболочка
    // (`payloadFormat`/`payloadVersion` в правилах), теперь их читают в самом документе.
    for (const [field, value] of [['format', 'что-то своё'], ['version', 5]] as const) {
      const alien = { ...record, payload: { ...(record.payload as object), [field]: value } };
      const rejected = await putScene(app, account, alien as typeof record, '*');
      expect([field, rejected.statusCode]).toEqual([field, 400]);
      expect([field, rejected.json().error.code]).toEqual([field, 'invalid-document']);
      expect([field, rejected.json().error.details[0].path]).toEqual([field, field]);
    }

    expect((await get(app, account, '/api/scenes')).json().changes).toEqual([]);
  });

  it('отвергает оболочку, разъехавшуюся с содержимым', async () => {
    const app = await createTestApp(database.db);
    const account = await createAccount();
    const record = documentRecord();

    const titles = await putScene(app, account, { ...record, title: 'Другое название' }, '*');
    expect(titles.statusCode).toBe(400);
    expect(titles.json().error.code).toBe('inconsistent-envelope');

    const revisions = await putScene(app, account, { ...record, revision: 9 }, '*');
    expect(revisions.json().error.code).toBe('inconsistent-envelope');

    const sources = await putScene(app, account, { ...record, source: 'import' }, '*');
    expect(sources.json().error.code).toBe('inconsistent-envelope');

    // Идентификатор адреса тоже часть оболочки.
    const address = await putScene(app, account, record, '*', { url: '/api/scenes/scene_other' });
    expect(address.json().error.code).toBe('inconsistent-envelope');

    // И идентификатор, который вообще нельзя использовать в адресе.
    const badId = await putScene(app, account, { ...record, documentId: 'сцена/1' }, '*', {
      url: '/api/scenes/scene_1',
    });
    expect(badId.json().error.code).toBe('invalid-document-id');

    expect((await get(app, account, '/api/scenes')).json().changes).toEqual([]);
  });

  /**
   * Внешняя оболочка проверяется по типам и диапазонам целиком, а не только там, где она
   * сверяется с содержимым. Это наследник правила `validEnvelope`: до сервера оболочку
   * проверяли Firestore Rules, и её поля — единственное, что попадало в список сцен
   * денормализованным, то есть могло разъехаться с документом молча.
   */
  it('отвергает оболочку с неверным типом или значением вне диапазона', async () => {
    const app = await createTestApp(database.db);
    const account = await createAccount();
    const record = documentRecord();

    const broken: [string, unknown, string][] = [
      // Ревизия: целое от 1 до 2147483647 — верхняя граница выбрана под int хранилища.
      ['revision', { ...record, revision: '1' }, 'revision'],
      ['revision', { ...record, revision: 0 }, 'revision'],
      ['revision', { ...record, revision: 2_147_483_648 }, 'revision'],
      ['revision', { ...record, revision: 1.5 }, 'revision'],
      // Отметки времени — строки не длиннее 64 байт UTF-8: 33 кириллических символа это 66.
      ['createdAt', { ...record, createdAt: 'я'.repeat(33) }, 'createdAt'],
      ['createdAt', { ...record, createdAt: 42 }, 'createdAt'],
      ['updatedAt', { ...record, updatedAt: 'я'.repeat(33) }, 'updatedAt'],
      ['title', { ...record, title: 42 }, 'title'],
      ['source', { ...record, source: 42 }, 'source'],
      // Тело — исправный JSON, но не запись документа: ни строка, ни массив ею не являются.
      ['тело', '"не запись документа"', ''],
      ['тело', [record], ''],
    ];
    for (const [field, body, path] of broken) {
      const response = await putScene(app, account, body as typeof record, '*', { url: '/api/scenes/scene_1' });
      expect([field, response.statusCode]).toEqual([field, 400]);
      expect([field, response.json().error.code]).toEqual([field, 'invalid-document']);
      expect([field, response.json().error.details[0].path]).toEqual([field, path]);
    }

    expect((await get(app, account, '/api/scenes')).json().changes).toEqual([]);
  });

  it('отвергает происхождение вне известного набора', async () => {
    const app = await createTestApp(database.db);
    const account = await createAccount();
    const record = documentRecord();
    // `source` денормализован ради списка, но авторитет у содержимого: закрытый союз
    // проверяет `parseDocument`, а не `CHECK` на колонке.
    const payload = { ...(record.payload as object), provenance: { source: 'выдумка', templateId: 'cube' } };

    const invented = { ...record, source: 'выдумка', payload } as unknown as DocumentRecordBody;
    const response = await putScene(app, account, invented, '*');
    expect(response.statusCode).toBe(400);
    expect(response.json().error.code).toBe('invalid-document');
    expect(response.json().error.details[0].path).toBe('provenance');
    expect((await get(app, account, '/api/scenes')).json().changes).toEqual([]);
  });

  /**
   * Наследник `hasOnly` из правил Firestore, но с другим механизмом: сервер не отвергает
   * лишнее поле, а не берёт его вовсе — в базу ложится каноническая запись разобранного
   * документа. Проверяется именно результат: чего нет в контракте, того нет и в хранилище,
   * а серверное время записи (`synced_at`) клиент подделать не может.
   */
  it('не пропускает в хранилище полей, которых нет в контракте', async () => {
    const app = await createTestApp(database.db);
    const account = await createAccount();
    const record = documentRecord();
    const payload = { ...(record.payload as object), придумано: 'лишнее поле документа' };

    const written = await putScene(
      app,
      account,
      { ...record, payload, seq: 99, syncedAt: '1999-01-01T00:00:00.000Z', owner: 'кто-то другой' } as typeof record,
      '*',
    );
    expect(written.statusCode).toBe(200);
    expect(written.json()).toEqual({ documentId: 'scene_1', seq: 1 });

    const stored = await get(app, account, '/api/scenes');
    const change = stored.json().changes[0];
    expect(Object.keys(change).sort()).toEqual(
      ['createdAt', 'documentId', 'payload', 'revision', 'seq', 'source', 'title', 'updatedAt'],
    );
    expect(change.seq).toBe(1);
    expect(JSON.stringify(change.payload)).not.toContain('придумано');

    const row = await database.db.query<{ synced_at: Date }>(
      "select synced_at from documents where user_id = $1 and kind = 'scene'",
      [account.userId],
    );
    // Отметку синхронизации ставит сервер: присланная клиентом до строки не доезжает.
    expect(row.rows[0].synced_at.getUTCFullYear()).toBeGreaterThan(2000);
  });

  it('меряет предел payload в байтах UTF-8, а не в символах', async () => {
    const app = await createTestApp(database.db);
    const account = await createAccount();
    const size = (text: string) => utf8ByteSize(JSON.stringify(documentRecord({ text }).payload));

    // Кириллица занимает два байта на символ: считать символы значило бы пропустить вдвое
    // большую работу. Условие добивается до предела ровно, до последнего байта.
    const room = CLOUD_PAYLOAD_MAX_BYTES - size('');
    const exact = 'я'.repeat(Math.floor(room / 2)) + 'a'.repeat(room % 2);
    expect(size(exact)).toBe(CLOUD_PAYLOAD_MAX_BYTES);

    const accepted = await putScene(app, account, documentRecord({ text: exact }), '*');
    expect(accepted.statusCode).toBe(200);

    // На один символ больше — уже два байта за пределом.
    const over = await putScene(
      app,
      account,
      documentRecord({ documentId: 'scene_2', text: `${exact}я` }),
      '*',
    );
    expect(over.statusCode).toBe(413);
    expect(over.json().error.code).toBe('payload-too-large');
    expect((await get(app, account, '/api/scenes')).json().changes).toHaveLength(1);
  });

  it('отвергает работу, не помещающуюся в облачный предел', async () => {
    const app = await createTestApp(database.db);
    const account = await createAccount();
    // Размеры считаются от констант, а не от чисел: предел меняется (192 КиБ → 1 МиБ),
    // и тест, знающий число наизусть, молча перестал бы проверять то, ради чего написан.
    // Кириллица — два байта на символ, поэтому половина предела в символах и есть предел
    // в байтах; лишний символ уводит за него, оставаясь далеко от предела тела запроса.
    const huge = documentRecord({ text: 'я'.repeat(CLOUD_PAYLOAD_MAX_BYTES / 2 + 1) });

    const response = await putScene(app, account, huge, '*');
    expect(response.statusCode).toBe(413);
    expect(response.json().error.code).toBe('payload-too-large');

    const longTitle = documentRecord({ title: 'я'.repeat(CLOUD_TITLE_MAX_BYTES / 2 + 1) });
    const title = await putScene(app, account, longTitle, '*');
    expect(title.statusCode).toBe(413);
    expect(title.json().error.code).toBe('title-too-large');
  });

  it('останавливает запись, когда исчерпана квота на число сцен', async () => {
    const app = await createTestApp(database.db);
    const account = await createAccount();
    await seedScenes(account.userId, QUOTA_SCENES, 16);

    const response = await putScene(app, account, documentRecord({ documentId: 'scene_over' }), '*');
    expect(response.statusCode).toBe(403);
    expect(response.json().error.code).toBe('quota-scenes');

    // Правка существующей сцены числа сцен не увеличивает и проходит.
    const existing = documentRecord({ documentId: 'seeded_1' });
    expect((await putScene(app, account, existing, 1)).statusCode).toBe(200);
  });

  it('останавливает запись, когда исчерпана квота на объём', async () => {
    const app = await createTestApp(database.db);
    const account = await createAccount();
    const rows = 128;
    await seedScenes(account.userId, rows, QUOTA_BYTES / rows);

    const response = await putScene(app, account, documentRecord({ documentId: 'scene_over' }), '*');
    expect(response.statusCode).toBe(403);
    expect(response.json().error.code).toBe('quota-bytes');
  });
});

describe('документы: account draft', () => {
  it('отсутствующий draft — это 200 с пустыми полями, а не 404', async () => {
    const app = await createTestApp(database.db);
    const account = await createAccount();
    const response = await get(app, account, '/api/draft');
    expect(response.statusCode).toBe(200);
    expect(response.json()).toEqual({ seq: null, document: null });
  });

  it('пишет и отдаёт draft вместе с его собственным seq', async () => {
    const app = await createTestApp(database.db);
    const account = await createAccount();

    const created = await putDraft(app, account, documentRecord({ documentId: 'draft_1' }), '*');
    expect(created.statusCode).toBe(200);
    expect(created.json()).toEqual({ documentId: 'draft_1', seq: 1 });

    const read = await get(app, account, '/api/draft');
    expect(read.json().seq).toBe(1);
    expect(read.json().document).toMatchObject({ documentId: 'draft_1', revision: 1 });

    // Draft не участвует в списке сцен, хотя и двигает общий счётчик.
    const scenes = await get(app, account, '/api/scenes');
    expect(scenes.json()).toMatchObject({ seq: 1, changes: [], deleted: [] });
  });

  it('заменяет draft с новым documentId одной транзакцией и одним шагом seq', async () => {
    const app = await createTestApp(database.db);
    const account = await createAccount();
    await putDraft(app, account, documentRecord({ documentId: 'draft_1' }), '*');

    const replaced = await putDraft(app, account, documentRecord({ documentId: 'draft_2' }), 1);
    expect(replaced.statusCode).toBe(200);
    // Один шаг счётчика на одну операцию клиента: промежуточного состояния не было.
    expect(replaced.json()).toEqual({ documentId: 'draft_2', seq: 2 });

    const rows = await database.db.query<{ document_id: string; deleted_at: Date | null }>(
      "select document_id, deleted_at from documents where user_id = $1 and kind = 'draft'",
      [account.userId],
    );
    // Старая строка удалена без tombstone: draft его не получает никогда.
    expect(rows.rows).toEqual([{ document_id: 'draft_2', deleted_at: null }]);
    expect((await get(app, account, '/api/draft')).json().document.documentId).toBe('draft_2');
  });

  it('на расхождении отдаёт облачный draft целиком — он нужен для recovery', async () => {
    const app = await createTestApp(database.db);
    const account = await createAccount();
    await putDraft(app, account, documentRecord({ documentId: 'draft_1' }), '*');
    await putDraft(
      app,
      account,
      documentRecord({ documentId: 'draft_1', revision: 2, updatedAt: '2026-08-10T16:00:00.000Z' }),
      1,
    );

    const conflict = await putDraft(
      app,
      account,
      documentRecord({ documentId: 'draft_1', revision: 2, updatedAt: '2026-08-10T16:30:00.000Z' }),
      1,
    );
    expect(conflict.statusCode).toBe(409);
    expect(conflict.json().current.seq).toBe(2);
    expect(conflict.json().current.document).toMatchObject({ documentId: 'draft_1', revision: 2 });
    expect(parseDocument(conflict.json().current.document.payload).ok).toBe(true);

    // Повтор с полученным `seq` проходит — расхождение разрешается за конечное число шагов.
    const retry = await putDraft(
      app,
      account,
      documentRecord({ documentId: 'draft_1', revision: 3, updatedAt: '2026-08-10T16:40:00.000Z' }),
      2,
    );
    expect(retry.statusCode).toBe(200);
  });

  it('повтор записи draft после потерянного ответа даёт 200', async () => {
    const app = await createTestApp(database.db);
    const account = await createAccount();
    const record = documentRecord({ documentId: 'draft_1' });
    const created = await putDraft(app, account, record, '*');
    expect(created.json().seq).toBe(1);

    const repeat = await putDraft(app, account, record, '*');
    expect(repeat.statusCode).toBe(200);
    expect(repeat.json()).toEqual({ documentId: 'draft_1', seq: 1 });

    const rows = await database.db.query("select 1 from documents where kind = 'draft'");
    expect(rows.rows).toHaveLength(1);
  });

  it('требует сессию и собственный origin', async () => {
    const app = await createTestApp(database.db);
    const account = await createAccount();
    expect((await get(app, null, '/api/draft')).statusCode).toBe(401);
    expect((await putDraft(app, null, documentRecord({ documentId: 'draft_1' }), '*')).statusCode).toBe(401);

    const foreign = await write(app, account, {
      method: 'PUT',
      url: '/api/draft',
      payload: documentRecord({ documentId: 'draft_1' }),
      precondition: '*',
      origin: 'https://attacker.example',
    });
    expect(foreign.statusCode).toBe(403);
  });
});
