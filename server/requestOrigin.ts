/**
 * The origin check of a mutating request — the only one in the whole application.
 *
 * `SameSite=Lax` already keeps the cookie out of a cross-site `POST`/`PUT`/`DELETE`, but one
 * cannot rely on it alone: that rule lives in the browser, not on the server. So a mutating
 * request must identify itself — either by an `Origin` equal to the platform's origin, or by
 * `Sec-Fetch-Site: same-origin`. Both headers are set by the browser itself and cannot be
 * forged from a page, so the contract has no separate CSRF token and needs none.
 *
 * The rule is cross-cutting, so it lives in one application hook rather than in a call in
 * every handler: a handler that was forgotten to be marked is a hole that is visible neither
 * in the route code nor in an area's test.
 *
 * **Why `onRequest` and not `preHandler`.** The hook fires before the body is parsed, so a
 * request from a foreign site is rejected without spending a byte on reading its two
 * megabytes. The price is `403` instead of `400 invalid-json` for a request that is both not
 * from this platform and has a corrupted body; this is the right order: there is no reason to
 * tell a foreign request what exactly is wrong with its body.
 */

import type { FastifyInstance, FastifyRequest } from 'fastify';

import { ApiError } from './errors';

/** Methods that change state. `GET`/`HEAD` are not included: following an address is not a write. */
const MUTATING_METHODS = new Set(['POST', 'PUT', 'PATCH', 'DELETE']);

export function forbiddenOrigin(): ApiError {
  // A correctly working client never receives this response: it means a malfunction or a forged
  // request, and a retry will not fix it.
  return new ApiError(
    403,
    'forbidden-origin',
    'Запрос пришёл не с этой площадки, поэтому облако его не приняло. Обновите страницу и повторите.',
  );
}

export function isSameOrigin(request: FastifyRequest, publicOrigin: string): boolean {
  if (request.headers.origin === publicOrigin) return true;
  return request.headers['sec-fetch-site'] === 'same-origin';
}

/**
 * Attaches the check to all mutating requests under `/api`.
 *
 * The OAuth return (`GET /api/auth/:provider/callback`) deliberately falls outside the rule:
 * it is a navigation made by the provider itself, which has no platform origin header and
 * cannot have one. That is exactly why the check looks at the method and not at a list of
 * routes.
 */
export function registerOriginCheck(app: FastifyInstance): void {
  app.addHook('onRequest', async (request) => {
    if (!MUTATING_METHODS.has(request.method)) return;
    if (!request.url.startsWith('/api')) return;
    if (isSameOrigin(request, app.config.publicOrigin)) return;
    throw forbiddenOrigin();
  });
}
