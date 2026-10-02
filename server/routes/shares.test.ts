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
 * Publications per the contract (`docs/backend-api.md`, section "Publications").
 *
 * Not only the happy path is checked: a snapshot is irrevocable, so the price of a mistake is
 * asymmetric here. An extra refusal is an inconvenience, but writing the wrong content,
 * someone else's snapshot in a list or a rewritten publication is already a broken link
 * handed to a class, and there is nothing to fix it with.
 */
const database = useTestDatabase();

const SHARE_ID = 'kZ3rQ1pXbN7fH2sV';
const OTHER_SHARE_ID = 'aB1cD2eF3gH4iJ5k';
const CREATED_AT = '2026-08-10T10:44:00.000Z';

async function createUser(): Promise<string> {
  const inserted = await database.db.query<{ id: string }>(
    'insert into users (email, email_verified)'
    + " values (gen_random_uuid()::text || '@example.test', true) returning id",
  );
  return inserted.rows[0].id;
}

/**
 * Creates a session directly in the database: sign-in through a provider is another area, and
 * publications need from it exactly the fact "this cookie belongs to this user".
 */
async function signIn(userId: string, token: string): Promise<string> {
  await database.db.query(
    'insert into sessions (token_hash, user_id, expires_at) values ($1, $2, $3)',
    [createHash('sha256').update(token, 'utf8').digest(), userId, new Date(Date.now() + SESSION_TTL_MS)],
  );
  return token;
}

async function signedInApp(token: string): Promise<{ app: FastifyInstance; userId: string }> {
  const userId = await createUser();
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
  /** `false` — a request without origin headers, as a foreign page would send it. */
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
  it('publishes a snapshot and returns its address', async () => {
    const { app, userId } = await signedInApp('token-1');
    const response = await publish(app, shareBody(document()), { token: 'token-1' });

    expect([response.statusCode, response.json()]).toEqual([201, { shareId: SHARE_ID }]);
    const stored = await database.db.query('select owner_id, title, created_at from shares');
    expect(stored.rows).toEqual([{ owner_id: userId, title: 'Сечение куба', created_at: CREATED_AT }]);
  });

  it('does not accept a publication without sign-in', async () => {
    const app = await createTestApp(database.db);
    const response = await publish(app, shareBody(document()));

    expect(response.statusCode).toBe(401);
    expect(response.json().error.code).toBe('unauthenticated');
    expect(await countShares()).toEqual({ shares: 0, payloads: 0 });
  });

  it('rejects a request from a foreign site before any write', async () => {
    const { app } = await signedInApp('token-1');
    const response = await publish(app, shareBody(document()), { token: 'token-1', sameOrigin: false });

    expect(response.statusCode).toBe(403);
    expect(response.json().error.code).toBe('forbidden-origin');
    expect(await countShares()).toEqual({ shares: 0, payloads: 0 });
  });

  it('counts an exact repeat by the same owner as success, not a collision', async () => {
    // A lost response is the ordinary course of events, and the record is immutable: "already
    // written exactly this" and "wrote it just now" are indistinguishable in their consequences.
    const { app } = await signedInApp('token-1');
    const body = shareBody(document());

    const first = await publish(app, body, { token: 'token-1' });
    const second = await publish(app, body, { token: 'token-1' });

    expect([first.statusCode, second.statusCode]).toEqual([201, 201]);
    expect(second.json()).toEqual({ shareId: SHARE_ID });
    expect(await countShares()).toEqual({ shares: 1, payloads: 1 });
  });

  it('rejects the same address with different content and leaves the snapshot as it was', async () => {
    const { app } = await signedInApp('token-1');
    const published = document();
    await publish(app, shareBody(published), { token: 'token-1' });

    const response = await publish(app, shareBody(published, { title: 'Другое название' }), { token: 'token-1' });

    expect(response.statusCode).toBe(409);
    expect(response.json().error.code).toBe('share-exists');
    // This 409 has no `current` body: someone else's snapshot is not given out in any form.
    expect(response.json().current).toBeUndefined();
    const stored = await database.db.query('select title from shares');
    expect(stored.rows).toEqual([{ title: 'Сечение куба' }]);
  });

  it('does not let someone else\'s address be taken and does not show someone else\'s content', async () => {
    const first = await signedInApp('token-1');
    await publish(first.app, shareBody(document()), { token: 'token-1' });

    const second = await signedInApp('token-2');
    const response = await publish(second.app, shareBody(document(), { title: 'Моя работа' }), { token: 'token-2' });

    expect(response.statusCode).toBe(409);
    expect(response.json()).toEqual({ error: { code: 'share-exists', message: expect.any(String) } });
    const stored = await database.db.query('select owner_id, title from shares');
    expect(stored.rows).toEqual([{ owner_id: first.userId, title: 'Сечение куба' }]);
  });

  it('assigns the owner by the session and does not take it from the request body', async () => {
    // In the Firestore rules the owner arrived as a document field and was compared with the
    // request's uid; here there is no owner field in the contract at all, and what is sent must
    // mean nothing — otherwise a publication could be written in someone else's name.
    const stranger = await signedInApp('token-2');
    const mine = await signedInApp('token-1');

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

  it('rejects a link identifier of the wrong format', async () => {
    const { app } = await signedInApp('token-1');
    const response = await publish(app, shareBody(document(), { shareId: 'слишком-короткий' }), { token: 'token-1' });

    expect(response.statusCode).toBe(400);
    expect(response.json().error.code).toBe('invalid-share-id');
  });

  it('rejects an unintelligible work and names the places of the errors', async () => {
    const { app } = await signedInApp('token-1');
    const response = await publish(app, shareBody({ format: 'что-то своё' } as unknown as DocumentState), {
      token: 'token-1',
    });

    expect(response.statusCode).toBe(400);
    expect(response.json().error.code).toBe('invalid-document');
    expect(response.json().error.details).toEqual([{ path: 'format', message: expect.any(String) }]);
    expect(await countShares()).toEqual({ shares: 0, payloads: 0 });
  });

  it('rejects a publication record of an unknown format', async () => {
    const { app } = await signedInApp('token-1');
    const response = await publish(app, shareBody(document(), { version: 2 }), { token: 'token-1' });

    expect(response.statusCode).toBe(400);
    expect(response.json().error.code).toBe('invalid-document');
  });

  it('rejects a work above the cloud limit', async () => {
    const { app } = await signedInApp('token-1');
    // The size is computed from the constant, not from a number: the limit changes, and a test
    // that knows it by heart would silently turn into a check of the happy path after the next
    // raise. Cyrillic is two bytes per character, so half the limit in characters is the limit
    // in bytes; one extra character goes over it while staying far from the request body limit.
    const huge = document({
      statement: { mode: 'plain', text: 'я'.repeat(CLOUD_PAYLOAD_MAX_BYTES / 2 + 1), edited: true },
    });
    const response = await publish(app, shareBody(huge), { token: 'token-1' });

    expect(response.statusCode).toBe(413);
    expect(response.json().error.code).toBe('payload-too-large');
    expect(await countShares()).toEqual({ shares: 0, payloads: 0 });
  });

  it('rejects a title above the cloud limit', async () => {
    const { app } = await signedInApp('token-1');
    // Half the limit in two-byte characters is exactly the limit; one character more is over it.
    const title = 'я'.repeat(CLOUD_TITLE_MAX_BYTES / 2 + 1);
    const response = await publish(app, shareBody(document(), { title }), { token: 'token-1' });

    expect(response.statusCode).toBe(413);
    expect(response.json().error.code).toBe('title-too-large');
  });

  it('does not allow changing an already published snapshot even bypassing the route', async () => {
    const { app } = await signedInApp('token-1');
    await publish(app, shareBody(document()), { token: 'token-1' });

    // Immutability is held by the database, not by the agreement "we do not write UPDATE": there
    // is no route that would do it at all, but the ban must survive its appearance too.
    await expect(
      database.db.query('update shares set title = $1 where share_id = $2', ['Подменённое', SHARE_ID]),
    ).rejects.toThrow(/immutable/);
  });

  it('limits publications by time, not by number', async () => {
    // There is deliberately no quota on publications: it would be a wall that the teacher can
    // never take down. Growth is restrained by the rate limit — it releases by itself.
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
  it('gives a snapshot to anyone without sign-in', async () => {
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
    // The response goes into `ShareFetchOutcome.ready` — this is part of the contract, not a client detail.
    const outcome: ShareFetchOutcome = { kind: 'ready', record: record! };
    expect(stateFromShareFetch(SHARE_ID, outcome)).toEqual({
      kind: 'ready',
      document: published,
      title: 'Сечение куба',
    });
  });

  it('answers 404 for a nonexistent snapshot — the only reason for its absence', async () => {
    const app = await createTestApp(database.db);
    const response = await app.inject({ method: 'GET', url: `/api/shares/${OTHER_SHARE_ID}` });

    expect(response.statusCode).toBe(404);
    expect(response.json().error.code).toBe('not-found');
    expect(stateFromShareFetch(OTHER_SHARE_ID, { kind: 'not-found' })).toEqual({
      kind: 'not-found',
      shareId: OTHER_SHARE_ID,
    });
  });

  it('knows no revocation: a snapshot survives any attempt to remove it', async () => {
    // The successor of the case "the owner deletes their publication" from the Firestore rules:
    // there is no revocation any more (D-026), so what is checked is not a refusal code but that
    // the link keeps opening. A link handed to a class cannot stop working for any reason —
    // including the author's wish.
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

  it('rejects a corrupted link address', async () => {
    const app = await createTestApp(database.db);
    const response = await app.inject({ method: 'GET', url: '/api/shares/не-адрес' });

    expect(response.statusCode).toBe(400);
    expect(response.json().error.code).toBe('invalid-share-id');
  });
});

describe('GET /api/shares', () => {
  it('lists only one\'s own snapshots and does not give out their content', async () => {
    const mine = await signedInApp('token-1');
    await publish(mine.app, shareBody(document()), { token: 'token-1' });
    await publish(mine.app, shareBody(document(), { shareId: OTHER_SHARE_ID, title: 'Пирамида', createdAt: '2026-08-11T10:44:00.000Z' }), { token: 'token-1' });

    const stranger = await signedInApp('token-2');
    await publish(stranger.app, shareBody(document(), { shareId: 'zZ9yY8xX7wW6vV5u', title: 'Чужая' }), {
      token: 'token-2',
    });

    const response = await mine.app.inject({ method: 'GET', url: '/api/shares', cookies: { session: 'token-1' } });

    expect(response.statusCode).toBe(200);
    // The order is set by the server: `created_at desc`. The content is not in the list at all.
    expect(response.json()).toEqual({
      shares: [
        { shareId: OTHER_SHARE_ID, title: 'Пирамида', createdAt: '2026-08-11T10:44:00.000Z' },
        { shareId: SHARE_ID, title: 'Сечение куба', createdAt: CREATED_AT },
      ],
    });
    expect(response.body).not.toContain('Чужая');
    expect(response.body).not.toContain('stereometry-document');
  });

  it('does not list snapshots to an anonymous request', async () => {
    const { app } = await signedInApp('token-1');
    await publish(app, shareBody(document()), { token: 'token-1' });

    // A random `shareId` protects a snapshot only as long as the collection cannot be
    // enumerated, so a list without sign-in does not exist even empty.
    const response = await app.inject({ method: 'GET', url: '/api/shares' });

    expect(response.statusCode).toBe(401);
    expect(response.json().error.code).toBe('unauthenticated');
  });

  it('does not let someone else\'s list be requested by an address parameter', async () => {
    // In Firestore the list was a query filter, and the rule had to check the filter itself
    // («rules are not filters»). Here there is one filter and it is not chosen by the client:
    // the owner is taken from the session, and any address parameter does not affect the selection.
    const stranger = await signedInApp('token-2');
    await publish(stranger.app, shareBody(document(), { title: 'Чужая' }), { token: 'token-2' });

    const mine = await signedInApp('token-1');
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

  it('returns an empty list, not a refusal, when there are no publications', async () => {
    const { app } = await signedInApp('token-1');
    const response = await app.inject({ method: 'GET', url: '/api/shares', cookies: { session: 'token-1' } });

    expect([response.statusCode, response.json()]).toEqual([200, { shares: [] }]);
  });
});

describe('account deletion', () => {
  it('leaves the link working and does not give it to anyone\'s list', async () => {
    // "The link will not stop working for any reason" — the teacher leaving the platform is a
    // reason too. The owner is nulled (`on delete set null`, migration `0003`), the snapshot stays.
    const owner = await signedInApp('token-1');
    await publish(owner.app, shareBody(document()), { token: 'token-1' });
    await database.db.query('delete from users where id = $1', [owner.userId]);

    const reader = await createTestApp(database.db);
    const byLink = await reader.inject({ method: 'GET', url: `/api/shares/${SHARE_ID}` });
    expect(byLink.statusCode).toBe(200);
    expect(byLink.json().title).toBe('Сечение куба');

    // An anonymized snapshot is in nobody's list — including the new owner of the platform.
    const stranger = await signedInApp('token-2');
    const listed = await stranger.app.inject({ method: 'GET', url: '/api/shares', cookies: { session: 'token-2' } });
    expect(listed.json()).toEqual({ shares: [] });
  });

  it('does not give a freed address to another teacher', async () => {
    const owner = await signedInApp('token-1');
    await publish(owner.app, shareBody(document()), { token: 'token-1' });
    await database.db.query('delete from users where id = $1', [owner.userId]);

    const stranger = await signedInApp('token-2');
    const response = await publish(stranger.app, shareBody(document(), { title: 'Моя работа' }), { token: 'token-2' });

    // The address is taken for good: the snapshot that took it keeps opening by link, and its
    // content cannot be replaced, exactly as with a live account.
    expect(response.statusCode).toBe(409);
    expect(response.json().error.code).toBe('share-exists');
    const stored = await database.db.query('select owner_id, title from shares');
    expect(stored.rows).toEqual([{ owner_id: null, title: 'Сечение куба' }]);
  });
});

describe('content deduplication', () => {
  it('stores one body for two publications of the same scene', async () => {
    // A typical scenario: published, noticed a typo in the address, published again.
    const { app } = await signedInApp('token-1');
    const published = document();

    await publish(app, shareBody(published), { token: 'token-1' });
    await publish(app, shareBody(published, { shareId: OTHER_SHARE_ID }), { token: 'token-1' });

    expect(await countShares()).toEqual({ shares: 2, payloads: 1 });
  });

  it('does not merge different works', async () => {
    const { app } = await signedInApp('token-1');
    const first = document();
    const second = document({ scene: { ...first.scene, title: 'Пирамида' } });

    await publish(app, shareBody(first), { token: 'token-1' });
    await publish(app, shareBody(second, { shareId: OTHER_SHARE_ID }), { token: 'token-1' });

    expect(await countShares()).toEqual({ shares: 2, payloads: 2 });
  });

  it('gives each snapshot exactly its own content', async () => {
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
