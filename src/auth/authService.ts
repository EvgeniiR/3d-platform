import { appLocale } from '../i18n/locale';
import { tr } from '../i18n/messages';
/**
 * Account sign-in is the only place in the application that knows how it works on the outside.
 * The UI and the `useAuth` hook work through these functions and the `AuthUser` type.
 *
 * There are three ways to sign in: a password for an email address, Google and Yandex ID. They
 * lead to the same account if the address matches and is confirmed by both sides (D-065).
 *
 * The password is sent in exactly two places — signing in and setting it by the link from the
 * email — and is never stored: the session lives in an `HttpOnly` cookie of the same origin, so
 * the browser has neither a token nor token-refresh logic. A password can be set only through
 * the link from the email, so the account-creation form asks for a single address.
 *
 * Signing in through a provider is a **redirect**, not a pop-up: pop-ups are blocked and work
 * badly in mobile browsers, and there is nothing to lose on the way — the draft is continuously
 * autosaved.
 *
 * When the cloud is not enabled in the build (offline variant, `file://`), any sign-in attempt
 * fails meaningfully with a clear error rather than with "cannot read of null".
 */
import { CLOUD_API_BASE, cloudConfigured } from '../cloud/config';
import {
  cloudE2eEnabled,
  cloudE2eSignIn,
  cloudE2eSignOut,
} from '../testing/cloudE2e';

/** Sign-in providers. Yandex ID is the working path for networks where Google is unavailable. */
export type AuthProvider = 'google' | 'yandex';

export const AUTH_PROVIDER_TITLES: Record<AuthProvider, string> = {
  google: 'Google',
  yandex: tr("Яндекс ID"),
};

/**
 * Our "flat" user: exactly what `GET /api/auth/me` returns. The email address is the identity
 * of the account, not a profile decoration: all sign-in methods lead to the account with this
 * address. The platform stores no name or avatar and does not request them from providers.
 */
export interface AuthUser {
  uid: string;
  email: string;
  emailVerified: boolean;
  /** Whether a password has been set: what the account window shows depends on it. */
  hasPassword: boolean;
  providers: AuthProvider[];
}

export class AuthUnavailableError extends Error {
  constructor() {
    super(tr("Вход недоступен: приложение открыто в офлайн-режиме, без облака."));
    this.name = 'AuthUnavailableError';
  }
}

/** Whether sign-in is available at all: an offline build has no cloud, so nothing to say about it. */
export const authAvailable = cloudConfigured || cloudE2eEnabled;

type AuthListener = (user: AuthUser | null) => void;

const listeners = new Set<AuthListener>();

/**
 * User changes that happen without a page reload: sign-out and a lost session. Sign-in happens
 * by redirect, so its result arrives with the initial `GET /api/auth/me` request, not as an
 * event.
 */
export function subscribeAuthUser(listener: AuthListener): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

function emit(user: AuthUser | null): void {
  for (const listener of listeners) listener(user);
}

/**
 * The cloud answered `401`. The session is gone — the sign-in state must reflect that,
 * otherwise the teacher sees themselves as signed in and does not understand why the queue does
 * not leave. The local cache of the account is not touched: the namespace survives sign-out and
 * sign-in (D-022).
 */
export function reportSignedOut(): void {
  emit(null);
}

function isAuthProvider(value: unknown): value is AuthProvider {
  return typeof value === 'string' && Object.hasOwn(AUTH_PROVIDER_TITLES, value);
}

/**
 * Identifier and address are mandatory: without them neither the library namespace nor the
 * "signed in as" line can be built. An unknown provider in the list is simply dropped — that is
 * no reason to reject the whole response, unlike a missing address.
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
 * The current user. `401` is an expected answer at startup, not an error: it means "not
 * signed in". A network failure is deliberately different from it: it throws, because "we do not
 * know" and "not signed in" are different states.
 */
export async function fetchAuthUser(): Promise<AuthUser | null> {
  if (!authAvailable) throw new AuthUnavailableError();
  const response = await fetch(`${CLOUD_API_BASE}/auth/me`, {
    method: 'GET',
    credentials: 'same-origin',
    headers: { accept: 'application/json', 'accept-language': appLocale() },
  });
  if (response.status === 401) return null;
  if (!response.ok) throw new Error(tr("Не удалось проверить вход в аккаунт. Попробуйте позже."));
  const user = toAuthUser(await response.json().catch(() => null));
  if (!user) throw new Error(tr("Не удалось проверить вход в аккаунт. Попробуйте позже."));
  return user;
}

/**
 * A server refusal on the sign-in form. The text comes from the server ready-made and is shown
 * verbatim — it is written for the teacher, not for the log. The interface needs the code in
 * exactly one place: an unconfirmed address calls for "check your mail" rather than "try
 * again".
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
 * Shared submission of the sign-in form. Success is `204` without a body: the sign-in state
 * afterwards is re-read through `GET /api/auth/me` rather than assembled from the response, so
 * that the client has exactly one source of truth about who is signed in.
 */
async function postAuthForm(path: string, body: Record<string, string>): Promise<void> {
  if (!authAvailable) throw new AuthUnavailableError();
  let response: Response;
  try {
    response = await fetch(`${CLOUD_API_BASE}/auth/${path}`, {
      method: 'POST',
      credentials: 'same-origin',
      headers: { 'content-type': 'application/json', accept: 'application/json', 'accept-language': appLocale() },
      body: JSON.stringify(body),
    });
  } catch {
    throw new AuthFormError(tr("Нет связи с площадкой. Проверьте сеть и попробуйте ещё раз."), 'offline');
  }
  if (response.ok) return;

  const payload = await response.json().catch(() => null) as { error?: { code?: string; message?: string } } | null;
  throw new AuthFormError(
    payload?.error?.message ?? tr("Не получилось. Попробуйте ещё раз."),
    payload?.error?.code ?? 'unknown',
  );
}

/**
 * "Send me a sign-in link": one action for both account creation and a forgotten password.
 *
 * The password does not take part here — it is set through the link from the email, that is, by
 * whoever holds the mailbox (D-065). The answer is the same for any state of the address, so
 * after success the interface has nothing to say except "check your mail".
 */
export async function requestSignInLink(email: string): Promise<void> {
  await postAuthForm('send-link', { email });
}

/** Sign in with a password. After success the caller re-reads the sign-in state. */
export async function signInWithPassword(email: string, password: string): Promise<void> {
  await postAuthForm('login', { email, password });
}

/** A password set by the emailed link: it is also a sign-in, the session is issued right away. */
export async function resetPassword(token: string, password: string): Promise<void> {
  await postAuthForm('reset', { token, password });
}

/**
 * Unlink a sign-in method. The last one cannot be unlinked: the server answers with a refusal
 * and an explanation rather than leave the account without a single door.
 */
export async function unlinkProvider(provider: AuthProvider): Promise<void> {
  if (!authAvailable) throw new AuthUnavailableError();
  let response: Response;
  try {
    response = await fetch(`${CLOUD_API_BASE}/auth/${provider}`, {
      method: 'DELETE',
      credentials: 'same-origin',
      headers: { accept: 'application/json', 'accept-language': appLocale() },
    });
  } catch {
    throw new AuthFormError(tr("Нет связи с площадкой. Проверьте сеть и попробуйте ещё раз."), 'offline');
  }
  if (response.ok) return;
  const payload = await response.json().catch(() => null) as { error?: { code?: string; message?: string } } | null;
  throw new AuthFormError(payload?.error?.message ?? tr("Не получилось. Попробуйте ещё раз."), payload?.error?.code ?? 'unknown');
}

/** Change the password inside a session. An empty `current` means the account had no password. */
export async function changePassword(current: string, next: string): Promise<void> {
  await postAuthForm('password', { current, next });
}

/**
 * Start of sign-in: an ordinary navigation to `/api/auth/:provider`, then the provider's
 * consent page and the return to the platform. The function does not return: the page leaves.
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

/** Sign-out is idempotent and never answers `401`; the account's local cache stays intact. */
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
      headers: { accept: 'application/json', 'accept-language': appLocale() },
    });
  } finally {
    // Even if the answer did not arrive, there is nothing more to work with here: the cookie has
    // been cleared by the server or will become invalid, and the interface must not be kept
    // "signed in".
    emit(null);
  }
}
