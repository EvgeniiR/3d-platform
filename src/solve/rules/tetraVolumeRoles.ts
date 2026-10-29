/** Ordered roles shared by original volume checks and their untrusted inverse proposals. */
import { canonicalLine } from '../claim/identity';
import type { ClaimPattern, RuleBinding } from '../claim/types';

type BaseHeight = Extract<RuleBinding, { kind: 'volume.base-height' }>;
type Trirectangular = Extract<RuleBinding, { kind: 'volume.trirectangular' }>;
type Affine = Extract<RuleBinding, { kind: 'volume.affine-scale' }>;
const member = (point: string, plane: string): ClaimPattern => ({ kind: 'in-plane', point, plane });
const length = (a: string, b: string): ClaimPattern => ({ kind: 'length-sq', segment: canonicalLine([a, b]) });
export function baseHeightRoles(
  binding: BaseHeight,
  area: ClaimPattern = { kind: 'triangle-area-sq', triangle: binding.base },
  height: ClaimPattern = length(binding.apex, binding.foot),
): readonly ClaimPattern[] {
  return [
    area,
    ...binding.base.map((point) => member(point, binding.basePlane)),
    member(binding.foot, binding.basePlane),
    { kind: 'line-perp-plane', line: canonicalLine([binding.apex, binding.foot]), plane: binding.basePlane },
    height,
  ];
}
export function trirectangularRoles(
  binding: Trirectangular,
  metrics: readonly ClaimPattern[] = binding.ends.map((end) => length(binding.vertex, end)),
): readonly ClaimPattern[] {
  const [a, b, c] = binding.ends.map((end) => canonicalLine([binding.vertex, end]));
  const right = (first: typeof a, second: typeof a): ClaimPattern => ({ kind: 'orthogonal-directions', first, second });
  return [...metrics, right(a, b), right(a, c), right(b, c)];
}
export function affineScaleRoles(binding: Affine, plane: string, division: ClaimPattern, volume: ClaimPattern): readonly ClaimPattern[] {
  return [division, member(binding.a, plane), ...binding.fixed.map((point) => member(point, plane)), volume];
}
