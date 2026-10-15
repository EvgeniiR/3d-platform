import { describe, expect, it, vi } from 'vitest';

import type { Locator } from './geo';
import { recordTelemetry } from './telemetry';
import { createTestApp, useTestDatabase } from './testing/harness';

const database = useTestDatabase();
const SAME_ORIGIN = { origin: 'http://localhost:5173' };
const BROWSER_ID = '96311f90-8d5f-4f16-afc2-fd0269db5c3f';
const CHROME = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/139.0.0.0 Safari/537.36';

function send(app: Awaited<ReturnType<typeof createTestApp>>, payload: unknown, address = '85.140.1.1', userAgent = CHROME) {
  return app.inject({
    method: 'POST',
    url: '/api/telemetry',
    headers: { ...SAME_ORIGIN, 'content-type': 'application/json', 'x-forwarded-for': address, 'user-agent': userAgent },
    payload: payload as Record<string, unknown>,
  });
}

async function totals(): Promise<{ event: string; count: number }[]> {
  return (await database.db.query<{ event: string; count: number }>('select event, count from telemetry_daily order by event')).rows;
}

interface VisitorRow {
  bytes: number;
  country: string | null;
  region: string | null;
}

async function visitors(): Promise<VisitorRow[]> {
  const result = await database.db.query<VisitorRow>(
    'select octet_length(browser_hash) as bytes, country, region from telemetry_visitors order by country',
  );
  return result.rows;
}

describe('anonymous telemetry', () => {
  it('increments a fixed daily aggregate and keeps one located visitor per browser and day', async () => {
    const locate = vi.fn<Locator>(() => ({ country: 'RU', region: 'Tatarstan Republic' }));
    const app = await createTestApp(database.db, { locate });

    for (const event of ['application-opened', 'scene-edited', 'scene-edited', 'solution-prepared']) {
      const response = await send(app, { event, browserId: BROWSER_ID });
      expect(response.statusCode).toBe(204);
      expect(response.body).toBe('');
    }

    expect(await totals()).toEqual([
      { event: 'application-opened', count: 1 },
      { event: 'scene-edited', count: 2 },
      { event: 'solution-prepared', count: 1 },
    ]);
    expect(await visitors()).toEqual([{ bytes: 32, country: 'RU', region: 'Tatarstan Republic' }]);
    expect(locate).toHaveBeenCalledWith('85.140.1.1');
  });

  it('counts an old client without a browser token in totals only', async () => {
    const locate = vi.fn<Locator>(() => ({ country: 'RU', region: null }));
    const app = await createTestApp(database.db, { locate });

    expect((await send(app, { event: 'application-opened' })).statusCode).toBe(204);

    expect(await visitors()).toEqual([]);
    expect(locate).not.toHaveBeenCalled();
  });

  it('keeps the first known location of the day and lets a later one fill only a gap', async () => {
    await recordTelemetry(database.db, 'application-opened', { browserId: BROWSER_ID, location: null });
    await recordTelemetry(database.db, 'scene-edited', { browserId: BROWSER_ID, location: { country: 'RU', region: 'Moscow' } });
    await recordTelemetry(database.db, 'share-created', { browserId: BROWSER_ID, location: { country: 'NL', region: 'North Holland' } });

    expect(await visitors()).toEqual([{ bytes: 32, country: 'RU', region: 'Moscow' }]);
  });

  it('answers crawlers and scripts like a browser but records nothing from them', async () => {
    const app = await createTestApp(database.db);
    for (const agent of [
      'Mozilla/5.0 (compatible; YandexBot/3.0; +http://yandex.com/bots)',
      'Mozilla/5.0 AppleWebKit/537.36 (KHTML, like Gecko; compatible; Googlebot/2.1; +http://www.google.com/bot.html) Chrome/139.0.0.0 Safari/537.36',
      'Mozilla/5.0 (compatible; YandexRenderResourcesBot/1.0; +http://yandex.com/bots)',
      'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) HeadlessChrome/139.0.0.0 Safari/537.36',
      'Mozilla/5.0 (Linux; Android 11; moto g power (2022)) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/139.0.0.0 Mobile Safari/537.36 Chrome-Lighthouse',
      'facebookexternalhit/1.1 (+http://www.facebook.com/externalhit_uatext.php)',
      'TelegramBot (like TwitterBot)',
      '',
    ]) {
      const response = await send(app, { event: 'application-opened', browserId: BROWSER_ID }, '85.140.1.1', agent);
      expect(response.statusCode, agent).toBe(204);
    }
    expect(await totals()).toEqual([]);
    expect(await visitors()).toEqual([]);
  });

  it('counts ordinary browsers whose agent only resembles a crawler', async () => {
    const app = await createTestApp(database.db);
    for (const agent of [
      CHROME,
      'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/138.0.0.0 YaBrowser/25.8.0.0 Safari/537.36',
      'Mozilla/5.0 (Linux; Android 12; Cubot X70) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/139.0.0.0 Mobile Safari/537.36',
      'Mozilla/5.0 (iPad; CPU OS 18_6 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.6 Mobile/15E148 Safari/604.1',
    ]) {
      expect((await send(app, { event: 'application-opened' }, '85.140.1.1', agent)).statusCode).toBe(204);
    }
    expect(await totals()).toEqual([{ event: 'application-opened', count: 4 }]);
  });

  it('rejects unknown events, malformed browser tokens, and arbitrary fields', async () => {
    const app = await createTestApp(database.db);
    for (const payload of [
      { event: 'unknown' },
      { event: 'scene-edited', browserId: 'not-a-random-browser-id' },
      { event: 'application-opened', browserId: null },
      { event: 'scene-edited', browserId: BROWSER_ID, sceneId: 'scene_1' },
      {},
    ]) {
      const response = await send(app, payload);
      expect(response.statusCode).toBe(400);
      expect(response.json().error.code).toBe('invalid-telemetry');
    }
  });

  it('requires the platform origin', async () => {
    const app = await createTestApp(database.db);
    const response = await app.inject({
      method: 'POST',
      url: '/api/telemetry',
      headers: { 'content-type': 'application/json' },
      payload: { event: 'application-opened' },
    });
    expect(response.statusCode).toBe(403);
    expect(response.json().error.code).toBe('forbidden-origin');
  });
});
