/**
 * Детерминированная browser/integration граница облака.
 *
 * Она существует только в отдельной сборке Playwright: одного env-флага
 * недостаточно, требуется ещё Vite mode `cloud-e2e`. Обычная production-сборка
 * получает константу false, а ветки с fake отбрасываются минификатором.
 *
 * UI, IndexedDB repository и CloudSync остаются настоящими. Подменены ровно две
 * внешние границы — вход и `CloudBackend`, — поэтому тест не повторяет правила очереди,
 * ревизий или account namespace.
 *
 * Облачная граница здесь — `MemoryCloudBackend`, то есть полная модель контракта с
 * условной записью, tombstone и матрицей `409`. Поддельный бэкенд, принимающий любую
 * запись, перестал бы быть честной моделью ровно в том месте, ради которого затевалась
 * миграция.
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
  type MemoryCloudAccount,
  type MemoryCloudShares,
} from './memoryCloud';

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

/**
 * Кого вернёт провайдер. Настоящий вход — редирект к внешнему провайдеру, которого в
 * прогоне нет, поэтому личность задаёт сам тест: `window.__cloudE2eIdentity` играет роль
 * выбранного в согласии аккаунта. Без него вход даёт одного и того же учителя.
 */
const DEFAULT_IDENTITY = 'teacher@example.test';

function chosenIdentity(): string {
  const requested = typeof window === 'undefined'
    ? null
    : (window as typeof window & { __cloudE2eIdentity?: unknown }).__cloudE2eIdentity;
  return typeof requested === 'string' && requested.trim() ? requested.trim().toLowerCase() : DEFAULT_IDENTITY;
}

function userForIdentity(identity: string, provider: AuthProvider): AuthUser {
  // Личность теста задаётся адресом почты — тем же, чем она задаётся у настоящего входа.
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

/** Возврат от провайдера: настоящий редирект заменён немедленным результатом согласия. */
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
    throw new Error('Нет сети');
  }
}

export function createCloudE2eBackend(uid: string): CloudBackend {
  assertEnabled();
  return new MemoryCloudBackend(uid, account(uid), shares, requireOnline);
}

/** Узкая read-only диагностика для browser suite; в production mode этот модуль отключён. */
export function inspectCloudE2eAccount(uid: string): { scenes: Map<string, unknown>; draft: unknown } {
  assertEnabled();
  const data = account(uid);
  return {
    scenes: new Map(cloudScenes(data).map((envelope) => [envelope.documentId, envelope])),
    draft: cloudDraft(data),
  };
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
  return readMemoryCloudShare(shares, shareId);
}
