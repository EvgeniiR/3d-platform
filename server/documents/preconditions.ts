/**
 * Условные заголовки записи. Ровно один из двух обязателен на каждой записи, и это не
 * вежливость протокола: без предусловия запись была бы безусловной перезаписью — ровно
 * той дырой в детекции расхождений, ради которой заведён `seq`.
 *
 * `If-Match` — десятичное число без кавычек и без `W/`. Это не HTTP-ETag общего вида, а
 * внутренний контракт одного клиента с одним сервером, поэтому и разбор здесь строгий:
 * всё, что не десятичное число, — неисправность клиента, а не старый формат записи.
 */

import type { FastifyRequest } from 'fastify';

import { ApiError } from '../errors';

/** «Я изменяю строку, которую видел с этим `seq`». */
export interface MatchPrecondition {
  readonly kind: 'update';
  readonly seq: number;
}

export type Precondition =
  | MatchPrecondition
  /** «Строки нет, я её создаю». Успешно только если строки нет вовсе. */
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

/** Строгий разбор `If-Match`: только неотрицательное десятичное число. */
function parseSeq(raw: string): MatchPrecondition {
  if (!/^\d+$/.test(raw)) throw missingPrecondition('If-Match — десятичное число без кавычек');
  const seq = Number(raw);
  if (!Number.isSafeInteger(seq)) throw missingPrecondition('If-Match вне допустимого диапазона');
  return { kind: 'update', seq };
}

/** Предусловие записи: `If-Match: <seq>` либо `If-None-Match: *`, ровно одно из двух. */
export function readWritePrecondition(request: FastifyRequest): Precondition {
  const ifMatch = header(request, 'if-match');
  const ifNoneMatch = header(request, 'if-none-match');

  if (ifMatch !== null && ifNoneMatch !== null) {
    throw missingPrecondition('If-Match и If-None-Match вместе не имеют смысла');
  }
  if (ifMatch !== null) return parseSeq(ifMatch);
  if (ifNoneMatch !== null) {
    if (ifNoneMatch !== '*') throw missingPrecondition('If-None-Match допустим только со значением *');
    return { kind: 'create' };
  }
  throw missingPrecondition('нужен If-Match: <seq> либо If-None-Match: *');
}

/**
 * Предусловие удаления: только `If-Match`. `If-None-Match: *` здесь бессмыслен — удалять
 * нечего там, где строки, по утверждению клиента, не существует.
 */
export function readMatchPrecondition(request: FastifyRequest): MatchPrecondition {
  const ifMatch = header(request, 'if-match');
  if (header(request, 'if-none-match') !== null) throw missingPrecondition('здесь допустим только If-Match');
  if (ifMatch === null) throw missingPrecondition('нужен If-Match: <seq>');
  return parseSeq(ifMatch);
}
