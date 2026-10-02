/**
 * Conditional write headers. Exactly one of the two is required on every write, and this is
 * not protocol politeness: without a precondition a write would be an unconditional
 * overwrite — exactly the hole in divergence detection for the sake of which `seq` was introduced.
 *
 * `If-Match` is a decimal number without quotes and without `W/`. It is not an HTTP ETag in
 * the general sense but the internal contract of one client with one server, so the parsing
 * here is strict too: anything that is not a decimal number is a client fault, not an old
 * record format.
 */

import type { FastifyRequest } from 'fastify';

import { ApiError } from '../errors';

/** "I am changing the row I saw with this `seq`." */
export interface MatchPrecondition {
  readonly kind: 'update';
  readonly seq: number;
}

export type Precondition =
  | MatchPrecondition
  /** "There is no row, I am creating it." Succeeds only if there is no row at all. */
  | { readonly kind: 'create' };

const MISSING_PRECONDITION =
  'Работа не отправлена: запрос собран неверно. Она сохранена локально — обновите страницу и повторите.';

function missingPrecondition(message: string): ApiError {
  return new ApiError(400, 'missing-precondition', MISSING_PRECONDITION, {
    details: [{ path: 'headers', message }],
  });
}

function header(request: FastifyRequest, name: 'if-match' | 'if-none-match'): string | null {
  const value = request.headers[name];
  return typeof value === 'string' ? value.trim() : null;
}

/** Strict parsing of `If-Match`: only a non-negative decimal number. */
function parseSeq(raw: string): MatchPrecondition {
  if (!/^\d+$/.test(raw)) throw missingPrecondition('If-Match is a decimal number without quotes');
  const seq = Number(raw);
  if (!Number.isSafeInteger(seq)) throw missingPrecondition('If-Match is outside the permitted range');
  return { kind: 'update', seq };
}

/** The write precondition: `If-Match: <seq>` or `If-None-Match: *`, exactly one of the two. */
export function readWritePrecondition(request: FastifyRequest): Precondition {
  const ifMatch = header(request, 'if-match');
  const ifNoneMatch = header(request, 'if-none-match');

  if (ifMatch !== null && ifNoneMatch !== null) {
    throw missingPrecondition('If-Match and If-None-Match together make no sense');
  }
  if (ifMatch !== null) return parseSeq(ifMatch);
  if (ifNoneMatch !== null) {
    if (ifNoneMatch !== '*') throw missingPrecondition('If-None-Match is permitted only with the value *');
    return { kind: 'create' };
  }
  throw missingPrecondition('If-Match: <seq> or If-None-Match: * is required');
}

/**
 * The deletion precondition: only `If-Match`. `If-None-Match: *` is meaningless here — there
 * is nothing to delete where, by the client's own claim, the row does not exist.
 */
export function readMatchPrecondition(request: FastifyRequest): MatchPrecondition {
  const ifMatch = header(request, 'if-match');
  if (header(request, 'if-none-match') !== null) throw missingPrecondition('only If-Match is permitted here');
  if (ifMatch === null) throw missingPrecondition('If-Match: <seq> is required');
  return parseSeq(ifMatch);
}
