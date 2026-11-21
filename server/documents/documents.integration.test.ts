import type { FastifyInstance, InjectOptions, LightMyRequestResponse as InjectResponse } from 'fastify';
import { describe, expect, it } from 'vitest';
import { CLOUD_PAYLOAD_MAX_BYTES, CLOUD_TITLE_MAX_BYTES, utf8ByteSize } from '../../src/app/cloudLimits';
import { DOCUMENT_FORMAT, DOCUMENT_VERSION, type DocumentSource } from '../../src/app/document';
import { parseDocument } from '../../src/app/persist';
import { TEST_CONFIG, createSession, createTestApp, createUser, useTestDatabase } from '../testing/harness';
import { QUOTA_BYTES, QUOTA_SCENES } from './quota';

/**
 * Scenes and the account draft are checked in one file because they are one mechanism:
 * different addresses, one table and one write rule — a conditional `UPDATE` by `seq` in a
 * transaction with an increment of the user's counter. Splitting them into two suites would
 * mean starting PGlite twice to check one and the same code.
 *
 * The tests go through `app.inject`, not around HTTP: the contract is checked as a whole —
 * codes, headers and body — not the convenience of internal functions.
 */

const database = useTestDatabase();

interface Account {
  readonly userId: string;
  readonly cookies: Record<string, string>;
}

async function createAccount(): Promise<Account> {
  const userId = await createUser(database.db);
  // Sign-in through a provider has no bearing on the documents area, and `requireSession`
  // knows only about the token hash.
  const token = await createSession(database.db, userId, { expiresAt: new Date(Date.now() + 3_600_000) });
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
 * A document record of exactly the shape the client will build: the envelope is consistent
 * with the content because the content has passed through the same `parseDocument`.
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
  if (!parsed.ok) throw new Error(`the document fixture is invalid: ${JSON.stringify(parsed.errors)}`);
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
  if (account) headers['x-expected-account'] = account.userId;
  // The content type is declared only together with a body: `DELETE` has no body, and Fastify
  // rightly considers an empty `application/json` a corrupted request.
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
  return app.inject({
    method: 'GET',
    url,
    ...(account ? { cookies: account.cookies, headers: { 'x-expected-account': account.userId } } : {}),
  });
}

/** Puts rows in bypassing HTTP: quotas are checked on volumes that are pointless to run through the API. */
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

it('keeps private storage tied to the account that opened the tab after a cookie switch', async () => {
  const original = await createAccount();
  const active = await createAccount();
  const app = await createTestApp(database.db);
  for (const [method, url] of [
    ['GET', '/api/scenes'],
    ['PUT', '/api/scenes/scene_1'],
    ['DELETE', '/api/scenes/scene_1'],
    ['GET', '/api/draft'],
    ['PUT', '/api/draft'],
    ['GET', '/api/shares'],
    ['POST', '/api/shares'],
  ] as const) {
    for (const expected of [undefined, original.userId]) {
      const headers: Record<string, string> = { origin: TEST_CONFIG.publicOrigin };
      if (expected) headers['x-expected-account'] = expected;
      const result = await app.inject({ method, url, headers, cookies: active.cookies });
      expect([method, url, result.statusCode, result.json().error.code]).toEqual([
        method,
        url,
        expected ? 409 : 428,
        expected ? 'account-mismatch' : 'account-scope-required',
      ]);
      expect(result.json()).not.toHaveProperty('current');
    }
  }
  expect((await get(app, active, '/api/scenes')).json().changes).toEqual([]);
  expect((await get(app, active, '/api/draft')).json()).toEqual({ seq: null, document: null });
});

describe('documents: scenes', () => {
  it('creates a scene by If-None-Match and returns it in the full list', async () => {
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
    // The payload is returned as an object and stays parsable by the same validator.
    expect(parseDocument(body.changes[0].payload).ok).toBe(true);
  });

  it("updates a scene by If-Match and advances the row's seq", async () => {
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

  it("does not allow writing without a session or reading someone else's library", async () => {
    const app = await createTestApp(database.db);
    const account = await createAccount();
    await putScene(app, account, documentRecord(), '*');

    const anonymousWrite = await putScene(app, null, documentRecord({ documentId: 'scene_2' }), '*');
    expect(anonymousWrite.statusCode).toBe(401);
    expect(anonymousWrite.json().error.code).toBe('unauthenticated');

    const anonymousRead = await get(app, null, '/api/scenes');
    expect(anonymousRead.statusCode).toBe(401);

    // Deletion is destructive and requires a session exactly like a write: the origin header
    // of this request is its own, so it reaches the session.
    const anonymousDelete = await deleteScene(app, null, 'scene_1', 1);
    expect(anonymousDelete.statusCode).toBe(401);
    expect(anonymousDelete.json().error.code).toBe('unauthenticated');
    expect((await get(app, account, '/api/scenes')).json().changes).toHaveLength(1);

    const stranger = await createAccount();
    expect((await get(app, stranger, '/api/scenes')).json()).toMatchObject({ seq: 0, full: true, changes: [] });
  });

  it("a write to the same documentId by another person does not touch someone else's row", async () => {
    const app = await createTestApp(database.db);
    const owner = await createAccount();
    const stranger = await createAccount();
    await putScene(app, owner, documentRecord({ title: 'Работа владельца' }), '*');

    // The same identifier means different rows: the key includes the user.
    const foreign = await putScene(app, stranger, documentRecord({ title: 'Чужая работа' }), '*');
    expect(foreign.statusCode).toBe(200);

    const ownerList = await get(app, owner, '/api/scenes');
    expect(ownerList.json().changes).toHaveLength(1);
    expect(ownerList.json().changes[0].title).toBe('Работа владельца');

    // And a deletion does not touch someone else's row either: each has their own.
    expect((await deleteScene(app, stranger, 'scene_1', 1)).statusCode).toBe(200);
    expect((await get(app, owner, '/api/scenes')).json().changes).toHaveLength(1);
  });

  it('requires exactly one write precondition', async () => {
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
      headers: {
        'x-expected-account': account.userId,
        'content-type': 'application/json',
        origin: TEST_CONFIG.publicOrigin,
        'if-match': 'W/"1"',
      },
      payload: documentRecord(),
      cookies: account.cookies,
    });
    expect(quoted.statusCode).toBe(400);
    expect(quoted.json().error.code).toBe('missing-precondition');
  });

  it('rejects a mutating request from a foreign origin', async () => {
    const app = await createTestApp(database.db);
    const account = await createAccount();
    const response = await putScene(app, account, documentRecord(), '*', { origin: 'https://attacker.example' });
    expect(response.statusCode).toBe(403);
    expect(response.json().error.code).toBe('forbidden-origin');
    expect((await get(app, account, '/api/scenes')).json().changes).toEqual([]);
  });

  it('answers 409 on a stale seq, and both versions survived', async () => {
    const app = await createTestApp(database.db);
    const account = await createAccount();
    await putScene(app, account, documentRecord({ title: 'Общий предок' }), '*');

    // Device B managed to write its edit.
    const theirs = documentRecord({ revision: 2, title: 'Правка B', updatedAt: '2026-08-10T12:00:00.000Z' });
    expect((await putScene(app, account, theirs, 1)).statusCode).toBe(200);

    // Device A saw the scene at seq 1 and writes over it — this is the pull/push race.
    const mine = documentRecord({ revision: 2, title: 'Правка A', updatedAt: '2026-08-10T12:30:00.000Z' });
    const conflict = await putScene(app, account, mine, 1);
    expect(conflict.statusCode).toBe(409);
    const body = conflict.json();
    expect(body.error.code).toBe('conflict');
    expect(body.current.seq).toBe(2);
    expect(body.current.deleted).toBe(false);
    // The cloud version arrives in full: the client puts it beside as a separate scene.
    expect(body.current.document).toMatchObject({ documentId: 'scene_1', revision: 2, title: 'Правка B' });
    expect(parseDocument(body.current.document.payload).ok).toBe(true);

    const list = await get(app, account, '/api/scenes');
    expect(list.json().changes).toHaveLength(1);
    expect(list.json().changes[0].title).toBe('Правка B');
  });

  it('a repeat of the same write after a lost response gives 200 and creates no duplicate', async () => {
    const app = await createTestApp(database.db);
    const account = await createAccount();
    await putScene(app, account, documentRecord(), '*');
    const record = documentRecord({ revision: 2, updatedAt: '2026-08-10T12:00:00.000Z' });
    const first = await putScene(app, account, record, 1);
    expect(first.json()).toEqual({ documentId: 'scene_1', seq: 2 });

    // The response did not reach the device: the operation stayed in the queue and goes out
    // once more — with the same stale `If-Match`. It is the same fact, not a mismatch.
    const repeat = await putScene(app, account, record, 1);
    expect(repeat.statusCode).toBe(200);
    expect(repeat.json()).toEqual({ documentId: 'scene_1', seq: 2 });

    // The repeat moves neither the counter nor the content: no second copy of the work appeared.
    const list = await get(app, account, '/api/scenes');
    expect(list.json().seq).toBe(2);
    expect(list.json().changes).toHaveLength(1);

    // A repeated creation behaves the same way: `If-None-Match: *` over the very same record.
    const created = documentRecord({ documentId: 'scene_2' });
    const initial = await putScene(app, account, created, '*');
    const again = await putScene(app, account, created, '*');
    expect(again.statusCode).toBe(200);
    expect(again.json()).toEqual(initial.json());
    expect((await get(app, account, '/api/scenes')).json().changes).toHaveLength(2);
  });

  it('a write to another scene advances the counter but does not make this one conflicting', async () => {
    const app = await createTestApp(database.db);
    const account = await createAccount();
    await putScene(app, account, documentRecord({ documentId: 'scene_1' }), '*');
    await putScene(app, account, documentRecord({ documentId: 'scene_2' }), '*');
    await putScene(app, account, documentRecord({ documentId: 'scene_3' }), '*');

    // The counter went to 3, but the first row's `seq` stayed as it was — there is no false 409.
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

describe('documents: incremental list', () => {
  it('returns only what changed and an explicit fact of deletion', async () => {
    const app = await createTestApp(database.db);
    const account = await createAccount();
    await putScene(app, account, documentRecord({ documentId: 'scene_1' }), '*');
    await putScene(app, account, documentRecord({ documentId: 'scene_2' }), '*');
    const cursor = (await get(app, account, '/api/scenes')).json().seq;

    await putScene(app, account, documentRecord({ documentId: 'scene_2', revision: 2, updatedAt: '2026-08-10T14:00:00.000Z' }), 2);
    await deleteScene(app, account, 'scene_1', 1);

    const changes = await get(app, account, `/api/scenes?since=${cursor}`);
    expect(changes.statusCode).toBe(200);
    const body = changes.json();
    expect(body.full).toBe(false);
    expect(body.seq).toBe(4);
    // What did not change is absent from the response entirely; what changed — with the full payload.
    expect(body.changes.map((item: { documentId: string }) => item.documentId)).toEqual(['scene_2']);
    expect(body.changes[0].seq).toBe(3);
    // Deletion is an explicit fact, not a conclusion from absence in the list.
    expect(body.deleted).toEqual([{ seq: 4, documentId: 'scene_1' }]);

    // The cursor at the tail: a repeated request returns nothing.
    const nothing = await get(app, account, `/api/scenes?since=${body.seq}`);
    expect(nothing.json()).toMatchObject({ seq: 4, full: false, changes: [], deleted: [] });
  });

  it('the full list contains no deleted scenes and declares itself full', async () => {
    const app = await createTestApp(database.db);
    const account = await createAccount();
    await putScene(app, account, documentRecord({ documentId: 'scene_1' }), '*');
    await putScene(app, account, documentRecord({ documentId: 'scene_2' }), '*');
    await deleteScene(app, account, 'scene_1', 1);

    const full = await get(app, account, '/api/scenes');
    expect(full.json()).toMatchObject({ full: true, deleted: [] });
    expect(full.json().changes.map((item: { documentId: string }) => item.documentId)).toEqual(['scene_2']);

    // The cursor is greater than the current one — from another account or after the database was restored.
    const beyond = await get(app, account, '/api/scenes?since=9999');
    expect(beyond.json().full).toBe(true);
    expect(beyond.json().changes).toHaveLength(1);
  });

  it('rejects a non-numeric cursor', async () => {
    const app = await createTestApp(database.db);
    const account = await createAccount();
    const response = await get(app, account, '/api/scenes?since=вчера');
    expect(response.statusCode).toBe(400);
    expect(response.json().error.code).toBe('invalid-cursor');
  });
});

describe('documents: deletion', () => {
  it('leaves a tombstone, is idempotent and knows no 404', async () => {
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
    // The row stays, the content is cleared: the space is freed at once.
    expect(row.rows).toHaveLength(1);
    expect(row.rows[0].payload).toBeNull();
    expect(row.rows[0].deleted_at).not.toBeNull();

    // A repeated deletion is the same fact, regardless of the `If-Match` presented.
    const repeat = await deleteScene(app, account, 'scene_1', 1);
    expect(repeat.statusCode).toBe(200);
    expect(repeat.json()).toEqual({ documentId: 'scene_1', seq: 2 });

    // The row never existed — also 200, with the user's current counter.
    const missing = await deleteScene(app, account, 'scene_missing', 7);
    expect(missing.statusCode).toBe(200);
    expect(missing.json()).toEqual({ documentId: 'scene_missing', seq: 2 });
  });

  it('answers 409 only when a live row was changed on another device', async () => {
    const app = await createTestApp(database.db);
    const account = await createAccount();
    await putScene(app, account, documentRecord(), '*');
    await putScene(app, account, documentRecord({ revision: 2, updatedAt: '2026-08-10T15:00:00.000Z' }), 1);

    const conflict = await deleteScene(app, account, 'scene_1', 1);
    expect(conflict.statusCode).toBe(409);
    expect(conflict.json().current).toMatchObject({ seq: 2, deleted: false });
    expect(conflict.json().current.document).toMatchObject({ revision: 2 });

    // A repeat with the new `seq` carries out the deletion: the teacher's decision must be carried out.
    expect((await deleteScene(app, account, 'scene_1', 2)).statusCode).toBe(200);
  });

  it('does not allow resurrecting a deleted scene with an If-None-Match header', async () => {
    const app = await createTestApp(database.db);
    const account = await createAccount();
    await putScene(app, account, documentRecord(), '*');
    await deleteScene(app, account, 'scene_1', 1);

    const resurrect = await putScene(app, account, documentRecord({ revision: 3 }), '*');
    expect(resurrect.statusCode).toBe(409);
    expect(resurrect.json().current).toEqual({ seq: 2, deleted: true, document: null });

    // An edit over a deletion — the same answer: deletion wins in both directions.
    const overwrite = await putScene(app, account, documentRecord({ revision: 3 }), 1);
    expect(overwrite.statusCode).toBe(409);
    expect(overwrite.json().current.deleted).toBe(true);

    const row = await database.db.query("select payload from documents where kind = 'scene'");
    expect(row.rows[0]).toEqual({ payload: null });
  });

  it('answers 409 with an empty current on If-Match for a nonexistent row', async () => {
    const app = await createTestApp(database.db);
    const account = await createAccount();
    const response = await putScene(app, account, documentRecord(), 5);
    expect(response.statusCode).toBe(409);
    expect(response.json().current).toBeNull();
  });
});

describe('documents: server validation and limits', () => {
  it('rejects an invalid document before the write', async () => {
    const app = await createTestApp(database.db);
    const account = await createAccount();
    const record = documentRecord();
    const broken = { ...record, payload: { ...(record.payload as object), taskKind: 'нет такой задачи' } };

    const response = await putScene(app, account, broken as typeof record, '*');
    expect(response.statusCode).toBe(400);
    expect(response.json().error.code).toBe('invalid-document');
    expect(response.json().error.details[0]).toMatchObject({ path: 'taskKind' });

    // The format and version of the content are also part of the check: they used to be
    // duplicated by the envelope (`payloadFormat`/`payloadVersion` in the rules), now they are read in the document itself.
    for (const [field, value] of [
      ['format', 'что-то своё'],
      ['version', 5],
    ] as const) {
      const alien = { ...record, payload: { ...(record.payload as object), [field]: value } };
      const rejected = await putScene(app, account, alien as typeof record, '*');
      expect([field, rejected.statusCode]).toEqual([field, 400]);
      expect([field, rejected.json().error.code]).toEqual([field, 'invalid-document']);
      expect([field, rejected.json().error.details[0].path]).toEqual([field, field]);
    }

    expect((await get(app, account, '/api/scenes')).json().changes).toEqual([]);
  });

  it('rejects an envelope that diverged from the content', async () => {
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

    // The address identifier is part of the envelope too.
    const address = await putScene(app, account, record, '*', { url: '/api/scenes/scene_other' });
    expect(address.json().error.code).toBe('inconsistent-envelope');

    // And an identifier that cannot be used in an address at all.
    const badId = await putScene(app, account, { ...record, documentId: 'сцена/1' }, '*', {
      url: '/api/scenes/scene_1',
    });
    expect(badId.json().error.code).toBe('invalid-document-id');

    expect((await get(app, account, '/api/scenes')).json().changes).toEqual([]);
  });

  /**
   * The outer envelope is checked by types and ranges entirely, not only where it is compared
   * with the content. This is the successor of the `validEnvelope` rule: before the server the
   * envelope was checked by Firestore Rules, and its fields were the only thing that got into
   * the scene list denormalized, that is could diverge from the document silently.
   */
  it('rejects an envelope with a wrong type or a value out of range', async () => {
    const app = await createTestApp(database.db);
    const account = await createAccount();
    const record = documentRecord();

    const broken: [string, unknown, string][] = [
      // The revision: an integer from 1 to 2147483647 — the upper bound is chosen for the storage's int.
      ['revision', { ...record, revision: '1' }, 'revision'],
      ['revision', { ...record, revision: 0 }, 'revision'],
      ['revision', { ...record, revision: 2_147_483_648 }, 'revision'],
      ['revision', { ...record, revision: 1.5 }, 'revision'],
      // Timestamps are strings no longer than 64 UTF-8 bytes: 33 Cyrillic characters are 66.
      ['createdAt', { ...record, createdAt: 'я'.repeat(33) }, 'createdAt'],
      ['createdAt', { ...record, createdAt: 42 }, 'createdAt'],
      ['updatedAt', { ...record, updatedAt: 'я'.repeat(33) }, 'updatedAt'],
      ['title', { ...record, title: 42 }, 'title'],
      ['source', { ...record, source: 42 }, 'source'],
      // The body is a sound JSON but not a document record: neither a string nor an array is one.
      ['body', '"не запись документа"', ''],
      ['body', [record], ''],
    ];
    for (const [field, body, path] of broken) {
      const response = await putScene(app, account, body as typeof record, '*', { url: '/api/scenes/scene_1' });
      expect([field, response.statusCode]).toEqual([field, 400]);
      expect([field, response.json().error.code]).toEqual([field, 'invalid-document']);
      expect([field, response.json().error.details[0].path]).toEqual([field, path]);
    }

    expect((await get(app, account, '/api/scenes')).json().changes).toEqual([]);
  });

  it('rejects a provenance outside the known set', async () => {
    const app = await createTestApp(database.db);
    const account = await createAccount();
    const record = documentRecord();
    // `source` is denormalized for the list, but the authority is the content: the closed union
    // is checked by `parseDocument`, not by a `CHECK` on the column.
    const payload = { ...(record.payload as object), provenance: { source: 'выдумка', templateId: 'cube' } };

    const invented = { ...record, source: 'выдумка', payload } as unknown as DocumentRecordBody;
    const response = await putScene(app, account, invented, '*');
    expect(response.statusCode).toBe(400);
    expect(response.json().error.code).toBe('invalid-document');
    expect(response.json().error.details[0].path).toBe('provenance');
    expect((await get(app, account, '/api/scenes')).json().changes).toEqual([]);
  });

  /**
   * The successor of `hasOnly` from the Firestore rules, but with a different mechanism: the
   * server does not reject an extra field but simply does not take it — what lands in the
   * database is the canonical record of the parsed document. The result is what is checked:
   * what is not in the contract is not in the storage either, and the server write time
   * (`synced_at`) cannot be forged by the client.
   */
  it('does not let into the storage fields that are not in the contract', async () => {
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
    expect(Object.keys(change).sort()).toEqual(['createdAt', 'documentId', 'payload', 'revision', 'seq', 'source', 'title', 'updatedAt']);
    expect(change.seq).toBe(1);
    expect(JSON.stringify(change.payload)).not.toContain('придумано');

    const row = await database.db.query<{ synced_at: Date }>("select synced_at from documents where user_id = $1 and kind = 'scene'", [
      account.userId,
    ]);
    // The sync mark is set by the server: one sent by the client does not reach the row.
    expect(row.rows[0].synced_at.getUTCFullYear()).toBeGreaterThan(2000);
  });

  it('measures the payload limit in UTF-8 bytes, not in characters', async () => {
    const app = await createTestApp(database.db);
    const account = await createAccount();
    const size = (text: string) => utf8ByteSize(JSON.stringify(documentRecord({ text }).payload));

    // Cyrillic takes two bytes per character: counting characters would let through work twice
    // as large. The text is brought to the limit exactly, to the last byte.
    const room = CLOUD_PAYLOAD_MAX_BYTES - size('');
    const exact = 'я'.repeat(Math.floor(room / 2)) + 'a'.repeat(room % 2);
    expect(size(exact)).toBe(CLOUD_PAYLOAD_MAX_BYTES);

    const accepted = await putScene(app, account, documentRecord({ text: exact }), '*');
    expect(accepted.statusCode).toBe(200);

    // One character more — already two bytes over the limit.
    const over = await putScene(app, account, documentRecord({ documentId: 'scene_2', text: `${exact}я` }), '*');
    expect(over.statusCode).toBe(413);
    expect(over.json().error.code).toBe('payload-too-large');
    expect((await get(app, account, '/api/scenes')).json().changes).toHaveLength(1);
  });

  it('rejects a work that does not fit the cloud limit', async () => {
    const app = await createTestApp(database.db);
    const account = await createAccount();
    // The sizes are computed from constants, not from numbers: the limit changes (192 KiB → 1 MiB),
    // and a test that knows the number by heart would silently stop checking what it was written for.
    // Cyrillic is two bytes per character, so half the limit in characters is the limit in
    // bytes; one extra character goes over it while staying far from the request body limit.
    const huge = documentRecord({ text: 'я'.repeat(CLOUD_PAYLOAD_MAX_BYTES / 2 + 1) });

    const response = await putScene(app, account, huge, '*');
    expect(response.statusCode).toBe(413);
    expect(response.json().error.code).toBe('payload-too-large');

    const longTitle = documentRecord({ title: 'я'.repeat(CLOUD_TITLE_MAX_BYTES / 2 + 1) });
    const title = await putScene(app, account, longTitle, '*');
    expect(title.statusCode).toBe(413);
    expect(title.json().error.code).toBe('title-too-large');
  });

  it('stops the write when the quota on the number of scenes is exhausted', async () => {
    const app = await createTestApp(database.db);
    const account = await createAccount();
    await seedScenes(account.userId, QUOTA_SCENES, 16);

    const response = await putScene(app, account, documentRecord({ documentId: 'scene_over' }), '*');
    expect(response.statusCode).toBe(403);
    expect(response.json().error.code).toBe('quota-scenes');

    // Editing an existing scene does not increase the number of scenes and goes through.
    const existing = documentRecord({ documentId: 'seeded_1' });
    expect((await putScene(app, account, existing, 1)).statusCode).toBe(200);
  });

  it('stops the write when the volume quota is exhausted', async () => {
    const app = await createTestApp(database.db);
    const account = await createAccount();
    const rows = 128;
    await seedScenes(account.userId, rows, QUOTA_BYTES / rows);

    const response = await putScene(app, account, documentRecord({ documentId: 'scene_over' }), '*');
    expect(response.statusCode).toBe(403);
    expect(response.json().error.code).toBe('quota-bytes');
  });
});

describe('documents: account draft', () => {
  it('an absent draft is a 200 with empty fields, not a 404', async () => {
    const app = await createTestApp(database.db);
    const account = await createAccount();
    const response = await get(app, account, '/api/draft');
    expect(response.statusCode).toBe(200);
    expect(response.json()).toEqual({ seq: null, document: null });
  });

  it('writes and returns the draft together with its own seq', async () => {
    const app = await createTestApp(database.db);
    const account = await createAccount();

    const created = await putDraft(app, account, documentRecord({ documentId: 'draft_1' }), '*');
    expect(created.statusCode).toBe(200);
    expect(created.json()).toEqual({ documentId: 'draft_1', seq: 1 });

    const read = await get(app, account, '/api/draft');
    expect(read.json().seq).toBe(1);
    expect(read.json().document).toMatchObject({ documentId: 'draft_1', revision: 1 });

    // The draft does not take part in the scene list, though it advances the common counter.
    const scenes = await get(app, account, '/api/scenes');
    expect(scenes.json()).toMatchObject({ seq: 1, changes: [], deleted: [] });
  });

  it('replaces a draft with a new documentId in one transaction and one seq step', async () => {
    const app = await createTestApp(database.db);
    const account = await createAccount();
    await putDraft(app, account, documentRecord({ documentId: 'draft_1' }), '*');

    const replaced = await putDraft(app, account, documentRecord({ documentId: 'draft_2' }), 1);
    expect(replaced.statusCode).toBe(200);
    // One counter step per client operation: there was no intermediate state.
    expect(replaced.json()).toEqual({ documentId: 'draft_2', seq: 2 });

    const rows = await database.db.query<{ document_id: string; deleted_at: Date | null }>(
      "select document_id, deleted_at from documents where user_id = $1 and kind = 'draft'",
      [account.userId],
    );
    // The old row is deleted without a tombstone: the draft never gets one.
    expect(rows.rows).toEqual([{ document_id: 'draft_2', deleted_at: null }]);
    expect((await get(app, account, '/api/draft')).json().document.documentId).toBe('draft_2');
  });

  it('on a mismatch returns the cloud draft in full — it is needed for recovery', async () => {
    const app = await createTestApp(database.db);
    const account = await createAccount();
    await putDraft(app, account, documentRecord({ documentId: 'draft_1' }), '*');
    await putDraft(app, account, documentRecord({ documentId: 'draft_1', revision: 2, updatedAt: '2026-08-10T16:00:00.000Z' }), 1);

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

    // A repeat with the received `seq` goes through — the mismatch resolves in a finite number of steps.
    const retry = await putDraft(
      app,
      account,
      documentRecord({ documentId: 'draft_1', revision: 3, updatedAt: '2026-08-10T16:40:00.000Z' }),
      2,
    );
    expect(retry.statusCode).toBe(200);
  });

  it('a repeat of a draft write after a lost response gives 200', async () => {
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

  it('requires a session and its own origin', async () => {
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
