/**
 * Вход в аккаунт — единственное место приложения, знающее, как он устроен снаружи.
 * UI и хук `useAuth` работают через эти функции и тип `AuthUser`.
 *
 * Паролей нет: только внешние провайдеры (Google, VK ID, Yandex ID), authorization code
 * с PKCE, обмен кода — на сервере. Отсюда следует всё остальное. Восстановление доступа
 * обеспечивает провайдер, поэтому в клиенте нет ни регистрации, ни подтверждения адреса,
 * ни писем. Учётных данных клиент не хранит и не читает: сессия живёт в `HttpOnly` cookie
 * того же origin, поэтому нет ни токена в браузере, ни логики его обновления.
 *
 * Вход — **редирект**, а не всплывающее окно: всплывающие блокируются и плохо работают в
 * мобильных браузерах, а терять при переходе нечего — draft непрерывно автосохраняется.
 *
 * Когда облако не включено в сборке (офлайн-вариант, `file://`), любая попытка входа
 * осмысленно падает понятной ошибкой, а не «cannot read of null».
 */
import { CLOUD_API_BASE, cloudConfigured } from '../cloud/config';
import {
  cloudE2eEnabled,
  cloudE2eSignIn,
  cloudE2eSignOut,
} from '../testing/cloudE2e';

/** Провайдеры входа. Два последних — рабочий путь для сетей, где Google недоступен. */
export type AuthProvider = 'google' | 'vk' | 'yandex';

export const AUTH_PROVIDER_TITLES: Record<AuthProvider, string> = {
  google: 'Google',
  vk: 'VK ID',
  yandex: 'Яндекс ID',
};

/** Наш «плоский» пользователь: ровно то, что отдаёт `GET /api/auth/me`. */
export interface AuthUser {
  uid: string;
  email: string | null;
  displayName: string | null;
  photoURL: string | null;
}

export class AuthUnavailableError extends Error {
  constructor() {
    super('Вход недоступен: приложение открыто в офлайн-режиме, без облака.');
    this.name = 'AuthUnavailableError';
  }
}

/** Доступен ли вход вообще: в офлайн-сборке облака нет и говорить о нём нечего. */
export const authAvailable = cloudConfigured || cloudE2eEnabled;

type AuthListener = (user: AuthUser | null) => void;

const listeners = new Set<AuthListener>();

/**
 * Изменения пользователя, произошедшие без перезагрузки страницы: выход и потерянная
 * сессия. Вход происходит редиректом, поэтому его результат приезжает стартовым запросом
 * `GET /api/auth/me`, а не событием.
 */
export function subscribeAuthUser(listener: AuthListener): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

function emit(user: AuthUser | null): void {
  for (const listener of listeners) listener(user);
}

/**
 * Облако ответило `401`. Сессии больше нет — состояние входа обязано это отразить, иначе
 * учитель видит себя вошедшим и не понимает, почему очередь не уезжает. Локальный кэш
 * аккаунта при этом не трогается: namespace переживает выход и вход (D-022).
 */
export function reportSignedOut(): void {
  emit(null);
}

function toAuthUser(raw: unknown): AuthUser | null {
  if (typeof raw !== 'object' || raw === null) return null;
  const value = raw as Record<string, unknown>;
  if (typeof value.uid !== 'string' || value.uid === '') return null;
  const optional = (field: unknown): string | null => (typeof field === 'string' ? field : null);
  return {
    uid: value.uid,
    email: optional(value.email),
    displayName: optional(value.displayName),
    photoURL: optional(value.photoURL),
  };
}

/**
 * Текущий пользователь. `401` — ожидаемый ответ при старте, а не ошибка: он означает
 * «не вошёл». Сетевой сбой отличается от него намеренно: он бросает, потому что «не
 * знаем» и «не вошёл» — разные состояния.
 */
export async function fetchAuthUser(): Promise<AuthUser | null> {
  if (!authAvailable) throw new AuthUnavailableError();
  const response = await fetch(`${CLOUD_API_BASE}/auth/me`, {
    method: 'GET',
    credentials: 'same-origin',
    headers: { accept: 'application/json' },
  });
  if (response.status === 401) return null;
  if (!response.ok) throw new Error('Не удалось проверить вход в аккаунт. Попробуйте позже.');
  const user = toAuthUser(await response.json().catch(() => null));
  if (!user) throw new Error('Не удалось проверить вход в аккаунт. Попробуйте позже.');
  return user;
}

/**
 * Начало входа: обычная навигация на `/api/auth/:provider`, дальше — страница согласия
 * провайдера и возврат на площадку. Функция не возвращается: страница уходит.
 */
export async function signInWithProvider(provider: AuthProvider): Promise<void> {
  if (cloudE2eEnabled) {
    await cloudE2eSignIn(provider);
    return;
  }
  if (!cloudConfigured) throw new AuthUnavailableError();
  const next = `${location.pathname}${location.search}`;
  location.assign(`${CLOUD_API_BASE}/auth/${provider}?next=${encodeURIComponent(next)}`);
}

export async function signInWithGoogle(): Promise<void> {
  await signInWithProvider('google');
}

/** Выход идемпотентен и никогда не отвечает `401`; локальный кэш аккаунта остаётся цел. */
export async function signOutUser(): Promise<void> {
  if (cloudE2eEnabled) {
    await cloudE2eSignOut();
    return;
  }
  if (!cloudConfigured) throw new AuthUnavailableError();
  try {
    await fetch(`${CLOUD_API_BASE}/auth/logout`, {
      method: 'POST',
      credentials: 'same-origin',
      headers: { accept: 'application/json' },
    });
  } finally {
    // Даже если ответ не доехал, здесь работать больше не с чем: cookie сервером снята
    // либо станет недействительной, а держать интерфейс «вошедшим» нельзя.
    emit(null);
  }
}
