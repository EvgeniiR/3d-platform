import { loadEnv } from 'vite';

export const LIVE_FIREBASE_PROJECT_ID = 'd-platform-bf8f2';
export const LIVE_FIREBASE_APP_ID = '1:970564444031:web:a3ff5847f3fbad85d8844a';
export const LIVE_FIREBASE_RUN_CONFIRMATION = LIVE_FIREBASE_PROJECT_ID;

const ALLOWED_HOSTS = new Set([
  `${LIVE_FIREBASE_PROJECT_ID}.web.app`,
  `${LIVE_FIREBASE_PROJECT_ID}.firebaseapp.com`,
  'geo-platform.web.app',
  'geo-platform.firebaseapp.com',
]);

export interface LiveFirebaseEnvironment {
  baseURL: string;
  projectId: typeof LIVE_FIREBASE_PROJECT_ID;
  appCheckMode: 'observe';
  accountA: { email: string; password: string };
  accountB: { email: string; password: string };
}

function required(raw: Record<string, string>, name: string): string {
  const value = raw[name]?.trim();
  if (!value) throw new Error(`Live Firebase preflight: ${name} is required in ignored .env.live.local`);
  return value;
}

function account(
  raw: Record<string, string>,
  emailName: string,
  passwordName: string,
): { email: string; password: string } {
  const email = required(raw, emailName);
  const password = required(raw, passwordName);
  if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) {
    throw new Error(`Live Firebase preflight: ${emailName} must be an email address`);
  }
  const managedRole = emailName === 'LIVE_FIREBASE_ACCOUNT_A_EMAIL' ? 'a' : 'b';
  const managedSmokeAccount = new RegExp(`^f1-smoke-${managedRole}-[0-9a-f]{10}@example\\.test$`, 'i').test(email);
  if (!managedSmokeAccount && /(^|@)(example\.(com|org|net|test)|.+\.test)$/i.test(email)) {
    throw new Error(`Live Firebase preflight: ${emailName} must identify a real dedicated test account`);
  }
  if (password.length < 6) {
    throw new Error(`Live Firebase preflight: ${passwordName} must contain the account password`);
  }
  return { email, password };
}

export function validateLiveFirebaseEnvironment(
  raw: Record<string, string>,
  runConfirmation: string | undefined,
): LiveFirebaseEnvironment {
  if (runConfirmation !== LIVE_FIREBASE_RUN_CONFIRMATION) {
    throw new Error(
      `Live Firebase preflight: the suite is mutation-capable. Re-run with LIVE_FIREBASE_RUN=${LIVE_FIREBASE_RUN_CONFIRMATION} after the rollout gate is approved.`,
    );
  }

  const projectId = required(raw, 'LIVE_FIREBASE_PROJECT_ID');
  if (projectId !== LIVE_FIREBASE_PROJECT_ID) {
    throw new Error(`Live Firebase preflight: LIVE_FIREBASE_PROJECT_ID must equal ${LIVE_FIREBASE_PROJECT_ID}`);
  }

  const base = new URL(required(raw, 'LIVE_FIREBASE_BASE_URL'));
  if (base.protocol !== 'https:'
    || !ALLOWED_HOSTS.has(base.hostname)
    || base.username
    || base.password
    || (base.pathname !== '/' && base.pathname !== '')
    || base.search
    || base.hash) {
    throw new Error(
      `Live Firebase preflight: LIVE_FIREBASE_BASE_URL must be an approved HTTPS Firebase Hosting site for ${LIVE_FIREBASE_PROJECT_ID}`,
    );
  }

  const appCheckMode = required(raw, 'LIVE_FIREBASE_APP_CHECK_MODE');
  if (appCheckMode !== 'observe') {
    throw new Error('Live Firebase preflight: LIVE_FIREBASE_APP_CHECK_MODE must be observe; enforcement is a later rollout gate');
  }

  const accountA = account(raw, 'LIVE_FIREBASE_ACCOUNT_A_EMAIL', 'LIVE_FIREBASE_ACCOUNT_A_PASSWORD');
  const accountB = account(raw, 'LIVE_FIREBASE_ACCOUNT_B_EMAIL', 'LIVE_FIREBASE_ACCOUNT_B_PASSWORD');
  if (accountA.email.toLowerCase() === accountB.email.toLowerCase()) {
    throw new Error('Live Firebase preflight: account A and account B must be different verified users');
  }

  return {
    baseURL: base.origin,
    projectId: LIVE_FIREBASE_PROJECT_ID,
    appCheckMode: 'observe',
    accountA,
    accountB,
  };
}

export function loadLiveFirebaseEnvironment(): LiveFirebaseEnvironment {
  const raw = loadEnv('live', process.cwd(), 'LIVE_FIREBASE_');
  // The confirmation intentionally comes only from the invoking process, never
  // from .env.live.local: keeping credentials locally must not arm a prod run.
  return validateLiveFirebaseEnvironment(raw, process.env.LIVE_FIREBASE_RUN);
}
