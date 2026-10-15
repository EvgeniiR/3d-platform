import { describe, expect, it } from 'vitest';
import { createTestApp, useTestDatabase } from './testing/harness';

const database = useTestDatabase();

describe('anonymous language bootstrap and localized errors', () => {
  it('returns only the country from a local lookup without creating an account or cookie', async () => {
    const addresses: string[] = [];
    const app = await createTestApp(database.db, {
      locate: (address) => {
        addresses.push(address);
        return { country: 'EE', region: 'Harju County' };
      },
    });
    const response = await app.inject({ method: 'GET', url: '/api/locale', remoteAddress: '1.2.3.4' });
    expect(response.statusCode).toBe(200);
    expect(response.json()).toEqual({ country: 'EE' });
    expect(addresses).toEqual(['1.2.3.4']);
    expect(response.headers['cache-control']).toBe('private, no-store');
    expect(response.headers['set-cookie']).toBeUndefined();
  });

  it('returns an unknown country when the local database is unavailable', async () => {
    const app = await createTestApp(database.db);
    expect((await app.inject({ method: 'GET', url: '/api/locale' })).json()).toEqual({ country: null });
  });

  it('keeps concurrent English and Russian failures isolated and preserves error codes', async () => {
    const app = await createTestApp(database.db);
    const responses = await Promise.all(
      Array.from({ length: 12 }, (_, i) =>
        app.inject({
          method: 'GET',
          url: '/api/scenes',
          headers: { 'accept-language': i % 2 ? 'en-US' : 'ru-RU' },
        }),
      ),
    );
    for (const [index, response] of responses.entries()) {
      expect(response.statusCode).toBe(401);
      expect(response.json().error.code).toBe('unauthenticated');
      expect(response.headers.vary).toContain('Accept-Language');
      expect(response.headers['cache-control']).toBe('no-store');
      expect(/[А-Яа-яЁё]/.test(response.json().error.message)).toBe(index % 2 === 0);
    }
  });
});
