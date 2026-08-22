/**
 * Вход в аккаунт — единственное место приложения, знающее, как он устроен снаружи.
 * UI и хук `useAuth` работают через эти функции и тип `AuthUser`.
 *
 * Способов войти три: пароль по адресу почты, Google и Яндекс ID. Ведут они в один и тот
 * же аккаунт, если адрес совпадает и подтверждён обеими сторонами (D-065).
 *
 * Пароль пересылается ровно в двух местах — вход и его задание по ссылке из письма — и
 * нигде не сохраняется: сессия живёт в `HttpOnly` cookie того же origin, поэтому в браузере
 * нет ни токена, ни логики его обновления. Задать пароль можно только по ссылке из письма,
 * так что форма заведения аккаунта спрашивает один адрес.
 *
 * Вход через провайдера — **редирект**, а не всплывающее окно: всплывающие блокируются и
 * плохо работают в мобильных браузерах, а терять при переходе нечего — draft непрерывно
 * автосохраняется.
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

/** Провайдеры входа. Яндекс ID — рабочий путь для сетей, где Google недоступен. */
export type AuthProvider = 'google' | 'yandex';

export const AUTH_PROVIDER_TITLES: Record<AuthProvider, string> = {
  google: 'Google',
  yandex: 'Яндекс ID',
};

/**
 * Наш «плоский» пользователь: ровно то, что отдаёт `GET /api/auth/me`. Адрес почты — это
 * идентичность аккаунта, а не украшение профиля: все способы входа ведут в аккаунт с этим
 * адресом. Ни имени, ни аватара площадка не хранит и у провайдеров не запрашивает.
 */
export interface AuthUser {
  uid: string;
  email: string;
  emailVerified: boolean;
  /** Заведён ли пароль: от этого зависит, что показывать в окне аккаунта. */
  hasPassword: boolean;
  providers: AuthProvider[];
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

function isAuthProvider(value: unknown): value is AuthProvider {
  return typeof value === 'string' && Object.hasOwn(AUTH_PROVIDER_TITLES, value);
}

/**
 * Идентификатор и адрес обязательны: без них не построить ни namespace библиотеки, ни
 * строку «вы вошли как». Незнакомый провайдер в списке просто отбрасывается — это не
 * повод отвергнуть весь ответ, в отличие от отсутствующего адреса.
 */
function toAuthUser(raw: unknown): AuthUser | null {
  if (typeof raw !== 'object' || raw === null) return null;
  const value = raw as Record<string, unknown>;
  if (typeof value.uid !== 'string' || value.uid === '') return null;
  if (typeof value.email !== 'string' || value.email === '') return null;
  return {
    uid: value.uid,
    email: value.email,
    emailVerified: value.emailVerified === true,
    hasPassword: value.hasPassword === true,
    providers: Array.isArray(value.providers) ? value.providers.filter(isAuthProvider) : [],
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
 * Отказ сервера на форме входа. Текст приходит с сервера готовым и показывается дословно —
 * он написан для учителя, а не для журнала. Код нужен интерфейсу ровно в одном месте:
 * неподтверждённый адрес требует не «попробуйте ещё раз», а «загляните в почту».
 */
export class AuthFormError extends Error {
  readonly code: string;

  constructor(message: string, code: string) {
    super(message);
    this.name = 'AuthFormError';
    this.code = code;
  }
}

/**
 * Общая отправка формы входа. Успех — `204` без тела: состояние входа после него
 * перечитывается через `GET /api/auth/me`, а не собирается из ответа, чтобы у клиента был
 * ровно один источник правды о том, кто вошёл.
 */
async function postAuthForm(path: string, body: Record<string, string>): Promise<void> {
  if (!authAvailable) throw new AuthUnavailableError();
  let response: Response;
  try {
    response = await fetch(`${CLOUD_API_BASE}/auth/${path}`, {
      method: 'POST',
      credentials: 'same-origin',
      headers: { 'content-type': 'application/json', accept: 'application/json' },
      body: JSON.stringify(body),
    });
  } catch {
    throw new AuthFormError('Нет связи с площадкой. Проверьте сеть и попробуйте ещё раз.', 'offline');
  }
  if (response.ok) return;

  const payload = await response.json().catch(() => null) as { error?: { code?: string; message?: string } } | null;
  throw new AuthFormError(
    payload?.error?.message ?? 'Не получилось. Попробуйте ещё раз.',
    payload?.error?.code ?? 'unknown',
  );
}

/**
 * «Пришлите ссылку для входа»: одно действие и на заведение аккаунта, и на забытый пароль.
 *
 * Пароль здесь не участвует — его задают по ссылке из письма, то есть тот, у кого ящик
 * (D-065). Ответ одинаков при любом состоянии адреса, поэтому интерфейсу после успеха
 * говорить нечего, кроме «проверьте почту».
 */
export async function requestSignInLink(email: string): Promise<void> {
  await postAuthForm('send-link', { email });
}

/** Вход паролем. После успеха вызывающий перечитывает состояние входа. */
export async function signInWithPassword(email: string, password: string): Promise<void> {
  await postAuthForm('login', { email, password });
}

/** Пароль по ссылке из письма: он же вход, сессия выдаётся тут же. */
export async function resetPassword(token: string, password: string): Promise<void> {
  await postAuthForm('reset', { token, password });
}

/**
 * Отвязать способ входа. Последний отвязать нельзя: сервер ответит отказом с объяснением,
 * а не оставит аккаунт без единой двери.
 */
export async function unlinkProvider(provider: AuthProvider): Promise<void> {
  if (!authAvailable) throw new AuthUnavailableError();
  let response: Response;
  try {
    response = await fetch(`${CLOUD_API_BASE}/auth/${provider}`, {
      method: 'DELETE',
      credentials: 'same-origin',
      headers: { accept: 'application/json' },
    });
  } catch {
    throw new AuthFormError('Нет связи с площадкой. Проверьте сеть и попробуйте ещё раз.', 'offline');
  }
  if (response.ok) return;
  const payload = await response.json().catch(() => null) as { error?: { code?: string; message?: string } } | null;
  throw new AuthFormError(payload?.error?.message ?? 'Не получилось. Попробуйте ещё раз.', payload?.error?.code ?? 'unknown');
}

/** Смена пароля изнутри сессии. Пустой `current` — у аккаунта пароля ещё не было. */
export async function changePassword(current: string, next: string): Promise<void> {
  await postAuthForm('password', { current, next });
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
