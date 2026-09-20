import { describe, expect, it } from 'vitest';

import { createTestApp, useTestDatabase } from './testing/harness';

const database = useTestDatabase();
const SAME_ORIGIN = { origin: 'http://localhost:5173' };
const BROWSER_ID = '96311f90-8d5f-4f16-afc2-fd0269db5c3f';

describe('anonymous telemetry', () => {
  it('increments a fixed daily aggregate and hashes one active browser per day', async () => {
    const app = await createTestApp(database.db);
    for (let index = 0; index < 2; index += 1) {
      const response = await app.inject({
        method: 'POST', url: '/api/telemetry', headers: { ...SAME_ORIGIN, 'content-type': 'application/json' },
        payload: { event: 'scene-edited', browserId: BROWSER_ID },
      });
      expect(response.statusCode).toBe(204);
      expect(response.body).toBe('');
    }
    await app.inject({
      method: 'POST', url: '/api/telemetry', headers: { ...SAME_ORIGIN, 'content-type': 'application/json' },
      payload: { event: 'solution-prepared', browserId: BROWSER_ID },
    });

    const totals = await database.db.query<{ event: string; count: number }>('select event, count from telemetry_daily order by event');
    expect(totals.rows).toEqual([{ event: 'scene-edited', count: 2 }, { event: 'solution-prepared', count: 1 }]);
    const browsers = await database.db.query<{ bytes: number }>('select octet_length(browser_hash) as bytes from telemetry_active_browsers');
    expect(browsers.rows).toEqual([{ bytes: 32 }]);
  });

  it('rejects unknown events, identifiers on a page opening, and arbitrary fields', async () => {
    const app = await createTestApp(database.db);
    for (const payload of [
      { event: 'unknown' },
      { event: 'application-opened', browserId: BROWSER_ID },
      { event: 'scene-edited', browserId: 'not-a-random-browser-id' },
      { event: 'scene-edited', browserId: BROWSER_ID, sceneId: 'scene_1' },
      {},
    ]) {
      const response = await app.inject({
        method: 'POST', url: '/api/telemetry', headers: { ...SAME_ORIGIN, 'content-type': 'application/json' }, payload,
      });
      expect(response.statusCode).toBe(400);
      expect(response.json().error.code).toBe('invalid-telemetry');
    }
  });

  it('requires the platform origin', async () => {
    const app = await createTestApp(database.db);
    const response = await app.inject({
      method: 'POST', url: '/api/telemetry', headers: { 'content-type': 'application/json' }, payload: { event: 'application-opened' },
    });
    expect(response.statusCode).toBe(403);
    expect(response.json().error.code).toBe('forbidden-origin');
  });
});
