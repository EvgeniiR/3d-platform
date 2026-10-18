/** A segment across two perpendicular offsets is the diagonal of their difference rectangle. */
import { radAdd, radFromInt, radMul, radSign, radSqrt, radSub } from '../../math/rad';
import { factKey } from '../claim/identity';
import type { Claim, RuleBinding } from '../claim/types';
import { directedScaleValue } from './sectionRatios';
import { direction, findClaim, line, makeRule, result, sameLine } from './pilotIncidence';
type Binding = Extract<RuleBinding, { kind: 'metric.perpendicular-offset-length' }>;
const division = (claim: Extract<Claim, { kind: 'division' }>, a: string) => (claim.a === a ? claim.t : radSub(radFromInt(1), claim.t));
export const perpendicularOffsetLength = makeRule({
  id: 'metric.perpendicular-offset-length',
  family: 'planimetry',
  chapter: 'planimetry',
  cost: 2,
  print: 'step',
  *bindings(view) {
    for (const binding of view.requestedBindings ?? []) {
      if (!view.spend()) return;
      if (binding.kind === 'metric.perpendicular-offset-length') yield binding;
    }
  },
  hypotheses(snapshot, b: Binding, facts) {
    const firstAxis = line(b.corner, b.firstEnd),
      secondAxis = line(b.corner, b.secondEnd),
      offset = line(b.first, b.point);
    if (
      new Set([b.corner, b.firstEnd, b.secondEnd]).size !== 3 ||
      ![firstAxis, secondAxis, offset, line(b.point, b.second)].every((axis) => direction(snapshot, axis))
    )
      return null;
    const right = findClaim(
      facts,
      'orthogonal-directions',
      (c) => factKey(c) === factKey({ kind: 'orthogonal-directions', first: firstAxis, second: secondAxis }),
    );
    const foot = findClaim(facts, 'foot-line', (c) => c.point === b.point && c.foot === b.first && sameLine(c.line, firstAxis));
    const second = findClaim(
      facts,
      'division',
      (c) => c.point === b.second && sameLine([c.a, c.b], secondAxis) && radSign(division(c, b.corner)) > 0,
    );
    const scale = findClaim(facts, 'directed-scale', (c) => {
      const value = directedScaleValue(c, [b.first, b.point], [b.corner, b.secondEnd]);
      return !!value && radSign(value) > 0;
    });
    const measured = (a: string, z: string) => findClaim(facts, 'length-sq', (c) => sameLine(c.segment, [a, z]) && radSign(c.value) > 0);
    const across = measured(b.corner, b.first),
      along = measured(b.corner, b.second),
      shift = measured(b.first, b.point);
    return right && foot && second && scale && across && along && shift ? [right, foot, second, scale, across, along, shift] : null;
  },
  conclude(_snapshot, b, p) {
    const across = p[4],
      along = p[5],
      shift = p[6];
    if (across.kind !== 'length-sq' || along.kind !== 'length-sq' || shift.kind !== 'length-sq') return null;
    const product = radSqrt(radMul(along.value, shift.value));
    if (!product) return null;
    const difference = radSub(radAdd(along.value, shift.value), radMul(radFromInt(2), product)),
      value = radAdd(across.value, difference);
    return radSign(value) > 0 ? result({ kind: 'length-sq', segment: line(b.point, b.second), value }) : null;
  },
});
