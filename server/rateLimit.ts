/**
 * The common rate-limit layer: counter keys and the group limits from the "Limits and quotas"
 * section (`docs/backend-api.md`).
 *
 * The numbers in the contract are named as a proposal and are tuned by watching the load;
 * what is fixed is the structure of the groups and that exceeding gives `429` with
 * `Retry-After`. The plugin itself is registered in `server/app.ts` with `global: false`: the
 * limit is a property of a group of routes, not of the whole server, so a route declares its
 * own limit itself.
 *
 * **Why the key is not the address.** A whole classroom sits behind one school NAT: a common
 * per-IP counter would refuse everyone at once because of one. The key is whoever sent the
 * request, and the address remains only where the asker has not yet identified themselves
 * (the start of sign-in, public reading of a snapshot) — otherwise guessing without a cookie
 * would bypass any limit.
 */

import { createHash } from 'node:crypto';
import type { FastifyInstance, FastifyRequest } from 'fastify';

import { SESSION_COOKIE, readSession } from './auth/session';

/** `PUT`/`DELETE` under `/api/scenes`, `PUT /api/draft`: uploading the queue in batches and draft autosave. */
export const DOCUMENT_WRITES_PER_MINUTE = 240;
/** `GET /api/scenes`, `GET /api/draft`. */
export const DOCUMENT_READS_PER_MINUTE = 60;

/**
 * A key by session — without a database call and without the token in the limiter's memory.
 *
 * The counter holds the `sha256` of the cookie, not the cookie itself: the limit store lives in
 * process memory next to the log and dumps, and a live session token is needed there by nobody.
 * A request without a cookie is counted by address: otherwise all anonymous visitors would share one counter.
 */
export function sessionRateKey(request: FastifyRequest): string {
  const token = request.cookies[SESSION_COOKIE];
  if (!token) return `ip:${request.ip}`;
  return `s:${createHash('sha256').update(token, 'utf8').digest('base64url')}`;
}

/**
 * The key of the password forms: address plus network, not the network alone.
 *
 * A whole classroom sits behind one school NAT, and a counter by request address would close
 * sign-in to the entire school because of one person who missed the password twice — exactly
 * what this rule avoids in all the other groups. Guessing is cut off just as well: it goes
 * against a specific account, that is a specific email address.
 *
 * The address is taken from the already parsed body, so the limit on these routes is counted
 * at `preHandler`, not at `onRequest`. The body is small here and parsing it is cheap — unlike
 * documents, where an early refusal saves megabytes.
 */
export function passwordFormRateKey(request: FastifyRequest): string {
  const body = request.body as { email?: unknown } | undefined;
  const email = typeof body?.email === 'string' ? body.email.trim().toLowerCase() : '';
  return email === '' ? `ip:${request.ip}` : `pw:${email}|${request.ip}`;
}

/**
 * A key by owner: the same session, but resolved to a user by a database query.
 *
 * More expensive than `sessionRateKey` by exactly one session read, so it is applied where the
 * limit must be shared across all of a person's devices rather than separate on each: the
 * daily publication limit replaces the cancelled quota, and a second open window must not double it.
 */
export function ownerRateKey(app: FastifyInstance) {
  return async (request: FastifyRequest): Promise<string> => {
    const userId = await readSession(app.db, request);
    return userId === null ? `ip:${request.ip}` : `user:${userId}`;
  };
}

/**
 * The document limits. Returned by functions, not by shared constants: route settings belong
 * to the route, and one object shared by two registrations would one day tie them together
 * unnoticed.
 *
 * The key here is `sessionRateKey`, that is each of the teacher's devices has its own
 * counter. For writes that is the right behavior: the limits are sized for the pace of one
 * client (a queue batch of 25 operations, draft autosave), while an extra database query on
 * every request for the sake of a counter shared across devices would be paid on the path of every write.
 */
export function documentWriteLimit() {
  return { config: { rateLimit: { max: DOCUMENT_WRITES_PER_MINUTE, timeWindow: '1 minute', keyGenerator: sessionRateKey } } };
}

export function documentReadLimit() {
  return { config: { rateLimit: { max: DOCUMENT_READS_PER_MINUTE, timeWindow: '1 minute', keyGenerator: sessionRateKey } } };
}
