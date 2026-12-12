import { createHash } from 'node:crypto';
import type { FastifyInstance } from 'fastify';
import { describe, expect, it } from 'vitest';
import { CATALOG_DESCRIPTION_MAX_LENGTH, CATALOG_TITLE_MAX_LENGTH, normalizePublicName } from '../../src/app/catalog';
import { createInitialState, toDocumentState } from '../../src/app/store';
import { collectViewReceipts, recordPublicationView } from '../catalog/store';
import { TEST_CONFIG, createSignedInUser, createTestApp, useTestDatabase } from '../testing/harness';

const database = useTestDatabase();
const ID = 'abcdefghijklmnop';
const OTHER_ID = 'zyxwvutsrqponmlk';
const document = () => toDocumentState(createInitialState());
const submission = (overrides: Record<string, unknown> = {}) => ({
  publicationId: ID,
  title: 'Сечение куба',
  description: 'Материал для урока',
  payload: document(),
  ...overrides,
});

function request(app: FastifyInstance, method: 'GET' | 'POST' | 'PUT', url: string, token?: string, payload?: unknown) {
  return app.inject({
    method,
    url,
    cookies: token ? { session: token } : {},
    headers: { origin: TEST_CONFIG.publicOrigin },
    ...(payload === undefined
      ? {}
      : { payload: JSON.stringify(payload), headers: { origin: TEST_CONFIG.publicOrigin, 'content-type': 'application/json' } }),
  });
}

it('requires an explicit public name and never derives it from email', async () => {
  const owner = await createSignedInUser(database.db, null);
  const app = await createTestApp(database.db);
  expect((await request(app, 'GET', '/api/profile')).statusCode).toBe(401);
  expect((await request(app, 'GET', '/api/profile', owner.token)).json()).toEqual({ publicName: null });
  expect((await request(app, 'POST', '/api/catalog', owner.token, submission())).json().error.code).toBe('profile-required');
  expect((await request(app, 'PUT', '/api/profile', owner.token, { publicName: '  Анна   Иванова  ', email: 'wrong' })).json()).toEqual({
    publicName: 'Анна Иванова',
  });
  const published = await request(app, 'POST', '/api/catalog', owner.token, submission());
  expect(published.statusCode).toBe(201);
  expect(published.json().authorName).toBe('Анна Иванова');
  expect(published.json()).not.toHaveProperty('email');
  expect(published.json()).not.toHaveProperty('ownerId');
  expect((await database.db.query<{ email: string }>('select email from users where id = $1', [owner.id])).rows[0].email).toContain(
    '@example.test',
  );
});

it('normalizes names and sweeps invalid lengths, types, whitespace and controls', async () => {
  const owner = await createSignedInUser(database.db);
  const app = await createTestApp(database.db);
  for (const value of [null, 1, {}, [], '', ' ', 'A', 'A'.repeat(81), 'Анна\nИванова', 'Анна\u200bИванова']) {
    expect(normalizePublicName(value)).toBeNull();
    expect((await request(app, 'PUT', '/api/profile', owner.token, { publicName: value })).statusCode).toBe(400);
  }
  for (const length of [2, 3, 40, 79, 80]) expect(normalizePublicName('Я'.repeat(length))).toBe('Я'.repeat(length));
});

it('keeps shares private to their owner list and never migrates them into discovery', async () => {
  const owner = await createSignedInUser(database.db);
  const app = await createTestApp(database.db);
  const share = {
    format: 'stereometry-share',
    version: 1,
    shareId: ID,
    createdAt: new Date().toISOString(),
    title: 'Ссылка',
    payload: document(),
  };
  const shared = await app.inject({
    method: 'POST',
    url: '/api/shares',
    payload: share,
    cookies: { session: owner.token },
    headers: { origin: TEST_CONFIG.publicOrigin, 'x-expected-account': owner.id },
  });
  expect(shared.statusCode).toBe(201);
  expect((await request(app, 'GET', '/api/catalog')).json()).toEqual({ publications: [], nextCursor: null });
  expect((await request(app, 'GET', `/api/catalog/${ID}`)).statusCode).toBe(404);
  expect((await request(app, 'POST', '/api/catalog', owner.token, submission({ payload: share.payload }))).statusCode).toBe(201);
  expect((await database.db.query<{ count: number }>('select count(*)::int as count from share_payloads')).rows[0].count).toBe(1);
  expect((await request(app, 'GET', `/api/shares/${ID}`)).json()).toEqual(share);
});

it('makes canonical create retries idempotent and rejects changed or foreign records without orphan payloads', async () => {
  const owner = await createSignedInUser(database.db);
  const other = await createSignedInUser(database.db);
  const app = await createTestApp(database.db);
  const body = submission();
  const first = (await request(app, 'POST', '/api/catalog', owner.token, body)).json();
  const retry = await request(app, 'POST', '/api/catalog', owner.token, {
    ...body,
    title: ` ${body.title} `,
    ownerId: other.id,
    publishedAt: '2000-01-01',
  });
  expect(retry.statusCode).toBe(201);
  expect(retry.json()).toEqual(first);
  for (const changed of [
    { ...body, description: 'Другое' },
    { ...body, payload: document() },
  ]) {
    expect((await request(app, 'POST', '/api/catalog', owner.token, changed)).statusCode).toBe(409);
  }
  expect((await request(app, 'POST', '/api/catalog', other.token, body)).statusCode).toBe(409);
  expect((await database.db.query<{ count: number }>('select count(*)::int as count from share_payloads')).rows[0].count).toBe(1);
});

it('validates publication fields and derives filters exclusively from the validated document', async () => {
  const owner = await createSignedInUser(database.db);
  const app = await createTestApp(database.db);
  for (const overrides of [
    { title: '' },
    { title: 'a'.repeat(CATALOG_TITLE_MAX_LENGTH + 1) },
    { description: 'a'.repeat(CATALOG_DESCRIPTION_MAX_LENGTH + 1) },
    { publicationId: 'bad' },
    { payload: {} },
    { description: null },
  ]) {
    expect((await request(app, 'POST', '/api/catalog', owner.token, submission(overrides))).statusCode).toBe(400);
  }
  const body = submission({ taskKind: 'forged', templateId: 'forged' });
  const response = await request(app, 'POST', '/api/catalog', owner.token, body);
  expect(response.statusCode).toBe(201);
  expect(response.json()).toMatchObject({ taskKind: body.payload.taskKind, templateId: body.payload.scene.template?.id ?? null });
});

it('unlists and relists idempotently while keeping snapshot, date and views and joining the live profile name', async () => {
  const owner = await createSignedInUser(database.db);
  const other = await createSignedInUser(database.db);
  const app = await createTestApp(database.db);
  const original = (await request(app, 'POST', '/api/catalog', owner.token, submission())).json();
  expect((await request(app, 'PUT', `/api/catalog/${ID}/listing`, other.token, { listed: false })).statusCode).toBe(404);
  expect((await request(app, 'PUT', `/api/catalog/${ID}/listing`, undefined, { listed: false })).statusCode).toBe(401);
  for (const listed of [false, false, true, true, false]) {
    const response = await request(app, 'PUT', `/api/catalog/${ID}/listing`, owner.token, { listed });
    expect(response.json()).toEqual({ ...original, status: listed ? 'published' : 'withdrawn' });
    expect((await request(app, 'GET', '/api/catalog')).json().publications).toHaveLength(listed ? 1 : 0);
    expect((await request(app, 'GET', `/api/catalog/${ID}`)).statusCode).toBe(200);
  }
  expect((await request(app, 'GET', '/api/catalog/mine', other.token)).json().publications).toHaveLength(0);
  expect((await request(app, 'GET', '/api/catalog/mine', owner.token)).json().publications[0].status).toBe('withdrawn');
  await request(app, 'PUT', '/api/profile', owner.token, { publicName: 'Новое имя' });
  expect((await request(app, 'GET', `/api/catalog/${ID}`)).json().authorName).toBe('Новое имя');
  expect((await request(app, 'GET', '/api/catalog/mine', owner.token)).json().publications[0]).not.toHaveProperty('payload');
});

it('paginates metadata in a stable order, binds cursors to filters and treats wildcard characters literally', async () => {
  const owner = await createSignedInUser(database.db, 'Автор');
  const app = await createTestApp(database.db);
  await request(app, 'POST', '/api/catalog', owner.token, submission({ title: '100% куб' }));
  await request(app, 'POST', '/api/catalog', owner.token, submission({ publicationId: OTHER_ID, title: 'Пирамида' }));
  const first = (await request(app, 'GET', '/api/catalog?limit=1')).json();
  expect(first.publications).toHaveLength(1);
  expect(first.nextCursor).toEqual(expect.any(String));
  const second = (await request(app, 'GET', `/api/catalog?limit=1&cursor=${first.nextCursor}`)).json();
  expect(second.publications).toHaveLength(1);
  expect(second.nextCursor).toBeNull();
  expect(new Set([...first.publications, ...second.publications].map((p) => p.publicationId)).size).toBe(2);
  expect((await request(app, 'GET', '/api/catalog?q=%25')).json().publications.map((p: { title: string }) => p.title)).toEqual([
    '100% куб',
  ]);
  expect((await request(app, 'GET', '/api/catalog?q=Автор')).json().publications).toHaveLength(2);
  expect((await request(app, 'GET', '/api/catalog?q=неизвестно')).json().publications).toHaveLength(0);
  for (const query of [
    'limit=0',
    'limit=49',
    'limit=-1',
    'limit=foo',
    'taskKind=no',
    'cursor=no',
    `q=changed&cursor=${first.nextCursor}`,
  ]) {
    expect((await request(app, 'GET', `/api/catalog?${query}`)).statusCode).toBe(400);
  }
  expect((await request(app, 'GET', `/api/catalog/mine?cursor=${first.nextCursor}`, owner.token)).statusCode).toBe(400);
});

describe('view receipts', () => {
  it('counts only explicit openings, deduplicates concurrent receipts, excludes owners and accepts expired cookies', async () => {
    const owner = await createSignedInUser(database.db);
    const app = await createTestApp(database.db);
    await request(app, 'POST', '/api/catalog', owner.token, submission());
    await request(app, 'GET', '/api/catalog');
    expect((await request(app, 'GET', `/api/catalog/${ID}`)).json().views).toBe(0);
    expect((await request(app, 'POST', `/api/catalog/${ID}/views`, owner.token, { token: ID })).json()).toEqual({
      counted: false,
      views: 0,
    });
    const results = await Promise.all(Array.from({ length: 8 }, () => recordPublicationView(database.db, ID, null, ID)));
    expect(results.filter((result) => result.counted)).toHaveLength(1);
    expect((await request(app, 'POST', `/api/catalog/${ID}/views`, 'expired', { token: OTHER_ID })).json()).toEqual({
      counted: true,
      views: 2,
    });
    expect((await request(app, 'POST', `/api/catalog/${ID}/views`, undefined, { token: 'bad' })).statusCode).toBe(400);
    expect((await request(app, 'POST', `/api/catalog/${OTHER_ID}/views`, undefined, { token: ID })).statusCode).toBe(404);
    await request(app, 'PUT', `/api/catalog/${ID}/listing`, owner.token, { listed: false });
    expect((await request(app, 'POST', `/api/catalog/${ID}/views`, undefined, { token: '1234567890123456' })).json()).toEqual({
      counted: true,
      views: 3,
    });
  });

  it('collects only obsolete UTC receipts without changing totals and caps totals at safe integers', async () => {
    const owner = await createSignedInUser(database.db);
    const app = await createTestApp(database.db);
    await request(app, 'POST', '/api/catalog', owner.token, submission());
    await recordPublicationView(database.db, ID, null, ID);
    await database.db.query(
      "insert into catalog_view_receipts (publication_id, view_day, token_hash) values ($1, (now() at time zone 'UTC')::date - 1, $2), ($1, (now() at time zone 'UTC')::date - 2, $2)",
      [ID, createHash('sha256').update('old').digest()],
    );
    expect(await collectViewReceipts(database.db)).toBe(1);
    expect((await database.db.query<{ count: number }>('select count(*)::int as count from catalog_view_receipts')).rows[0].count).toBe(2);
    expect((await request(app, 'GET', `/api/catalog/${ID}`)).json().views).toBe(1);
    await database.db.query('update catalog_publications set views = $2 where publication_id = $1', [ID, Number.MAX_SAFE_INTEGER - 1]);
    expect(await recordPublicationView(database.db, ID, null, OTHER_ID)).toEqual({ counted: true, views: Number.MAX_SAFE_INTEGER });
    expect(await recordPublicationView(database.db, ID, null, '1234567890123456')).toEqual({
      counted: false,
      views: Number.MAX_SAFE_INTEGER,
    });
    await expect(database.db.query('update catalog_publications set views = views + 1 where publication_id = $1', [ID])).rejects.toThrow();
  });
});

it('enforces immutable snapshots in SQL and keeps an unlisted anonymous snapshot after account deletion', async () => {
  const owner = await createSignedInUser(database.db);
  const app = await createTestApp(database.db);
  const original = (await request(app, 'POST', '/api/catalog', owner.token, submission())).json();
  for (const assignment of [
    "title = 'changed'",
    "description = 'changed'",
    "task_kind = 'changed'",
    "published_at = now() - interval '1 day'",
    'owner_id = gen_random_uuid()',
  ]) {
    await expect(database.db.query(`update catalog_publications set ${assignment} where publication_id = $1`, [ID])).rejects.toThrow();
  }
  await database.db.query('delete from users where id = $1', [owner.id]);
  expect((await request(app, 'GET', '/api/catalog')).json().publications).toHaveLength(0);
  expect((await request(app, 'GET', `/api/catalog/${ID}`)).json()).toEqual({ ...original, authorName: null, status: 'withdrawn' });
  await expect(database.db.query('update catalog_publications set listed = true where publication_id = $1', [ID])).rejects.toThrow();
});

it('requires same-origin writes and bounds repeated publication attempts by account', async () => {
  const owner = await createSignedInUser(database.db);
  const app = await createTestApp(database.db);
  const badOrigin = await app.inject({
    method: 'POST',
    url: '/api/catalog',
    cookies: { session: owner.token },
    headers: { origin: 'https://foreign.example' },
    payload: submission(),
  });
  expect(badOrigin.statusCode).toBe(403);
  const body = submission();
  for (let i = 0; i < 10; i += 1) expect((await request(app, 'POST', '/api/catalog', owner.token, body)).statusCode).toBe(201);
  const limited = await request(app, 'POST', '/api/catalog', owner.token, body);
  expect(limited.statusCode).toBe(429);
  expect(limited.headers['retry-after']).toBeDefined();
});

it('publishes crawlable originals and sitemaps only while discoverable, without recording views', async () => {
  const owner = await createSignedInUser(database.db, 'Teacher <name>');
  const app = await createTestApp(database.db);
  const root = '/stereometry/community/';
  const read = (page: string) => app.inject({ method: 'GET', url: root + page });
  const body = submission({
    title: 'Сечение </script><script>alert(1)</script>',
    description: 'Описание & примеры',
    payload: { ...document(), statement: { mode: 'plain', edited: true, text: 'Как провести плоскость через A, B и C?' } },
  });
  expect((await request(app, 'POST', '/api/catalog', owner.token, body)).statusCode).toBe(201);
  expect((await read('sitemap.xml')).body).toContain(root + 'map-1.xml');
  for (const page of ['', 'en/', 'map-1.xml']) {
    const response = await read(page);
    expect(response.statusCode, page).toBe(200);
    expect(response.body).toContain(ID + '/');
    expect(response.body).not.toContain('<script>alert(1)');
  }
  expect((await read('en/')).body).toContain('<html lang="en">');
  const detail = await read(ID + '/');
  expect(detail.statusCode).toBe(200);
  expect(detail.headers['cache-control']).toBe('no-store');
  expect(detail.body).toContain('Teacher &lt;name&gt;');
  expect(detail.body).toContain('Описание &amp; примеры');
  expect(detail.body).toContain('Как провести плоскость через A, B и C?');
  expect(detail.body).toContain('?lang=ru#p=' + ID);
  expect(detail.body).not.toMatch(/<script>alert|@example.test|ownerId|payload_hash/);
  expect(JSON.parse(detail.body.match(/application\/ld\+json">(.+?)<\/script>/)![1])).toMatchObject({
    name: body.title,
    url: 'https://mathplatform.app' + root + ID + '/',
  });
  expect((await request(app, 'GET', '/api/catalog/' + ID)).json().views).toBe(0);
  for (const page of ['map-0.xml', 'map-2.xml', 'page/1/', 'page/2/', 'en/page/02/', 'unknown/', OTHER_ID + '/'])
    expect((await read(page)).statusCode, page).toBe(404);
  await request(app, 'PUT', '/api/catalog/' + ID + '/listing', owner.token, { listed: false });
  for (const page of ['', 'en/', 'map-1.xml']) expect((await read(page)).body).not.toContain(ID);
  expect((await read(ID + '/')).statusCode).toBe(404);
  expect((await read(ID + '/')).headers['x-robots-tag']).toBe('noindex');
  expect((await request(app, 'GET', '/api/catalog/' + ID)).statusCode).toBe(200);
  await request(app, 'PUT', '/api/catalog/' + ID + '/listing', owner.token, { listed: true });
  expect((await read(ID + '/')).statusCode).toBe(200);
  await database.db.query('delete from users where id=$1', [owner.id]);
  expect((await read(ID + '/')).statusCode).toBe(404);
});

it('keeps translated page links and sitemap entries in step as the public list grows and shrinks', async () => {
  const owner = await createSignedInUser(database.db, 'Teacher');
  const app = await createTestApp(database.db);
  const read = (path: string) => app.inject({ method: 'GET', url: '/stereometry/community/' + path });
  expect((await request(app, 'POST', '/api/catalog', owner.token, submission())).statusCode).toBe(201);
  await database.db.query(
    `insert into catalog_publications (publication_id, owner_id, title, description, payload_hash, task_kind, template_id)
     select lpad(n::text,16,'0'), owner_id, title, description, payload_hash, task_kind, template_id
     from catalog_publications cross join generate_series(1,36) n where publication_id=$1`,
    [ID],
  );
  const map = await read('map-1.xml');
  expect(map.body.match(/<loc>/g)).toHaveLength(37 + 4);
  for (const locale of ['', 'en/']) {
    const path = 'community/' + locale;
    const next = locale + 'page/2/';
    expect((await read(locale)).body).toContain(path + 'page/2/');
    expect(map.body).toContain(path + 'page/2/</loc>');
    const second = await read(next);
    expect(second.statusCode).toBe(200);
    const current = new URL('https://mathplatform.app/stereometry/community/' + next);
    const links = Array.from(second.body.matchAll(/<a href="([^"]+)"/g), ([, href]) => new URL(href, current).pathname);
    expect(links).toContain('/stereometry/' + path);
    expect(second.body).not.toContain('page/3/');
  }
  await request(app, 'PUT', '/api/catalog/' + ID + '/listing', owner.token, { listed: false });
  expect((await read('map-1.xml')).body).not.toContain('page/2/');
  expect((await read('en/page/2/')).statusCode).toBe(404);
});
