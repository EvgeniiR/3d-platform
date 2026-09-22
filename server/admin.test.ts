import { createHash } from 'node:crypto';
import { describe, expect, it } from 'vitest';

import { recordTelemetry } from './telemetry';
import { createTestApp, useTestDatabase } from './testing/harness';

const database = useTestDatabase();
const BROWSER_ID = '96311f90-8d5f-4f16-afc2-fd0269db5c3f';

async function signedIn(email: string): Promise<string> {
  const user = await database.db.query<{ id: string }>(
    'insert into users (email, email_verified) values ($1, true) returning id', [email],
  );
  const token = `session-${email}`;
  await database.db.query(
    "insert into sessions (token_hash, user_id, expires_at) values ($1, $2, now() + interval '1 day')",
    [createHash('sha256').update(token, 'utf8').digest(), user.rows[0].id],
  );
  return token;
}

async function visitor(name: string, daysAgo: number, country: string | null, region: string | null): Promise<void> {
  await database.db.query(
    'insert into telemetry_visitors (day, browser_hash, country, region) values (current_date - $1::integer, $2, $3, $4)',
    [daysAgo, createHash('sha256').update(name, 'utf8').digest(), country, region],
  );
}

describe('private analytics report', () => {
  it('returns only daily aggregate rows to the configured signed-in account', async () => {
    await recordTelemetry(database.db, 'application-opened');
    await recordTelemetry(database.db, 'application-opened');
    await recordTelemetry(database.db, 'scene-edited', { browserId: BROWSER_ID, location: { country: 'RU', region: 'Moscow' } });
    const app = await createTestApp(database.db, { config: { adminEmail: 'admin@example.test' } });
    const session = await signedIn('admin@example.test');

    const response = await app.inject({ method: 'GET', url: '/api/admin/telemetry?days=30', cookies: { session } });

    expect(response.statusCode).toBe(200);
    expect(response.headers['cache-control']).toBe('private, no-store');
    expect(response.json()).toEqual({
      days: 30,
      rows: expect.arrayContaining([
        expect.objectContaining({ event: 'application-opened', count: '2' }),
        expect.objectContaining({ event: 'scene-edited', count: '1' }),
      ]),
      visitorWindows: [{ days: 7, visitors: 1 }, { days: 30, visitors: 1 }, { days: 90, visitors: 1 }],
      dailyVisitors: [{ day: expect.any(String), visitors: 1 }],
      places: [{ country: 'RU', region: 'Moscow', visitors: 1 }],
    });
    expect(response.body).not.toContain('admin@example.test');
    expect(response.body).not.toContain('session-');
    expect(response.body).not.toContain(BROWSER_ID);
  });

  it('counts distinct visitors per day, per rolling window, and once per place', async () => {
    await visitor('a', 0, 'RU', 'Moscow');
    await visitor('a', 10, 'NL', 'North Holland');
    await visitor('b', 20, 'RU', 'Tatarstan Republic');
    await visitor('c', 40, null, null);
    await visitor('d', 0, null, null);
    await visitor('d', 3, 'US', 'California');
    const app = await createTestApp(database.db, { config: { adminEmail: 'admin@example.test' } });
    const session = await signedIn('admin@example.test');

    const month = (await app.inject({ method: 'GET', url: '/api/admin/telemetry?days=30', cookies: { session } })).json();
    const quarter = (await app.inject({ method: 'GET', url: '/api/admin/telemetry?days=90', cookies: { session } })).json();

    expect(month.visitorWindows).toEqual([{ days: 7, visitors: 2 }, { days: 30, visitors: 3 }, { days: 90, visitors: 4 }]);
    expect(quarter.visitorWindows).toEqual(month.visitorWindows);
    expect(month.dailyVisitors.map((row: { visitors: number }) => row.visitors)).toEqual([1, 1, 1, 2]);
    expect(month.places).toEqual([
      { country: 'RU', region: 'Moscow', visitors: 1 },
      { country: 'RU', region: 'Tatarstan Republic', visitors: 1 },
      { country: 'US', region: 'California', visitors: 1 },
    ]);
    expect(quarter.places).toContainEqual({ country: null, region: null, visitors: 1 });
    expect(quarter.places.reduce((sum: number, place: { visitors: number }) => sum + place.visitors, 0)).toBe(4);
  });

  it('does not reveal the report to another account or an unconfigured server', async () => {
    const otherSession = await signedIn('other@example.test');
    const configured = await createTestApp(database.db, { config: { adminEmail: 'admin@example.test' } });
    const disabled = await createTestApp(database.db);

    expect((await configured.inject({ method: 'GET', url: '/api/admin/telemetry', cookies: { session: otherSession } })).statusCode).toBe(404);
    expect((await disabled.inject({ method: 'GET', url: '/api/admin/telemetry', cookies: { session: otherSession } })).statusCode).toBe(404);
  });

  it('rejects unsupported reporting periods', async () => {
    const app = await createTestApp(database.db, { config: { adminEmail: 'admin@example.test' } });
    const session = await signedIn('admin@example.test');

    const response = await app.inject({ method: 'GET', url: '/api/admin/telemetry?days=31', cookies: { session } });
    expect(response.statusCode).toBe(400);
    expect(response.json()).toMatchObject({ error: { code: 'invalid-telemetry' } });
  });
});
