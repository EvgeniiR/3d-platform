import { tr } from '../i18n/messages';
/**
 * Deterministic browser/integration boundary of the cloud.
 *
 * It exists only in a separate Playwright build: a single env flag is not enough, the Vite mode
 * `cloud-e2e` is required as well. An ordinary production build gets the constant false, and the
 * branches with the fake are dropped by the minifier.
 *
 * The UI, the IndexedDB repository and CloudSync stay real. Exactly two external boundaries are
 * replaced — sign-in and `CloudBackend` — so the test does not repeat the rules of the queue,
 * revisions or account namespace.
 *
 * The cloud boundary here is `MemoryCloudBackend`, that is, a full model of the contract with
 * conditional writes, tombstones and the `409` matrix. A fake backend that accepted any write
 * would stop being an honest model exactly at the place for the sake of which the migration was
 * undertaken.
 */
import type { AuthProvider, AuthUser } from '../auth/authService';
import type { CloudBackend } from '../app/cloud';
import type { ShareFetchOutcome } from '../app/share';
import {
  MemoryCloudBackend,
  cloudDraft,
  cloudScenes,
  emptyMemoryCloudAccount,
  readMemoryCloudShare,
  writeDraftElsewhere,
  type MemoryCloudAccount,
  type MemoryCloudShares,
} from './memoryCloud';

export const cloudE2eEnabled = import.meta.env.MODE === 'cloud-e2e'
  && import.meta.env.VITE_CLOUD_E2E === 'true';

type AuthListener = (user: AuthUser | null) => void;

let currentUser: AuthUser | null = null;
const authListeners = new Set<AuthListener>();

function assertEnabled(): void {
  if (!cloudE2eEnabled) throw new Error(tr("Cloud E2E seam недоступен в этой сборке"));
}

function emitAuth(): void {
  for (const listener of authListeners) listener(currentUser);
}

/**
 * Whom the provider returns. A real sign-in is a redirect to an external provider, which is
 * absent from the run, so the test sets the identity itself: `window.__cloudE2eIdentity` plays the
 * role of the account chosen in the consent screen. Without it the sign-in yields the same
 * teacher every time.
 */
const DEFAULT_IDENTITY = 'teacher@example.test';

function chosenIdentity(): string {
  const requested = typeof window === 'undefined'
    ? null
    : (window as typeof window & { __cloudE2eIdentity?: unknown }).__cloudE2eIdentity;
  return typeof requested === 'string' && requested.trim() ? requested.trim().toLowerCase() : DEFAULT_IDENTITY;
}

function userForIdentity(identity: string, provider: AuthProvider): AuthUser {
  // The test identity is set by an email address — the same way a real sign-in sets it.
  return {
    uid: `cloud-e2e:${identity}`,
    email: identity,
    emailVerified: true,
    hasPassword: false,
    providers: [provider],
  };
}

export function subscribeCloudE2eAuth(listener: AuthListener): () => void {
  assertEnabled();
  authListeners.add(listener);
  queueMicrotask(() => {
    if (authListeners.has(listener)) listener(currentUser);
  });
  return () => authListeners.delete(listener);
}

/** Return from the provider: the real redirect is replaced by an immediate consent result. */
export async function cloudE2eSignIn(provider: AuthProvider): Promise<AuthUser> {
  assertEnabled();
  currentUser = userForIdentity(chosenIdentity(), provider);
  emitAuth();
  return currentUser;
}

export async function cloudE2eSignOut(): Promise<void> {
  assertEnabled();
  currentUser = null;
  emitAuth();
}

const accounts = new Map<string, MemoryCloudAccount>();
const shares: MemoryCloudShares = new Map();

function account(uid: string): MemoryCloudAccount {
  let value = accounts.get(uid);
  if (!value) {
    value = emptyMemoryCloudAccount();
    accounts.set(uid, value);
  }
  return value;
}

function requireOnline(): void {
  if (typeof navigator !== 'undefined' && navigator.onLine === false) {
    throw new Error(tr("Нет сети"));
  }
}

export function createCloudE2eBackend(uid: string): CloudBackend {
  assertEnabled();
  return new MemoryCloudBackend(uid, account(uid), shares, requireOnline);
}

/** Narrow read-only diagnostics for the browser suite; in production mode this module is disabled. */
export function inspectCloudE2eAccount(uid: string): { scenes: Map<string, unknown>; draft: unknown } {
  assertEnabled();
  const data = account(uid);
  return {
    scenes: new Map(cloudScenes(data).map((envelope) => [envelope.documentId, envelope])),
    draft: cloudDraft(data),
  };
}

/**
 * Another device saves its own version of the account draft: the cloud's current draft with a
 * new title, one revision on. Nothing tells the open board — it learns at its next exchange.
 */
export function writeCloudE2eDraftFromAnotherDevice(uid: string, title: string): void {
  assertEnabled();
  const data = account(uid);
  const current = cloudDraft(data);
  if (!current) throw new Error('The account has no draft to continue from another device');
  writeDraftElsewhere(data, {
    ...current,
    revision: current.revision + 1,
    updatedAt: new Date().toISOString(),
    title,
    payload: {
      ...current.payload,
      revision: current.revision + 1,
      scene: { ...current.payload.scene, title },
    },
  });
}

if (cloudE2eEnabled && typeof window !== 'undefined') {
  Object.assign(window, {
    __inspectCloudE2eAccount: inspectCloudE2eAccount,
    __writeCloudE2eDraftFromAnotherDevice: writeCloudE2eDraftFromAnotherDevice,
  });
}

/** Public share read remains available without an authenticated CloudSync. */
export async function fetchCloudE2eShare(shareId: string): Promise<ShareFetchOutcome> {
  assertEnabled();
  requireOnline();
  return readMemoryCloudShare(shares, shareId);
}
