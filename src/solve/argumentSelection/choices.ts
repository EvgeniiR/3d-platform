/** Stored literals are choices in an original binding or definition, never computed proof outputs. */
import { immutable } from '../claim/identity';
import type { Rad } from '../../math/rad';
import type { ExactLiteral, StoredValue } from './types';

export class ArgumentSourceFailure extends Error {
  constructor(
    readonly status: 'unsupported' | 'invalid' | 'stale' | 'capacity' | 'inconclusive',
    reason: string,
  ) {
    super(reason);
  }
}
export function exactLiteral(value: Rad): ExactLiteral {
  return { terms: value.terms.map((term) => ({ r: String(term.r), n: String(term.c.n), d: String(term.c.d) })) };
}
export function literalValue(value: ExactLiteral): Rad {
  return immutable({ terms: value.terms.map((term) => ({ r: BigInt(term.r), c: { n: BigInt(term.n), d: BigInt(term.d) } })) });
}
export function storedChoice<T>(value: T): StoredValue<T> {
  if (!value || typeof value !== 'object') return value as StoredValue<T>;
  if (!Array.isArray(value) && Object.keys(value).length === 1 && 'terms' in value && Array.isArray(value.terms))
    return exactLiteral(value as Rad) as StoredValue<T>;
  return (
    Array.isArray(value)
      ? value.map(storedChoice)
      : Object.fromEntries(Object.entries(value).map(([key, item]) => [key, storedChoice(item)]))
  ) as StoredValue<T>;
}
export function restoredChoice<T>(value: StoredValue<T>): T {
  if (!value || typeof value !== 'object') return value as T;
  if (!Array.isArray(value) && Object.keys(value).length === 1 && 'terms' in value && Array.isArray(value.terms))
    return literalValue(value as ExactLiteral) as T;
  return (
    Array.isArray(value)
      ? value.map((item) => restoredChoice(item))
      : Object.fromEntries(Object.entries(value).map(([key, item]) => [key, restoredChoice(item)]))
  ) as T;
}
