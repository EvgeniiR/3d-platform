import { describe, expect, it } from 'vitest';

import { loadConfig } from './config';

const COMPLETE = {
  DATABASE_URL: 'postgres://api@localhost/platform',
  PUBLIC_ORIGIN: 'https://example.org',
};

describe('loadConfig', () => {
  it('заполняет разумные умолчания при полном обязательном наборе', () => {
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
      // Почта не задана — письма уйдут в журнал; на боевой машине так быть не должно.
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

  it('падает сразу и называет все недостающие переменные разом', () => {
    // Правка окружения не должна превращаться в цикл «запустил — узнал про следующую».
    expect(() => loadConfig({})).toThrow(/DATABASE_URL не задана[\s\S]*PUBLIC_ORIGIN не задана/);
  });

  it('не принимает пустую строку за заданную переменную', () => {
    expect(() => loadConfig({ ...COMPLETE, DATABASE_URL: '   ' })).toThrow(/DATABASE_URL не задана/);
  });

  it('требует, чтобы PUBLIC_ORIGIN был origin, а не адресом страницы', () => {
    for (const value of ['example.org', 'https://example.org/', 'https://example.org/app', 'ftp://example.org']) {
      expect(() => loadConfig({ ...COMPLETE, PUBLIC_ORIGIN: value })).toThrow(/PUBLIC_ORIGIN/);
    }
  });

  it('отвергает непригодный порт и неизвестный уровень журнала', () => {
    expect(() => loadConfig({ ...COMPLETE, PORT: '0' })).toThrow(/PORT/);
    expect(() => loadConfig({ ...COMPLETE, PORT: 'восемь' })).toThrow(/PORT/);
    expect(() => loadConfig({ ...COMPLETE, LOG_LEVEL: 'подробно' })).toThrow(/LOG_LEVEL/);
  });
});
