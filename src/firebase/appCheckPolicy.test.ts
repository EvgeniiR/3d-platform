import { describe, expect, it } from 'vitest';
import { shouldEnableAppCheck, type AppCheckPolicyInput } from './appCheckPolicy';

const hosted: AppCheckPolicyInput = {
  enabled: true,
  siteKey: 'enterprise-site-key',
  firebaseReady: true,
  emulators: false,
  mode: 'production',
  protocol: 'https:',
  hostname: 'd-platform-bf8f2.web.app',
};

describe('App Check bootstrap policy', () => {
  it('включает Enterprise provider на явно настроенном HTTPS-хостинге', () => {
    expect(shouldEnableAppCheck(hosted)).toBe(true);
  });

  it.each([
    ['offline Firebase config', { firebaseReady: false }],
    ['explicitly disabled', { enabled: false }],
    ['missing site key', { siteKey: '' }],
    ['emulator', { emulators: true }],
    ['test mode', { mode: 'test' }],
    ['file build', { protocol: 'file:', hostname: '' }],
    ['localhost', { hostname: 'localhost' }],
    ['loopback', { hostname: '127.0.0.1' }],
  ])('не запускается: %s', (_name, change) => {
    expect(shouldEnableAppCheck({ ...hosted, ...change })).toBe(false);
  });
});
