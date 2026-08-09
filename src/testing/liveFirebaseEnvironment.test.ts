import { describe, expect, it } from 'vitest';
import {
  LIVE_FIREBASE_PROJECT_ID,
  validateLiveFirebaseEnvironment,
} from '../../scripts/live-firebase-env';

const valid = {
  LIVE_FIREBASE_PROJECT_ID,
  LIVE_FIREBASE_BASE_URL: 'https://geo-platform.web.app',
  LIVE_FIREBASE_APP_CHECK_MODE: 'observe',
  LIVE_FIREBASE_ACCOUNT_A_EMAIL: 'teacher-a@school-one.edu',
  LIVE_FIREBASE_ACCOUNT_A_PASSWORD: 'password-a',
  LIVE_FIREBASE_ACCOUNT_B_EMAIL: 'teacher-b@school-two.edu',
  LIVE_FIREBASE_ACCOUNT_B_PASSWORD: 'password-b',
};

describe('live Firebase environment gate', () => {
  it('accepts only the expected hosted project and two distinct real accounts', () => {
    const result = validateLiveFirebaseEnvironment(valid, LIVE_FIREBASE_PROJECT_ID);
    expect(result.baseURL).toBe('https://geo-platform.web.app');
    expect(result.appCheckMode).toBe('observe');
  });

  it('accepts only the exact administratively verified managed smoke-account contract', () => {
    const result = validateLiveFirebaseEnvironment({
      ...valid,
      LIVE_FIREBASE_ACCOUNT_A_EMAIL: 'f1-smoke-a-0123456789@example.test',
      LIVE_FIREBASE_ACCOUNT_B_EMAIL: 'f1-smoke-b-abcdef0123@example.test',
    }, LIVE_FIREBASE_PROJECT_ID);
    expect(result.accountA.email).toMatch(/^f1-smoke-a-/);
    expect(result.accountB.email).toMatch(/^f1-smoke-b-/);
  });

  it.each([
    ['missing explicit run confirmation', valid, undefined],
    ['wrong project', { ...valid, LIVE_FIREBASE_PROJECT_ID: 'another-project' }, LIVE_FIREBASE_PROJECT_ID],
    ['non-HTTPS URL', { ...valid, LIVE_FIREBASE_BASE_URL: `http://${LIVE_FIREBASE_PROJECT_ID}.web.app` }, LIVE_FIREBASE_PROJECT_ID],
    ['foreign host', { ...valid, LIVE_FIREBASE_BASE_URL: 'https://example.org' }, LIVE_FIREBASE_PROJECT_ID],
    ['App Check enforcement', { ...valid, LIVE_FIREBASE_APP_CHECK_MODE: 'enforce' }, LIVE_FIREBASE_PROJECT_ID],
    ['placeholder account', { ...valid, LIVE_FIREBASE_ACCOUNT_A_EMAIL: 'alice@example.test' }, LIVE_FIREBASE_PROJECT_ID],
    ['managed account in wrong role', {
      ...valid,
      LIVE_FIREBASE_ACCOUNT_A_EMAIL: 'f1-smoke-b-0123456789@example.test',
    }, LIVE_FIREBASE_PROJECT_ID],
    ['same account twice', { ...valid, LIVE_FIREBASE_ACCOUNT_B_EMAIL: valid.LIVE_FIREBASE_ACCOUNT_A_EMAIL }, LIVE_FIREBASE_PROJECT_ID],
  ])('fails closed: %s', (_name, environment, confirmation) => {
    expect(() => validateLiveFirebaseEnvironment(environment, confirmation)).toThrow(/Live Firebase preflight/);
  });

  it.each([
    `https://${LIVE_FIREBASE_PROJECT_ID}.web.app`,
    `https://${LIVE_FIREBASE_PROJECT_ID}.firebaseapp.com`,
    'https://geo-platform.web.app',
    'https://geo-platform.firebaseapp.com',
  ])('accepts an approved Hosting site: %s', (baseURL) => {
    expect(validateLiveFirebaseEnvironment({ ...valid, LIVE_FIREBASE_BASE_URL: baseURL }, LIVE_FIREBASE_PROJECT_ID).baseURL)
      .toBe(baseURL);
  });
});
