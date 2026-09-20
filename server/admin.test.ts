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

describe('private analytics report', () => {
  it('returns only daily aggregate rows to the configured signed-in account', async () => {
    await recordTelemetry(database.db, 'application-opened');
    await recordTelemetry(database.db, 'application-opened');
    await recordTelemetry(database.db, 'scene-edited', BROWSER_ID);
    const app = await createTestApp(database.db, { config: { adminEmail: 'admin@example.test' } });
    const session = await signedIn('admin@example.test');

    const response = await app.inject({ method: 'GET', url: '/api/admin/telemetry?days=30', cookies: { session } });

    expect(response.statusCode).toBe(200);
    expect(response.headers['cache-control']).toBe('private, no-store');
    expect(response.json()).toEqual({
      days: 30,
      activeBrowsers: 1,
      rows: expect.arrayContaining([
        expect.objectContaining({ event: 'application-opened', count: '2' }),
        expect.objectContaining({ event: 'scene-edited', count: '1' }),
      ]),
    });
    expect(response.body).not.toContain('admin@example.test');
    expect(response.body).not.toContain('session-');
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
