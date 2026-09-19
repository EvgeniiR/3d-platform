import { describe, expect, it } from 'vitest';

import { createTestApp, useTestDatabase } from './testing/harness';

const database = useTestDatabase();
const SAME_ORIGIN = { origin: 'http://localhost:5173' };

describe('anonymous telemetry', () => {
  it('increments only a fixed daily aggregate', async () => {
    const app = await createTestApp(database.db);
    for (let index = 0; index < 2; index += 1) {
      const response = await app.inject({
        method: 'POST', url: '/api/telemetry', headers: { ...SAME_ORIGIN, 'content-type': 'application/json' },
        payload: { event: 'application-opened' },
      });
      expect(response.statusCode).toBe(204);
      expect(response.body).toBe('');
    }

    const totals = await database.db.query<{ event: string; count: number }>('select event, count from telemetry_daily');
    expect(totals.rows).toEqual([{ event: 'application-opened', count: 2 }]);
  });

  it('rejects unknown events and any extra field', async () => {
    const app = await createTestApp(database.db);
    for (const payload of [
      { event: 'unknown' },
      { event: 'application-opened', sceneId: 'scene_1' },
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
