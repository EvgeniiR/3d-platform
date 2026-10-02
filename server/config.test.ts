import { describe, expect, it } from 'vitest';

import { loadConfig } from './config';

const COMPLETE = {
  DATABASE_URL: 'postgres://api@localhost/platform',
  PUBLIC_ORIGIN: 'https://example.org',
};

describe('loadConfig', () => {
  it('fills in reasonable defaults for a complete required set', () => {
    const config = loadConfig({ ...COMPLETE });
    expect(config).toEqual({
      nodeEnv: 'development',
      host: '127.0.0.1',
      port: 3000,
      logLevel: 'info',
      databaseUrl: COMPLETE.DATABASE_URL,
      publicOrigin: COMPLETE.PUBLIC_ORIGIN,
      adminEmail: null,
      geoDatabase: null,
      // Mail is not configured — letters will go to the log; that must not be the case on a production machine.
      mail: null,
    });
  });

  it('normalizes the optional analytics administrator address', () => {
    expect(loadConfig({ ...COMPLETE, ADMIN_EMAIL: ' Admin@Example.org ' }).adminEmail).toBe('admin@example.org');
    expect(() => loadConfig({ ...COMPLETE, ADMIN_EMAIL: 'not-an-email' })).toThrow(/ADMIN_EMAIL/);
  });

  it('treats an empty location database path as no location lookup', () => {
    expect(loadConfig({ ...COMPLETE, GEOIP_DATABASE: ' /app/geo/city.mmdb ' }).geoDatabase).toBe('/app/geo/city.mmdb');
    expect(loadConfig({ ...COMPLETE, GEOIP_DATABASE: '  ' }).geoDatabase).toBeNull();
  });

  it('fails at once and names all the missing variables together', () => {
    // Fixing the environment must not turn into a loop of "started it — learned about the next one".
    expect(() => loadConfig({})).toThrow(/DATABASE_URL is not set[\s\S]*PUBLIC_ORIGIN is not set/);
  });

  it('does not accept an empty string as a set variable', () => {
    expect(() => loadConfig({ ...COMPLETE, DATABASE_URL: '   ' })).toThrow(/DATABASE_URL is not set/);
  });

  it('requires PUBLIC_ORIGIN to be an origin and not a page address', () => {
    for (const value of ['example.org', 'https://example.org/', 'https://example.org/app', 'ftp://example.org']) {
      expect(() => loadConfig({ ...COMPLETE, PUBLIC_ORIGIN: value })).toThrow(/PUBLIC_ORIGIN/);
    }
  });

  it('rejects an unusable port and an unknown log level', () => {
    expect(() => loadConfig({ ...COMPLETE, PORT: '0' })).toThrow(/PORT/);
    expect(() => loadConfig({ ...COMPLETE, PORT: 'eight' })).toThrow(/PORT/);
    expect(() => loadConfig({ ...COMPLETE, LOG_LEVEL: 'verbose' })).toThrow(/LOG_LEVEL/);
  });
});
