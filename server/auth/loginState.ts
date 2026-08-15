/**
 * Короткоживущее состояние начатого входа: `state`, PKCE-verifier и адрес возврата.
 *
 * Состояние живёт в трёх cookie, а не в базе и не в памяти процесса: оно нужно ровно один
 * раз, ровно тому браузеру, который начал вход, и не переживает его. `Path=/api/auth` не
 * даёт этим cookie уезжать в обычные запросы, `Max-Age=600` ограничивает окно, а
 * `SameSite=Lax` обязателен — возврат от провайдера это top-level `GET`-навигация, и при
 * `Strict` cookie не приехала бы вовсе, то есть вход не работал бы никогда.
 */

import { createHash, randomBytes } from 'node:crypto';
import type { FastifyReply, FastifyRequest } from 'fastify';

export const STATE_COOKIE = 'oauth_state';
export const VERIFIER_COOKIE = 'oauth_verifier';
export const NEXT_COOKIE = 'oauth_next';

/** Общий путь трёх cookie входа. */
export const LOGIN_COOKIE_PATH = '/api/auth';

/** Десять минут: столько отводится на страницу согласия провайдера. */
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
 * Заводит `state` и PKCE-пару и кладёт их в cookie. Наружу, в адрес провайдера, уходит
 * только `state` и хеш verifier'а: перехватчик кода без самого verifier'а обменять его не
 * сможет.
 */
export function beginLogin(reply: FastifyReply, secure: boolean, next: string | null): LoginChallenge {
  const state = randomBytes(STATE_BYTES).toString('base64url');
  // 32 байта base64url — 43 символа, нижняя граница допустимой длины code_verifier.
  const verifier = randomBytes(STATE_BYTES).toString('base64url');

  setLoginCookie(reply, STATE_COOKIE, state, secure);
  setLoginCookie(reply, VERIFIER_COOKIE, verifier, secure);
  if (next === null) {
    // Прошлый незавершённый вход мог оставить свой `next`; новый вход его не наследует.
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

/** Cookie входа снимаются в callback при любом исходе — и при удачном, и при подделке. */
export function clearLoginCookies(reply: FastifyReply): void {
  for (const name of [STATE_COOKIE, VERIFIER_COOKIE, NEXT_COOKIE]) {
    reply.clearCookie(name, { path: LOGIN_COOKIE_PATH });
  }
}

/**
 * Куда возвращать после входа. Принимается только путь собственного origin: значение
 * подставляется в `Location`, поэтому всё, что может увести на чужой сайт, отбрасывается
 * молча. `//host` и `/\host` браузер трактует как адрес с другим хостом — это и есть
 * открытый редирект, поэтому проверяется не только первый символ.
 */
export function safeNextPath(value: string | undefined | null): string | null {
  if (typeof value !== 'string' || value.length === 0 || value.length > 512) return null;
  if (!value.startsWith('/')) return null;
  if (value.startsWith('//') || value.startsWith('/\\')) return null;
  // Управляющие символы в `Location` — это возможность подделать заголовки ответа.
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
