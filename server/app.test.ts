import { describe, expect, it } from 'vitest';

import { ApiError, INTERNAL_ERROR_MESSAGE } from './errors';
import { DOCUMENT_READS_PER_MINUTE, DOCUMENT_WRITES_PER_MINUTE } from './rateLimit';
import { TEST_CONFIG, createTestApp, useTestDatabase } from './testing/harness';

type InjectMethod = 'GET' | 'POST' | 'PUT' | 'DELETE';

const database = useTestDatabase();

/** The header that the browser itself sets on a mutating request. See `./requestOrigin.ts`. */
const SAME_ORIGIN = { origin: TEST_CONFIG.publicOrigin };

/** All mutating routes of the contract: the origin rule must cover every one. */
const MUTATING_ROUTES: [InjectMethod, string][] = [
  ['PUT', '/api/scenes/scene_1'],
  ['DELETE', '/api/scenes/scene_1'],
  ['PUT', '/api/draft'],
  ['POST', '/api/shares'],
  ['POST', '/api/auth/logout'],
];

describe('application', () => {
  it('answers the liveness check and confirms the connection to the database', async () => {
    const app = await createTestApp(database.db);
    const response = await app.inject({ method: 'GET', url: '/api/health' });
    expect(response.statusCode).toBe(200);
    expect(response.json()).toEqual({ status: 'ok' });
    expect(response.headers['content-type']).toContain('application/json');
  });

  it('returns an unknown path under /api as JSON, not as markup', async () => {
    const app = await createTestApp(database.db);
    const response = await app.inject({ method: 'GET', url: '/api/nothing-here' });
    expect(response.statusCode).toBe(404);
    expect(response.headers['content-type']).toContain('application/json');
    expect(response.json()).toEqual({ error: { code: 'not-found', message: expect.any(String) } });
  });

  /**
   * The client does not receive these responses — it sends what the contract describes. They
   * are received by whoever writes a client, and the difference between "mistyped the address"
   * and "mixed up the method" saves them half an hour. It also checks that the text about a
   * snapshot link is not given for addresses that have nothing to do with publications.
   */
  it('tells an unknown address from a wrong method on a known one', async () => {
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

  it('declares all the routes of the contract and leaves none as a stub', async () => {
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
      // The route is registered: an unknown path under /api gives 404 `not-found` (see the
      // neighboring test), while `not-implemented` would remain from a scaffolding stub.
      expect([url, response.statusCode]).not.toEqual([url, 501]);
      const code = response.statusCode === 204 ? null : (response.json().error?.code ?? null);
      expect([url, code]).not.toEqual([url, 'not-implemented']);
      // `not-found` here is not a sign of an unregistered route: for public reading of a
      // snapshot it is a legitimate answer about the snapshot itself. For the other paths it
      // would mean the request fell into the unknown-path handler.
      if (!url.startsWith('/api/shares/')) {
        expect([url, code]).not.toEqual([url, 'not-found']);
      }
    }
  });

  /**
   * An application-level invariant, not of a single area: a route that forgot to ask for the
   * session is someone else's library handed to an anonymous visitor. Only GET is checked: for
   * PUT and POST the body parsing and the origin check fire before the session, and the
   * response code there is legitimately different.
   */
  it('does not give out account data without a session', async () => {
    const app = await createTestApp(database.db);
    for (const url of ['/api/scenes', '/api/draft', '/api/shares', '/api/auth/me']) {
      const response = await app.inject({ method: 'GET', url });
      expect([url, response.statusCode]).toEqual([url, 401]);
      expect([url, response.json().error.code]).toEqual([url, 'unauthenticated']);
    }
  });

  it('returns a thrown ApiError in the common body shape', async () => {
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

  it('does not let the details of an internal failure out, but writes them to the log', async () => {
    const logged: string[] = [];
    const app = await createTestApp(database.db, {
      logger: { level: 'error', stream: { write: (line: string) => void logged.push(line) } },
    });
    app.get('/api/test-broken', async () => {
      throw new Error('database password qwerty, table sessions');
    });

    const response = await app.inject({ method: 'GET', url: '/api/test-broken' });
    expect(response.statusCode).toBe(500);
    expect(response.json()).toEqual({ error: { code: 'internal', message: INTERNAL_ERROR_MESSAGE } });
    expect(response.body).not.toContain('qwerty');
    expect(logged.join('\n')).toContain('qwerty');
  });

  it('logs a request by method and path only, and does not log the liveness check', async () => {
    const logged: string[] = [];
    const app = await createTestApp(database.db, {
      logger: { level: 'info', stream: { write: (line: string) => void logged.push(line) } },
    });

    await app.inject({ method: 'GET', url: '/api/health', remoteAddress: '203.0.113.7' });
    expect(logged).toEqual([]);

    await app.inject({ method: 'GET', url: '/api/locale', remoteAddress: '203.0.113.7' });
    const lines = logged.map((line) => JSON.parse(line) as { req?: Record<string, unknown> });
    const incoming = lines.find((line) => line.req !== undefined);
    expect(incoming?.req).toEqual({ method: 'GET', url: '/api/locale' });
    expect(logged.join('\n')).not.toContain('203.0.113.7');
  });

  /**
   * The origin header in these three requests is not decoration: the check stands on
   * `onRequest`, that is **before** the body is parsed, and a request without it does not reach
   * the parsing at all. A real browser always sends this header, so a request without it is not
   * a "corrupted body from its own page" but a foreign request, and its code is different by construction.
   */
  it('turns corrupted JSON into a contract error, not a server failure', async () => {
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

  it("rejects a non-JSON body with the contract code, not Fastify's native 415", async () => {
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

  it('cuts off a body over the request limit', async () => {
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
 * The origin check is an application-level rule, not of an area: it used to live as three
 * independent copies in authentication, documents and publications, and a handler that forgot
 * to call it would have given nothing away. Here it is checked against the whole list of
 * routes, so that a new mutating route either falls under the rule or breaks this test.
 */
describe('origin of a mutating request', () => {
  it('rejects any mutating route without origin headers', async () => {
    const app = await createTestApp(database.db);
    for (const [method, url] of MUTATING_ROUTES) {
      const response = await app.inject({ method, url });
      expect([method, url, response.statusCode]).toEqual([method, url, 403]);
      expect([url, response.json().error.code]).toEqual([url, 'forbidden-origin']);
    }
  });

  it('rejects a mutating route from a foreign origin', async () => {
    const app = await createTestApp(database.db);
    for (const [method, url] of MUTATING_ROUTES) {
      const response = await app.inject({ method, url, headers: { origin: 'https://attacker.example' } });
      expect([method, url, response.statusCode]).toEqual([method, url, 403]);
    }
  });

  it('lets through a request from its own origin and a request with Sec-Fetch-Site: same-origin', async () => {
    const app = await createTestApp(database.db);
    // Further on the request runs into the absence of a session or a precondition — what matters is that it is not a 403.
    for (const headers of [SAME_ORIGIN, { 'sec-fetch-site': 'same-origin' }]) {
      for (const [method, url] of MUTATING_ROUTES) {
        const response = await app.inject({ method, url, headers });
        expect([method, url, response.statusCode]).not.toEqual([method, url, 403]);
      }
    }
  });

  it('does not touch reads: without origin headers they answer in their own way', async () => {
    const app = await createTestApp(database.db);
    for (const url of ['/api/health', '/api/scenes', '/api/draft', '/api/shares', '/api/auth/me']) {
      const response = await app.inject({ method: 'GET', url });
      expect([url, response.statusCode]).not.toEqual([url, 403]);
    }
  });

  /**
   * The return from the provider is a navigation made by the provider itself: it has no
   * platform origin header and cannot have one. The rule is by method, not by a list of
   * routes, exactly for this reason: `GET` never falls under it.
   */
  it('lets the OAuth return through without origin headers right up to the handler', async () => {
    const app = await createTestApp(database.db);
    const response = await app.inject({ method: 'GET', url: '/api/auth/google/callback?code=x&state=y' });
    // The answer here is the route's refusal (in this file the providers are not configured), not
    // the hook's refusal: what matters is that the request reached the route. The full sign-in
    // with this same return and without a single origin header is in `routes/auth.test.ts`.
    expect(response.statusCode).not.toBe(403);
    expect(response.json().error.code).toBe('unknown-provider');
  });
});

describe('rate limits', () => {
  it('limits document reads and counts writes separately', async () => {
    const app = await createTestApp(database.db);
    // The key of an anonymous request is the address; no session is needed here, the limit stands before the handler.
    for (let index = 0; index < DOCUMENT_READS_PER_MINUTE; index += 1) {
      const allowed = await app.inject({ method: 'GET', url: '/api/scenes' });
      expect([index, allowed.statusCode]).toEqual([index, 401]);
    }

    const limited = await app.inject({ method: 'GET', url: '/api/scenes' });
    expect(limited.statusCode).toBe(429);
    expect(limited.json().error.code).toBe('rate-limited');
    // The contract requires the period in a header: the client shows it to a person verbatim.
    expect(limited.headers['retry-after']).toBeDefined();

    // Writes are a separate group with its own limit, four times larger: an exhausted read must
    // not close the sending of work, otherwise one looping pull would lock out the push.
    const write = () =>
      app.inject({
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
