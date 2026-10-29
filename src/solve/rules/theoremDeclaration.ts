/** Value-free theorem roles are declared beside the original rule and supply no evidence. */
import { canonicalLine } from '../claim/identity';
import type { Claim, ClaimPattern } from '../claim/types';
import type { Rad } from '../../math/rad';

export function theoremLength(a: string, b: string): Extract<ClaimPattern, { kind: 'length-sq' }>;
export function theoremLength(a: string, b: string, value: Rad): Extract<Claim, { kind: 'length-sq' }>;
export function theoremLength(a: string, b: string, value?: Rad) {
  return { kind: 'length-sq' as const, segment: canonicalLine([a, b]), ...(value ? { value } : {}) };
}
