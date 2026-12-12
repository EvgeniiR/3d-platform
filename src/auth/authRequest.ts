/**
 * The question "who is signed in?", asked as early as the page allows.
 *
 * This module is the one implementation of `GET /api/auth/me`, and it is deliberately free of
 * `messages.ts` and of the cloud test seam. `messages.ts` waits at its top level for the
 * interface language, and the language of a non-Russian browser can wait for a country lookup:
 * a request that imported them would start only after that, one network round trip behind
 * where it could be, and a start-up that spends sequential round trips before drawing
 * anything is slow on the school networks the platform is used on. `src/main.tsx` therefore
 * calls `startAuthCheck()` at module start, in parallel with the language, and `useAuth`
 * takes the answer when React gets to it.
 *
 * Nothing here is shown to a person, so errors carry no text: the one reader treats every
 * failure the same way (`rememberedAuth.ts`), and `accept-language` is not sent because the
 * only text `/me` ever returns is the message of a `401` that the client discards.
 */
import { CLOUD_API_BASE, cloudConfigured } from '../cloud/config';

/** Sign-in providers. Yandex ID is the working path for networks where Google is unavailable. */
export const AUTH_PROVIDERS = ['google', 'yandex'] as const;
export type AuthProvider = (typeof AUTH_PROVIDERS)[number];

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

function isAuthProvider(value: unknown): value is AuthProvider {
  return typeof value === 'string' && (AUTH_PROVIDERS as readonly string[]).includes(value);
}

/**
 * Identifier and address are mandatory: without them neither the library namespace nor the
 * "signed in as" line can be built. An unknown provider in the list is simply dropped — that is
 * no reason to reject the whole response, unlike a missing address. The same reading validates
 * what the device remembered (`rememberedAuth.ts`), so a damaged record is not trusted either.
 */
export function toAuthUser(raw: unknown): AuthUser | null {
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
export async function requestAuthUser(): Promise<AuthUser | null> {
  const response = await fetch(`${CLOUD_API_BASE}/auth/me`, {
    method: 'GET',
    credentials: 'same-origin',
    headers: { accept: 'application/json' },
  });
  if (response.status === 401) {
    // Chrome keeps the request in flight while the response body is unread.
    // The status already decides the session, so drain the small JSON response in the background.
    void response.arrayBuffer().catch(() => {});
    return null;
  }
  if (!response.ok) throw new Error('auth-check-failed');
  const user = toAuthUser(await response.json().catch(() => null));
  if (!user) throw new Error('auth-check-failed');
  return user;
}

let early: Promise<AuthUser | null> | null = null;

/** Called once, at module start. Without a cloud in the build there is nobody to ask. */
export function startAuthCheck(): void {
  if (!cloudConfigured || early) return;
  early = requestAuthUser();
  // A failure is handled by whoever takes the promise; if nobody ever does (the analytics
  // page opens instead of the application), it must not surface as an unhandled rejection.
  early.catch(() => {});
}

/**
 * The answer started by `startAuthCheck()`, handed over exactly once. Whoever calls later
 * (a second mount, a retry) gets `null` and asks again itself: an answer that is old by then
 * must not be mistaken for a fresh one.
 */
export function takeAuthCheck(): Promise<AuthUser | null> | null {
  const taken = early;
  early = null;
  return taken;
}
