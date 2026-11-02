/** Equal legs give equal offsets on the longer base, then Pythagoras gives the altitude. */
import { radAdd, radDiv, radEq, radFromInt, radMul, radSign, radSqrt, radSub } from '../../math/rad';
import type { Claim, RuleBinding } from '../claim/types';
import { boundPremises, findClaim, makeRule, result, sameLine } from './pilotIncidence';

type Binding = Extract<RuleBinding, { kind: 'metric.isosceles-trapezoid-altitude' }>;
export function isoscelesTrapezoidRoles(b: Binding) {
  if (new Set(b.cycle).size !== 4 || !b.bases[1].includes(b.vertex) || b.foot === b.vertex) return null;
  const sides = b.cycle.map((p, i) => [p, b.cycle[(i + 1) % 4]] as const);
  const at = sides.findIndex((side) => sameLine(side, b.bases[0]));
  if (at < 0 || !sameLine(sides[(at + 2) % 4], b.bases[1])) return null;
  const legs = [sides[(at + 1) % 4], sides[(at + 3) % 4]] as const;
  const leg = legs.find((line) => line.includes(b.vertex))!;
  return { legs, near: leg.find((point) => point !== b.vertex)! };
}
function hypotheses(b: Binding, facts: readonly Claim[]) {
  const roles = isoscelesTrapezoidRoles(b);
  if (!roles) return null;
  const measured = [...b.bases, ...roles.legs].map((segment) =>
    findClaim(facts, 'length-sq', (claim) => sameLine(claim.segment, segment) && radSign(claim.value) > 0),
  );
  if (measured.some((claim) => !claim)) return null;
  const [a, c, l, m] = measured as Extract<Claim, { kind: 'length-sq' }>[];
  if (radSign(radSub(a.value, c.value)) <= 0 || !radEq(l.value, m.value)) return null;
  return [
    { kind: 'convex-polygon' as const, cycle: b.cycle },
    { kind: 'parallel-directions' as const, first: b.bases[0], second: b.bases[1] },
    { kind: 'foot-line' as const, point: b.vertex, line: b.bases[0], foot: b.foot },
    a,
    c,
    l,
    m,
  ];
}
export const isoscelesTrapezoidAltitude = makeRule({
  id: 'metric.isosceles-trapezoid-altitude',
  family: 'planimetry',
  chapter: 'planimetry',
  cost: 2,
  print: 'step',
  theorem: {
    outputs: (b) => [
      { kind: 'length-sq', segment: [b.vertex, b.foot] },
      { kind: 'length-sq', segment: [isoscelesTrapezoidRoles(b)?.near ?? b.bases[0][0], b.foot] },
    ],
    dependencies: (b) => ({ points: [...b.cycle, b.foot], planes: [] }),
  },
  *bindings(view) {
    for (const b of view.requestedBindings ?? []) if (b.kind === 'metric.isosceles-trapezoid-altitude') yield b;
  },
  bound: {
    domain: (_view, b) => !!isoscelesTrapezoidRoles(b),
    *select(view, b) {
      const facts = hypotheses(
        b,
        view.facts.map((entry) => entry.claim),
      );
      const premises = facts ? boundPremises(view, facts) : null;
      if (premises) yield premises;
    },
  },
  hypotheses: (_snapshot, b, facts) => hypotheses(b, facts),
  conclude(_snapshot, b, premises) {
    const [a, c, l] = premises.slice(3);
    if (a.kind !== 'length-sq' || c.kind !== 'length-sq' || l.kind !== 'length-sq') return null;
    const product = radSqrt(radMul(a.value, c.value));
    if (!product) return null;
    const offset = radDiv(radSub(radAdd(a.value, c.value), radMul(radFromInt(2), product)), radFromInt(4))!;
    const height = radSub(l.value, offset);
    return radSign(height) > 0
      ? result(
          { kind: 'length-sq', segment: [b.vertex, b.foot], value: height },
          { kind: 'length-sq', segment: [isoscelesTrapezoidRoles(b)!.near, b.foot], value: offset },
        )
      : null;
  },
});
