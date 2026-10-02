/**
 * Short-lived state of a started sign-in: `state`, the PKCE verifier and the return address.
 *
 * The state lives in three cookies, not in the database or in process memory: it is needed
 * exactly once, by exactly the browser that began the sign-in, and does not outlive it.
 * `Path=/api/auth` keeps these cookies from travelling with ordinary requests, `Max-Age=600`
 * limits the window, and `SameSite=Lax` is mandatory — the return from the provider is a
 * top-level `GET` navigation, and with `Strict` the cookie would not arrive at all, so sign-in
 * would never work.
 */

import { createHash, randomBytes } from 'node:crypto';
import type { FastifyReply, FastifyRequest } from 'fastify';

export const STATE_COOKIE = 'oauth_state';
export const VERIFIER_COOKIE = 'oauth_verifier';
export const NEXT_COOKIE = 'oauth_next';

/** The common path of the three sign-in cookies. */
export const LOGIN_COOKIE_PATH = '/api/auth';

/** Ten minutes: that is how long the provider's consent page is given. */
export const LOGIN_COOKIE_MAX_AGE_SECONDS = 600;

const STATE_BYTES = 32;

export interface LoginChallenge {
  readonly state: string;
  readonly codeChallenge: string;
}

export interface LoginCookies {
  readonly state: string | null;
  readonly verifier: string | null;
  readonly next: string | null;
}

/**
 * Creates `state` and a PKCE pair and puts them into cookies. Only `state` and the hash of the
 * verifier go outward, into the provider's address: whoever intercepts the code cannot
 * exchange it without the verifier itself.
 */
export function beginLogin(reply: FastifyReply, secure: boolean, next: string | null): LoginChallenge {
  const state = randomBytes(STATE_BYTES).toString('base64url');
  // 32 bytes of base64url — 43 characters, the lower bound of the permitted code_verifier length.
  const verifier = randomBytes(STATE_BYTES).toString('base64url');

  setLoginCookie(reply, STATE_COOKIE, state, secure);
  setLoginCookie(reply, VERIFIER_COOKIE, verifier, secure);
  if (next === null) {
    // A previous unfinished sign-in may have left its own `next`; a new sign-in does not inherit it.
    reply.clearCookie(NEXT_COOKIE, { path: LOGIN_COOKIE_PATH });
  } else {
    setLoginCookie(reply, NEXT_COOKIE, next, secure);
  }

  return { state, codeChallenge: createHash('sha256').update(verifier).digest('base64url') };
}

export function readLoginCookies(request: FastifyRequest): LoginCookies {
  return {
    state: request.cookies[STATE_COOKIE] ?? null,
    verifier: request.cookies[VERIFIER_COOKIE] ?? null,
    next: safeNextPath(request.cookies[NEXT_COOKIE]),
  };
}

/** The sign-in cookies are cleared in the callback on any outcome — both on success and on forgery. */
export function clearLoginCookies(reply: FastifyReply): void {
  for (const name of [STATE_COOKIE, VERIFIER_COOKIE, NEXT_COOKIE]) {
    reply.clearCookie(name, { path: LOGIN_COOKIE_PATH });
  }
}

/**
 * Where to return after sign-in. Only a path of the platform's own origin is accepted: the
 * value is put into `Location`, so everything that could lead to a foreign site is silently
 * discarded. `//host` and `/\host` are treated by the browser as an address with another
 * host — that is exactly an open redirect, so not only the first character is checked.
 */
export function safeNextPath(value: string | undefined | null): string | null {
  if (typeof value !== 'string' || value.length === 0 || value.length > 512) return null;
  if (!value.startsWith('/')) return null;
  if (value.startsWith('//') || value.startsWith('/\\')) return null;
  // Control characters in `Location` are a way to forge the response headers.
  if (/[\u0000-\u001f\u007f]/.test(value)) return null;
  return value;
}

function setLoginCookie(reply: FastifyReply, name: string, value: string, secure: boolean): void {
  reply.setCookie(name, value, {
    httpOnly: true,
    secure,
    sameSite: 'lax',
    path: LOGIN_COOKIE_PATH,
    maxAge: LOGIN_COOKIE_MAX_AGE_SECONDS,
  });
}
