import { createHash } from 'node:crypto';
import type { FastifyInstance } from 'fastify';
import { expect, it } from 'vitest';
import { TASKBOOK_COMMENTS_PAGE_SIZE, type TaskbookTarget } from '../../src/app/catalog';
import { createInitialState, toDocumentState } from '../../src/app/store';
import { LIBRARY } from '../../src/tasks/library';
import { addComment, setVote } from '../catalog/discussion';
import { TEST_CONFIG, createTestApp, useTestDatabase } from '../testing/harness';

const database = useTestDatabase();
const PUBLICATION_ID = 'abcdefghijklmnop';
const COMMENT_ID = 'ABCDEFGHIJKLMNOP';
const target: TaskbookTarget = { source: 'builtin', id: LIBRARY[0].id };
const base = `/api/discussion/${target.source}/${target.id}`;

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

it('lets anonymous readers see empty built-in discussions but requires an account and public name to contribute', async () => {
  const owner = await user(null);
  const app = await createTestApp(database.db);
  expect((await request(app, 'GET', base)).json()).toEqual({ summary: { likes: 0, dislikes: 0, myVote: 0, commentCount: 0 }, comments: [], nextCursor: null });
  for (const [method, suffix, payload] of [['PUT', '/vote', { value: 1 }], ['POST', '/comments', { commentId: COMMENT_ID, text: 'Полезная задача' }]] as const) {
    expect((await request(app, method, base + suffix, undefined, payload)).statusCode).toBe(401);
    const rejected = await request(app, method, base + suffix, owner.token, payload);
    expect(rejected.statusCode).toBe(409);
    expect(rejected.json().error.code).toBe('profile-required');
  }
  expect((await database.db.query<{ count: number }>('select count(*)::int as count from taskbook_targets')).rows[0].count).toBe(0);
});

it('rejects unknown, private and malformed targets even for signed-in users', async () => {
  const owner = await user();
  const app = await createTestApp(database.db);
  for (const path of ['/api/discussion/scene/private-document', '/api/discussion/builtin/unknown', `/api/discussion/publication/${PUBLICATION_ID}`, '/api/discussion/publication/bad']) {
    expect((await request(app, 'GET', path)).statusCode).toBe(404);
    expect((await request(app, 'PUT', `${path}/vote`, owner.token, { value: 1 })).statusCode).toBe(404);
  }
});

it('replaces or removes one vote per user and task, including concurrent repeats', async () => {
  const owner = await user();
  const other = await user();
  const app = await createTestApp(database.db);
  await Promise.all(Array.from({ length: 6 }, () => setVote(database.db, target, owner.id, 1)));
  expect((await request(app, 'GET', base, owner.token)).json().summary).toEqual({ likes: 1, dislikes: 0, myVote: 1, commentCount: 0 });
  expect((await request(app, 'PUT', `${base}/vote`, other.token, { value: -1 })).json()).toEqual({ likes: 1, dislikes: 1, myVote: -1, commentCount: 0 });
  expect((await request(app, 'PUT', `${base}/vote`, owner.token, { value: -1 })).json()).toEqual({ likes: 0, dislikes: 2, myVote: -1, commentCount: 0 });
  for (let i = 0; i < 2; i += 1) expect((await request(app, 'PUT', `${base}/vote`, owner.token, { value: 0 })).json()).toEqual({ likes: 0, dislikes: 1, myVote: 0, commentCount: 0 });
  expect((await request(app, 'GET', base)).json().summary.myVote).toBe(0);
  for (const value of [-2, 2, 0.5, '1', null, {}, true]) expect((await request(app, 'PUT', `${base}/vote`, owner.token, { value })).statusCode).toBe(400);
  const secondTarget = `/api/discussion/builtin/${LIBRARY[1].id}`;
  expect((await request(app, 'GET', secondTarget)).json().summary).toEqual({ likes: 0, dislikes: 0, myVote: 0, commentCount: 0 });
});

it('deduplicates comments, denies collisions and foreign deletion, and cannot resurrect deleted text on a retry', async () => {
  const owner = await user('Анна');
  const other = await user('Ирина');
  const app = await createTestApp(database.db);
  const body = { commentId: COMMENT_ID, text: '  Хорошая задача\nдля урока  ' };
  const first = await request(app, 'POST', `${base}/comments`, owner.token, body);
  expect(first.statusCode).toBe(201);
  expect(first.json()).toMatchObject({ commentId: COMMENT_ID, authorName: 'Анна', text: 'Хорошая задача\nдля урока', canDelete: true });
  expect(first.json()).not.toHaveProperty('email');
  expect(first.json()).not.toHaveProperty('ownerId');
  const retries = await Promise.all(Array.from({ length: 5 }, () => addComment(database.db, target, owner.id, { commentId: COMMENT_ID, text: body.text.trim() })));
  expect(retries.every((entry) => entry.commentId === COMMENT_ID)).toBe(true);
  expect((await request(app, 'POST', `${base}/comments`, owner.token, body)).json()).toEqual(first.json());
  expect((await request(app, 'POST', `${base}/comments`, owner.token, { ...body, text: 'Иное' })).statusCode).toBe(409);
  expect((await request(app, 'POST', `${base}/comments`, other.token, body)).statusCode).toBe(409);
  expect((await request(app, 'POST', `/api/discussion/builtin/${LIBRARY[1].id}/comments`, owner.token, body)).statusCode).toBe(409);
  const anonymous = (await request(app, 'GET', base)).json();
  expect(anonymous.summary.commentCount).toBe(1);
  expect(anonymous.comments[0].canDelete).toBe(false);
  expect((await request(app, 'DELETE', `${base}/comments/${COMMENT_ID}`, other.token)).statusCode).toBe(404);
  expect((await request(app, 'DELETE', `${base}/comments/${COMMENT_ID}`)).statusCode).toBe(401);
  for (let i = 0; i < 2; i += 1) expect((await request(app, 'DELETE', `${base}/comments/${COMMENT_ID}`, owner.token)).json()).toEqual({ deleted: true });
  expect((await request(app, 'GET', base)).json()).toEqual({ summary: { likes: 0, dislikes: 0, myVote: 0, commentCount: 0 }, comments: [], nextCursor: null });
  expect((await request(app, 'POST', `${base}/comments`, owner.token, body)).statusCode).toBe(404);
  expect((await database.db.query<{ text: null }>('select text from taskbook_comments where comment_id = $1', [COMMENT_ID])).rows[0].text).toBeNull();
});

it('keeps public names live for comments and removes votes on account deletion without exposing identity', async () => {
  const owner = await user('Анна');
  const app = await createTestApp(database.db);
  await request(app, 'POST', `${base}/comments`, owner.token, { commentId: COMMENT_ID, text: '<script>plain text</script>' });
  await request(app, 'PUT', `${base}/vote`, owner.token, { value: 1 });
  await request(app, 'PUT', '/api/profile', owner.token, { publicName: 'Новое имя' });
  expect((await request(app, 'GET', base)).json().comments[0].authorName).toBe('Новое имя');
  await database.db.query('delete from users where id = $1', [owner.id]);
  const discussion = (await request(app, 'GET', base, owner.token)).json();
  expect(discussion.summary).toEqual({ likes: 0, dislikes: 0, myVote: 0, commentCount: 1 });
  expect(discussion.comments[0]).toMatchObject({ authorName: null, text: '<script>plain text</script>', canDelete: false });
});

it('paginates comments by date and id without duplicates and binds cursors to their task', async () => {
  const owner = await user();
  const app = await createTestApp(database.db);
  for (let index = 0; index < TASKBOOK_COMMENTS_PAGE_SIZE + 3; index += 1) {
    await addComment(database.db, target, owner.id, { commentId: String(index).padStart(16, '0'), text: `Комментарий ${index}` });
  }
  const first = (await request(app, 'GET', base, owner.token)).json();
  expect(first.comments).toHaveLength(TASKBOOK_COMMENTS_PAGE_SIZE);
  expect(first.summary.commentCount).toBe(TASKBOOK_COMMENTS_PAGE_SIZE + 3);
  expect(first.comments.every((comment: { canDelete: boolean }) => comment.canDelete)).toBe(true);
  const second = (await request(app, 'GET', `${base}?cursor=${first.nextCursor}`)).json();
  expect(second.comments).toHaveLength(3);
  expect(second.nextCursor).toBeNull();
  expect(new Set([...first.comments, ...second.comments].map((comment) => comment.commentId)).size).toBe(TASKBOOK_COMMENTS_PAGE_SIZE + 3);
  expect((await request(app, 'GET', `/api/discussion/builtin/${LIBRARY[1].id}?cursor=${first.nextCursor}`)).statusCode).toBe(400);
  expect((await request(app, 'GET', `${base}?cursor=broken`)).statusCode).toBe(400);
  expect((await request(app, 'GET', base)).headers['cache-control']).toBe('private, no-store');
});

it('keeps catalog discussions accessible when the publication is unlisted', async () => {
  const owner = await user();
  const app = await createTestApp(database.db);
  await request(app, 'POST', '/api/catalog', owner.token, { publicationId: PUBLICATION_ID, title: 'Сцена', description: '', payload: toDocumentState(createInitialState()) });
  const path = `/api/discussion/publication/${PUBLICATION_ID}`;
  expect((await request(app, 'POST', `${path}/comments`, owner.token, { commentId: COMMENT_ID, text: 'Обсуждение' })).statusCode).toBe(201);
  await request(app, 'PUT', `/api/catalog/${PUBLICATION_ID}/listing`, owner.token, { listed: false });
  expect((await request(app, 'GET', path)).json().summary.commentCount).toBe(1);
  expect((await request(app, 'PUT', `${path}/vote`, owner.token, { value: 1 })).json().likes).toBe(1);
});

it('validates text at the shared length boundary and limits repeated contributions', async () => {
  const owner = await user();
  const app = await createTestApp(database.db);
  for (const text of ['', ' ', '\u0000', 'Я'.repeat(2001), null, 1]) {
    expect((await request(app, 'POST', `${base}/comments`, owner.token, { commentId: COMMENT_ID, text })).statusCode).toBe(400);
  }
  const body = { commentId: COMMENT_ID, text: 'Я'.repeat(2000) };
  expect((await request(app, 'POST', `${base}/comments`, owner.token, body)).statusCode).toBe(201);
  for (let i = 0; i < 3; i += 1) expect((await request(app, 'POST', `${base}/comments`, owner.token, body)).statusCode).toBe(201);
  const limited = await request(app, 'POST', `${base}/comments`, owner.token, body);
  expect(limited.statusCode).toBe(429);
  expect(limited.headers['retry-after']).toBeDefined();
});
