/**
 * What the device remembers about who is signed in, and what the application does with it at
 * start-up (D-098).
 *
 * `GET /api/auth/me` is the only authority on the session, but it is a network call, and the
 * network must not delay the teacher (D-022): offline, or on a school network that neither
 * answers nor fails, treating "no answer" as "signed out" opened the empty device library
 * while the teacher's own problems sat in the account's namespace on the same disk. So every
 * authoritative answer is written down here, and the next start opens with it at once; the
 * answer of the server then reconciles it. The decisions are pure functions over plain values
 * so that the whole matrix is a unit test (`rememberedAuth.test.ts`); `useAuth` only wires them
 * to the page.
 *
 * What is kept is the user as `GET /api/auth/me` described it (`AuthUser`: identifier, address,
 * and the two flags the account window shows) or the fact that nobody was signed in. No
 * session secret is involved: the session lives in an `HttpOnly` cookie this code cannot read,
 * and the record only decides which already-local namespace opens first. A record that does
 * not parse as an `AuthUser` counts as nothing remembered.
 */
import { toAuthUser, type AuthUser } from './authRequest';

type AuthStatus = 'unavailable' | 'loading' | 'signed-in' | 'signed-out';

export interface AuthState {
  user: AuthUser | null;
  status: AuthStatus;
}

/** `user: null` is the remembered outcome "signed out"; no record at all is `null`. */
export interface RememberedAuth {
  user: AuthUser | null;
}

/** What the server, or the page itself, has just said about the session. */
export type AuthAnswer =
  | { kind: 'user'; user: AuthUser }
  | { kind: 'signed-out' }
  /** No usable answer: offline, a hanging network, a server error. "We do not know". */
  | { kind: 'failed' };

export function answerOfUser(user: AuthUser | null): AuthAnswer {
  return user ? { kind: 'user', user } : { kind: 'signed-out' };
}

function stateOfUser(user: AuthUser | null): AuthState {
  return user ? { user, status: 'signed-in' } : { user: null, status: 'signed-out' };
}

function sameUser(a: AuthUser, b: AuthUser): boolean {
  return (
    a.uid === b.uid &&
    a.email === b.email &&
    a.emailVerified === b.emailVerified &&
    a.hasPassword === b.hasPassword &&
    a.providers.length === b.providers.length &&
    a.providers.every((provider, index) => provider === b.providers[index])
  );
}

/**
 * The state the application opens with, before any answer.
 *
 * With a remembered outcome the board opens at once, with no loading surface at all. Without
 * one (the first visit on this device) it waits for the answer, quietly. A return from a
 * sign-in redirect never trusts the record: it opens in the account the person has just
 * entered, and showing the device library first and remounting a moment later would be
 * exactly the flicker this avoids.
 */
export function startingAuthState(input: {
  available: boolean;
  remembered: RememberedAuth | null;
  returningFromSignIn: boolean;
}): AuthState {
  if (!input.available) return { user: null, status: 'unavailable' };
  if (input.remembered && !input.returningFromSignIn) return stateOfUser(input.remembered.user);
  return { user: null, status: 'loading' };
}

/**
 * The state after an answer. The same user keeps the same object, so that a confirmation of
 * what is already on screen redraws nothing. A different user, or a lost session, changes the
 * state and with it the namespace (the workspace remounts by its scope, D-077: nothing is
 * deleted and nothing of another account is shown). A failure changes nothing — except that a
 * start that was still waiting falls back to what was remembered, and to "signed out" only
 * when nothing was.
 */
export function settleAuth(current: AuthState, answer: AuthAnswer, remembered: RememberedAuth | null): AuthState {
  if (current.status === 'unavailable') return current;
  switch (answer.kind) {
    case 'user':
      return current.status === 'signed-in' && current.user && sameUser(current.user, answer.user) ? current : stateOfUser(answer.user);
    case 'signed-out':
      return current.status === 'signed-out' ? current : stateOfUser(null);
    case 'failed':
      return current.status === 'loading' ? stateOfUser(remembered ? remembered.user : null) : current;
  }
}

/** What an answer leaves on the device; a failure leaves it as it was. */
export function rememberedAfter(answer: AuthAnswer, before: RememberedAuth | null): RememberedAuth | null {
  switch (answer.kind) {
    case 'user':
      return { user: answer.user };
    case 'signed-out':
      return { user: null };
    case 'failed':
      return before;
  }
}

/* ───────────────────────────── the device's record ───────────────────────────── */

export const REMEMBERED_AUTH_KEY = 'stereometry.auth';
/** In the tab's own storage: it describes one round trip through a provider, not the device. */
export const SIGN_IN_ATTEMPT_KEY = 'stereometry.auth.attempt';

type StorageLike = Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>;

function deviceStorage(kind: 'localStorage' | 'sessionStorage'): StorageLike | null {
  try {
    return typeof window === 'undefined' ? null : window[kind];
  } catch {
    return null;
  }
}

export function readRemembered(storage: StorageLike | null = deviceStorage('localStorage')): RememberedAuth | null {
  try {
    const text = storage?.getItem(REMEMBERED_AUTH_KEY);
    if (!text) return null;
    const record: unknown = JSON.parse(text);
    if (typeof record !== 'object' || record === null || !('user' in record)) return null;
    if (record.user === null) return { user: null };
    const user = toAuthUser(record.user);
    return user ? { user } : null;
  } catch {
    return null;
  }
}

export function writeRemembered(remembered: RememberedAuth | null, storage: StorageLike | null = deviceStorage('localStorage')): void {
  try {
    if (!storage) return;
    if (!remembered) {
      storage.removeItem(REMEMBERED_AUTH_KEY);
      return;
    }
    // Through the same reading as the record is validated with, so that only the fields of an
    // `AuthUser` ever reach the disk, whatever object a caller hands in.
    const user = remembered.user === null ? null : toAuthUser(remembered.user);
    if (remembered.user !== null && !user) return;
    storage.setItem(REMEMBERED_AUTH_KEY, JSON.stringify({ user }));
  } catch {
    /* Without storage the next start simply waits for the answer, as a first visit does. */
  }
}

/**
 * Written just before the redirect to a provider, read by the start that follows it. The
 * address cannot say it: a successful return lands on the page the person came from, with
 * nothing added, and only a failed or cancelled one carries `?auth=`.
 */
export function markSignInAttempt(storage: StorageLike | null = deviceStorage('sessionStorage')): void {
  try {
    storage?.setItem(SIGN_IN_ATTEMPT_KEY, '1');
  } catch {
    /* The record is then trusted, and the answer reconciles it. */
  }
}

export function returningFromSignIn(search: string, storage: StorageLike | null = deviceStorage('sessionStorage')): boolean {
  if (new URLSearchParams(search).has('auth')) return true;
  try {
    return storage?.getItem(SIGN_IN_ATTEMPT_KEY) === '1';
  } catch {
    return false;
  }
}

/** Once the first answer has arrived the round trip is over, whatever the answer was. */
export function clearSignInAttempt(storage: StorageLike | null = deviceStorage('sessionStorage')): void {
  try {
    storage?.removeItem(SIGN_IN_ATTEMPT_KEY);
  } catch {
    /* Nothing to clear. */
  }
}
