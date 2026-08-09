/**
 * Детерминированная browser/integration граница облака.
 *
 * Она существует только в отдельной сборке Playwright: одного env-флага
 * недостаточно, требуется ещё Vite mode `cloud-e2e`. Обычная production-сборка
 * получает константу false, а ветки с fake отбрасываются минификатором.
 *
 * UI, IndexedDB repository и CloudSync остаются настоящими. Подменены ровно две
 * внешние границы — Firebase Auth и CloudBackend, — поэтому тест не повторяет
 * правила очереди, ревизий или account namespace.
 */
import type { AuthUser } from '../auth/authService';
import type {
  CloudBackend,
  CloudDraftSnapshot,
  CloudSceneList,
} from '../app/cloud';
import type { DocumentEnvelope } from '../app/document';
import {
  sortPublishedShares,
  type PublishedShare,
  type ShareFetchOutcome,
  type ShareRecord,
} from '../app/share';

export const cloudE2eEnabled = import.meta.env.MODE === 'cloud-e2e'
  && import.meta.env.VITE_CLOUD_E2E === 'true';

type AuthListener = (user: AuthUser | null) => void;

let currentUser: AuthUser | null = null;
const authListeners = new Set<AuthListener>();

function assertEnabled(): void {
  if (!cloudE2eEnabled) throw new Error('Cloud E2E seam недоступен в этой сборке');
}

function emitAuth(): void {
  for (const listener of authListeners) listener(currentUser);
}

function userForEmail(email: string, verified = !email.toLowerCase().startsWith('unverified@')): AuthUser {
  const normalized = email.trim().toLowerCase();
  return {
    uid: `cloud-e2e:${normalized}`,
    email: normalized,
    displayName: normalized.split('@')[0] || 'Учитель',
    photoURL: null,
    emailVerified: verified,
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

export async function cloudE2eSignIn(email: string, _password: string): Promise<AuthUser> {
  assertEnabled();
  if (!email.trim()) throw new Error('Введите адрес почты');
  currentUser = userForEmail(email);
  emitAuth();
  return currentUser;
}

export async function cloudE2eRegister(email: string, _password: string): Promise<AuthUser> {
  assertEnabled();
  if (!email.trim()) throw new Error('Введите адрес почты');
  currentUser = userForEmail(email, false);
  emitAuth();
  return currentUser;
}

export async function cloudE2eSignInWithGoogle(): Promise<AuthUser> {
  return cloudE2eSignIn('google.teacher@example.test', '');
}

export async function cloudE2eSignOut(): Promise<void> {
  assertEnabled();
  currentUser = null;
  emitAuth();
}

export async function cloudE2eResendVerification(): Promise<void> {
  assertEnabled();
  if (!currentUser) throw new Error('Сначала войдите в аккаунт');
}

export async function cloudE2eRefreshVerification(): Promise<AuthUser> {
  assertEnabled();
  if (!currentUser) throw new Error('Сначала войдите в аккаунт');
  currentUser = { ...currentUser, emailVerified: true };
  emitAuth();
  return currentUser;
}

interface AccountCloud {
  scenes: Map<string, DocumentEnvelope>;
  draft: DocumentEnvelope | null;
}

const accounts = new Map<string, AccountCloud>();
const shares = new Map<string, { owner: string; record: ShareRecord }>();

function account(uid: string): AccountCloud {
  let value = accounts.get(uid);
  if (!value) {
    value = { scenes: new Map(), draft: null };
    accounts.set(uid, value);
  }
  return value;
}

function requireOnline(): void {
  if (typeof navigator !== 'undefined' && navigator.onLine === false) {
    throw new Error('Нет сети');
  }
}

function clone<T>(value: T): T {
  return structuredClone(value);
}

class CloudE2eBackend implements CloudBackend {
  constructor(readonly accountId: string) {}

  async putScene(envelope: DocumentEnvelope): Promise<void> {
    requireOnline();
    account(this.accountId).scenes.set(envelope.documentId, clone(envelope));
  }

  async deleteScene(documentId: string): Promise<void> {
    requireOnline();
    account(this.accountId).scenes.delete(documentId);
  }

  async listScenes(): Promise<CloudSceneList> {
    requireOnline();
    const documents = [...account(this.accountId).scenes.values()].map(clone);
    return { documents, seenIds: new Set(documents.map((item) => item.documentId)), complete: true };
  }

  async putDraft(envelope: DocumentEnvelope): Promise<void> {
    requireOnline();
    account(this.accountId).draft = clone(envelope);
  }

  async getDraft(): Promise<CloudDraftSnapshot> {
    requireOnline();
    const draft = account(this.accountId).draft;
    return draft
      ? { document: clone(draft), seen: true, complete: true }
      : { document: null, seen: false, complete: true };
  }

  async publishShare(record: ShareRecord): Promise<void> {
    requireOnline();
    if (shares.has(record.shareId)) throw new Error('Снимок уже существует');
    shares.set(record.shareId, { owner: this.accountId, record: clone(record) });
  }

  async fetchShare(shareId: string): Promise<ShareFetchOutcome> {
    requireOnline();
    const item = shares.get(shareId);
    return item ? { kind: 'ready', record: clone(item.record) } : { kind: 'not-found' };
  }

  async listPublishedShares(): Promise<PublishedShare[]> {
    requireOnline();
    return sortPublishedShares(
      [...shares.values()]
        .filter((item) => item.owner === this.accountId)
        .map(({ record }) => ({
          shareId: record.shareId,
          title: record.title,
          createdAt: record.createdAt,
        })),
    );
  }

  async deletePublishedShare(shareId: string): Promise<void> {
    requireOnline();
    const item = shares.get(shareId);
    if (!item || item.owner !== this.accountId) throw new Error('Ссылка не найдена');
    shares.delete(shareId);
  }
}

export function createCloudE2eBackend(uid: string): CloudBackend {
  assertEnabled();
  return new CloudE2eBackend(uid);
}

/** Узкая read-only диагностика для browser suite; в production mode этот модуль отключён. */
export function inspectCloudE2eAccount(uid: string): AccountCloud {
  assertEnabled();
  return clone(account(uid));
}

if (cloudE2eEnabled && typeof window !== 'undefined') {
  (window as typeof window & {
    __inspectCloudE2eAccount?: typeof inspectCloudE2eAccount;
  }).__inspectCloudE2eAccount = inspectCloudE2eAccount;
}

/** Public share read remains available without an authenticated CloudSync. */
export async function fetchCloudE2eShare(shareId: string): Promise<ShareFetchOutcome> {
  assertEnabled();
  requireOnline();
  const item = shares.get(shareId);
  return item ? { kind: 'ready', record: clone(item.record) } : { kind: 'not-found' };
}
