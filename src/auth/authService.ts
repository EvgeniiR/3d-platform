import { prepareProviderNavigation } from '../app/sessionHandoff';
import { appLocale } from '../i18n/locale';
import { tr } from '../i18n/messages';
/**
 * Account sign-in is the only place in the application that knows how it works on the outside.
 * The UI and the `useAuth` hook work through these functions and the `AuthUser` type.
 *
 * There are three ways to sign in: a password for an email address, Google and Yandex ID. They
 * lead to the same account if the address matches and is confirmed by both sides (D-065).
 *
 * A password is sent when signing in, when registering, when setting it by a link from the
 * email and when changing it — and is never stored: the session lives in an `HttpOnly` cookie
 * of the same origin, so the browser has neither a token nor token-refresh logic. A password
 * chosen at registration is activated only by the link from the email, opened in this browser
 * (D-029).
 *
 * Signing in through a provider is a **redirect**, not a pop-up: pop-ups are blocked and work
 * badly in mobile browsers. Before navigation the committed ordinary draft and its local
 * undo history must finish saving; a failed write leaves the account form open.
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
import { requestAuthUser, type AuthProvider, type AuthUser } from './authRequest';
import { markSignInAttempt, writeRemembered } from './rememberedAuth';

// The types live next to the request that produces them (`authRequest.ts`), which must stay
// free of this module's imports; everything else keeps importing them from here.
export type { AuthProvider, AuthUser };

/** Sign-in providers. Yandex ID is the working path for networks where Google is unavailable. */
export const AUTH_PROVIDER_TITLES: Record<AuthProvider, string> = {
  google: 'Google',
  yandex: tr("Яндекс ID"),
};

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
  // The device remembers the outcome so that the next start opens with it even if the network
  // does not answer (`rememberedAuth.ts`, D-098). Written here, where every change without a
  // reload passes, and not in the hook: the analytics page learns of a lost session too.
  writeRemembered({ user });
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
 * "Send me a link": the entry point of password recovery.
 *
 * The password does not take part here — it is set through the link from the email, that is, by
 * whoever holds the mailbox (D-065). The answer is the same for any state of the address, so
 * after success the interface has nothing to say except "check your mail".
 */
export async function requestSignInLink(email: string): Promise<void> {
  await postAuthForm('send-link', { email });
}

/**
 * Registration: the address and the chosen password. Nothing takes effect yet — the password
 * waits for the link in the letter, which must be opened in this browser (the server binds the
 * letter to it with a cookie). The answer is the same for a new and an existing address, so
 * the interface has nothing to say except "check your mail".
 */
export async function registerWithPassword(email: string, password: string): Promise<void> {
  await postAuthForm('register', { email, password });
}

/**
 * The outcome of opening the registration link: `confirmed` — the address is confirmed and the
 * session is issued; `needs-password` — the link was opened outside the browser that
 * registered, nothing was applied, and the person sets a password by the same link
 * (`resetPassword`).
 */
export type RegistrationConfirmation = 'confirmed' | 'needs-password';

export async function confirmRegistration(token: string): Promise<RegistrationConfirmation> {
  try {
    await postAuthForm('confirm', { token });
  } catch (failure) {
    if (failure instanceof AuthFormError && failure.code === 'confirm-elsewhere') return 'needs-password';
    throw failure;
  }
  // Spent: it leaves the address before the state changes, as in `resetPassword`.
  history.replaceState(null, '', `${location.pathname}${location.search}`);
  await refreshAuthUser();
  return 'confirmed';
}

/**
 * Re-reads who is signed in and tells everyone who listens (`useAuth`, and through it the
 * workspace scope and the remembered outcome, D-098). Sign-in by a form happens without a page
 * load, so this is how its result reaches the interface; the redirect flows get theirs from
 * the first `GET /api/auth/me` of the page that follows. A failed re-read is an error, not a
 * quiet "still signed out": the form has just succeeded, and the teacher must be told that the
 * state could not be confirmed rather than left looking at a signed-out board.
 */
export async function refreshAuthUser(): Promise<void> {
  if (!authAvailable) throw new AuthUnavailableError();
  let user: AuthUser | null;
  try {
    user = await requestAuthUser();
  } catch {
    throw new AuthFormError(tr("Не удалось проверить вход в аккаунт. Попробуйте позже."), 'check-failed');
  }
  emit(user);
}

/** Sign in with a password. The session is issued, so the sign-in state is re-read before returning. */
export async function signInWithPassword(email: string, password: string): Promise<void> {
  await postAuthForm('login', { email, password });
  await refreshAuthUser();
}

/**
 * A password set by the emailed link: it is also a sign-in, the session is issued right away.
 * The token is spent, so it leaves the address before the state changes: the workspace remounts
 * into the account, and a remounted page must not read the used token and open the window again.
 */
export async function resetPassword(token: string, password: string): Promise<void> {
  await postAuthForm('reset', { token, password });
  history.replaceState(null, '', `${location.pathname}${location.search}`);
  await refreshAuthUser();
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
  await prepareProviderNavigation();
  if (cloudE2eEnabled) {
    await cloudE2eSignIn(provider);
    return;
  }
  if (!cloudConfigured) throw new AuthUnavailableError();
  // The page that comes back must not trust what the device remembered: see `returningFromSignIn`.
  markSignInAttempt();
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
