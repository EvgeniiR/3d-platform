/**
 * The cookie that binds a registration letter to the browser that submitted the form.
 *
 * The secret in it is checked against a hash stored with the token (`emailTokens.ts`). The
 * cookie is `HttpOnly` and never readable by the page; `SameSite=Lax` is enough because the
 * link in the letter is a top-level navigation and the confirmation itself is a same-origin
 * `POST`. `Path=/api/auth` keeps it from travelling with ordinary requests, and its `Max-Age`
 * equals the lifetime of the token, so a binding never outlives the letter it belongs to.
 */

import type { FastifyReply, FastifyRequest } from 'fastify';

import { EMAIL_TOKEN_TTL_SECONDS } from './emailTokens';

export const REGISTRATION_BINDING_COOKIE = 'register_binding';

const PATH = '/api/auth';

export function setRegistrationBinding(reply: FastifyReply, secret: string, secure: boolean): void {
  reply.setCookie(REGISTRATION_BINDING_COOKIE, secret, {
    httpOnly: true,
    secure,
    sameSite: 'lax',
    path: PATH,
    maxAge: EMAIL_TOKEN_TTL_SECONDS,
  });
}

export function readRegistrationBinding(request: FastifyRequest): string | null {
  const value = request.cookies[REGISTRATION_BINDING_COOKIE];
  return typeof value === 'string' && value !== '' ? value : null;
}

export function clearRegistrationBinding(reply: FastifyReply): void {
  reply.clearCookie(REGISTRATION_BINDING_COOKIE, { path: PATH });
}
