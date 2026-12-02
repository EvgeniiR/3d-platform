/** Two cevians from different vertices meet inside the triangle. For a contour, this proves edge placement without a metric share. */
import { RAD_ONE, radSign, radSub } from '../../math/rad';
import type { Claim, RuleBinding } from './types';

type Division = Extract<Claim, { kind: 'division' }>;
const interior = (division: Division) => radSign(division.t) > 0 && radSign(radSub(RAD_ONE, division.t)) > 0;

export function interiorCevians(binding: RuleBinding, premises: readonly Claim[], result: Division, consumers: readonly string[]) {
  if (
    binding.kind !== 'section.menelaus' ||
    !interior(result) ||
    result.point !== binding.target ||
    consumers.length !== 1 ||
    consumers[0] !== 'section.boundary'
  )
    return;
  const [first, vertex, last] = binding.triangle;
  const division = (point: string, end: string) =>
    premises.find(
      (c): c is Division =>
        c.kind === 'division' && c.point === point && ((c.a === vertex && c.b === end) || (c.b === vertex && c.a === end)),
    );
  const left = division(binding.first, first),
    right = division(binding.second, last);
  if (!left || !right) return;
  for (const [end, middle, near, far] of [
    [first, last, left, right],
    [last, first, right, left],
  ] as const) {
    // In triangle (end, vertex, far.point), the two opposite sides contain near.point and middle strictly inside.
    const beyond = far.b === vertex ? radSign(far.t) < 0 : radSign(radSub(RAD_ONE, far.t)) < 0;
    if (interior(near) && beyond) return { end, vertex, middle, inner: near.point, outer: far.point, target: result.point };
  }
}
