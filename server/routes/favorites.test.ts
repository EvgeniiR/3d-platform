import { createHash } from 'node:crypto';
import type { FastifyInstance } from 'fastify';
import { expect, it } from 'vitest';
import { createInitialState, toDocumentState } from '../../src/app/store';
import { FAVORITES_LIMIT } from '../../src/app/favorites';
import { LIBRARY } from '../../src/tasks/library';
import { TEST_CONFIG, createTestApp, useTestDatabase } from '../testing/harness';

const database = useTestDatabase();
const PUBLICATION_ID = 'abcdefghijklmnop';
const OTHER_PUBLICATION_ID = 'zyxwvutsrqponmlk';
const task = LIBRARY[0].id;
const second = LIBRARY[1].id;

async function user(publicName: string | null = 'Учитель') {
  const result = await database.db.query<{ id: string }>("insert into users (email, email_verified, public_name) values (gen_random_uuid()::text || '@example.test', true, $1) returning id", [publicName]);
  const id = result.rows[0].id;
  const token = `token-${id}`;
  await database.db.query("insert into sessions (token_hash, user_id, expires_at) values ($1, $2, now() + interval '1 day')", [createHash('sha256').update(token).digest(), id]);
  return { id, token };
}
function request(app: FastifyInstance, method: 'GET' | 'POST' | 'PUT' | 'DELETE', url: string, token?: string, payload?: unknown) {
  return app.inject({ method, url, cookies: token ? { session: token } : {}, headers: { origin: TEST_CONFIG.publicOrigin }, ...(payload === undefined ? {} : { payload: JSON.stringify(payload), headers: { origin: TEST_CONFIG.publicOrigin, 'content-type': 'application/json' } }) });
}
async function publish(app: FastifyInstance, token: string, publicationId: string, title: string) {
  const response = await request(app, 'POST', '/api/catalog', token, {
    publicationId, title, description: 'Материал для урока', payload: toDocumentState(createInitialState()),
  });
  expect(response.statusCode).toBe(201);
  return publicationId;
}

it('keeps the list private to its account and asks for no public name', async () => {
  const teacher = await user(null);
  const other = await user();
  const app = await createTestApp(database.db);
  for (const [method, path] of [['GET', ''], ['PUT', `/builtin/${task}`], ['DELETE', `/builtin/${task}`]] as const) {
    expect((await request(app, method, `/api/favorites${path}`)).statusCode).toBe(401);
  }
  // A vote or a comment would demand a public name here; a private shortlist signs nothing.
  const marked = await request(app, 'PUT', `/api/favorites/builtin/${task}`, teacher.token);
  expect(marked.statusCode).toBe(200);
  expect(marked.json()).toEqual({ source: 'builtin', id: task, addedAt: expect.any(String) });
  expect(marked.headers['cache-control']).toBe('private, no-store');
  expect((await request(app, 'GET', '/api/favorites', teacher.token)).json().favorites).toEqual([marked.json()]);
  expect((await request(app, 'GET', '/api/favorites', other.token)).json()).toEqual({ favorites: [] });
});

it('repeats a mark without moving it and unmarks exactly once', async () => {
  const teacher = await user();
  const app = await createTestApp(database.db);
  const first = (await request(app, 'PUT', `/api/favorites/builtin/${task}`, teacher.token)).json();
  for (let repeat = 0; repeat < 3; repeat += 1) {
    expect((await request(app, 'PUT', `/api/favorites/builtin/${task}`, teacher.token)).json()).toEqual(first);
  }
  expect((await request(app, 'GET', '/api/favorites', teacher.token)).json().favorites).toHaveLength(1);
  for (let repeat = 0; repeat < 2; repeat += 1) {
    expect((await request(app, 'DELETE', `/api/favorites/builtin/${task}`, teacher.token)).json()).toEqual({ deleted: true });
  }
  expect((await request(app, 'GET', '/api/favorites', teacher.token)).json()).toEqual({ favorites: [] });
});

it('refuses an address the taskbook does not have, yet always lets a mark be cleared', async () => {
  const teacher = await user();
  const app = await createTestApp(database.db);
  for (const path of ['/api/favorites/scene/private-document', '/api/favorites/builtin/unknown-task',
    `/api/favorites/publication/${PUBLICATION_ID}`, '/api/favorites/publication/bad']) {
    expect((await request(app, 'PUT', path, teacher.token)).statusCode).toBe(404);
  }
  // An exercise renamed by a later release leaves a mark only its owner can reach.
  await database.db.query("insert into taskbook_targets (source, target_id) values ('builtin', 'retired-task')");
  await database.db.query("insert into taskbook_favorites (user_id, source, target_id) values ($1, 'builtin', 'retired-task')", [teacher.id]);
  expect((await request(app, 'DELETE', '/api/favorites/builtin/retired-task', teacher.token)).statusCode).toBe(200);
  expect((await request(app, 'GET', '/api/favorites', teacher.token)).json()).toEqual({ favorites: [] });
  expect((await request(app, 'DELETE', '/api/favorites/scene/private-document', teacher.token)).statusCode).toBe(400);
});

it('holds a bounded list and takes a new mark as soon as one is freed', async () => {
  const teacher = await user();
  const app = await createTestApp(database.db);
  const bulk = FAVORITES_LIMIT - 1;
  await database.db.query("insert into taskbook_targets (source, target_id) select 'builtin', 'bulk-' || g from generate_series(1, $1) g", [bulk]);
  await database.db.query("insert into taskbook_favorites (user_id, source, target_id) select $1, 'builtin', 'bulk-' || g from generate_series(1, $2) g", [teacher.id, bulk]);
  expect((await request(app, 'PUT', `/api/favorites/builtin/${task}`, teacher.token)).statusCode).toBe(200);
  const refused = await request(app, 'PUT', `/api/favorites/builtin/${second}`, teacher.token);
  expect(refused.statusCode).toBe(409);
  expect(refused.json().error.code).toBe('favorites-limit');
  // A repeat of a mark already held is not a new row and must not be refused at the limit.
  expect((await request(app, 'PUT', `/api/favorites/builtin/${task}`, teacher.token)).statusCode).toBe(200);
  expect((await request(app, 'DELETE', '/api/favorites/builtin/bulk-1', teacher.token)).statusCode).toBe(200);
  expect((await request(app, 'PUT', `/api/favorites/builtin/${second}`, teacher.token)).statusCode).toBe(200);
  expect((await request(app, 'GET', '/api/favorites', teacher.token)).json().favorites).toHaveLength(FAVORITES_LIMIT);
});

it('lists marked publications by the mark, keeps a withdrawn one, and binds its own cursor', async () => {
  const author = await user('Автор');
  const teacher = await user();
  const app = await createTestApp(database.db);
  await publish(app, author.token, PUBLICATION_ID, 'Сечение куба');
  await publish(app, author.token, OTHER_PUBLICATION_ID, 'Объём пирамиды');
  for (const id of [PUBLICATION_ID, OTHER_PUBLICATION_ID]) {
    expect((await request(app, 'PUT', `/api/favorites/publication/${id}`, teacher.token)).statusCode).toBe(200);
  }
  // Explicit moments: the order under test is the mark's, not the clock's resolution.
  await database.db.query("update taskbook_favorites set added_at = $2 where user_id = $1 and target_id = $3",
    [teacher.id, new Date('2026-09-01T10:00:00Z'), PUBLICATION_ID]);
  await database.db.query("update taskbook_favorites set added_at = $2 where user_id = $1 and target_id = $3",
    [teacher.id, new Date('2026-09-02T10:00:00Z'), OTHER_PUBLICATION_ID]);
  const listed = await request(app, 'GET', '/api/catalog/favorites', teacher.token);
  expect(listed.json().publications.map((item: { publicationId: string }) => item.publicationId))
    .toEqual([OTHER_PUBLICATION_ID, PUBLICATION_ID]);
  expect(listed.headers['cache-control']).toBe('private, no-store');

  expect((await request(app, 'PUT', `/api/catalog/${PUBLICATION_ID}/listing`, author.token, { listed: false })).statusCode).toBe(200);
  const afterWithdrawal = await request(app, 'GET', '/api/catalog/favorites', teacher.token);
  expect(afterWithdrawal.json().publications.map((item: { publicationId: string; status: string }) => [item.publicationId, item.status]))
    .toEqual([[OTHER_PUBLICATION_ID, 'published'], [PUBLICATION_ID, 'withdrawn']]);
  expect((await request(app, 'GET', '/api/catalog', teacher.token)).json().publications.map((item: { publicationId: string }) => item.publicationId))
    .toEqual([OTHER_PUBLICATION_ID]);

  const sharedPage = await request(app, 'GET', '/api/catalog?limit=1', teacher.token);
  const cursor = sharedPage.json().nextCursor as string | null;
  expect((await request(app, 'GET', '/api/favorites', author.token)).json()).toEqual({ favorites: [] });
  if (cursor) expect((await request(app, 'GET', `/api/catalog/favorites?cursor=${cursor}`, teacher.token)).statusCode).toBe(400);
  const ownPage = await request(app, 'GET', '/api/catalog/favorites?limit=1', teacher.token);
  expect(ownPage.json().publications.map((item: { publicationId: string }) => item.publicationId)).toEqual([OTHER_PUBLICATION_ID]);
  const next = await request(app, 'GET', `/api/catalog/favorites?limit=1&cursor=${ownPage.json().nextCursor}`, teacher.token);
  expect(next.json().publications.map((item: { publicationId: string }) => item.publicationId)).toEqual([PUBLICATION_ID]);
  expect(next.json().nextCursor).toBeNull();
  expect((await request(app, 'GET', '/api/catalog/favorites')).statusCode).toBe(401);
});
