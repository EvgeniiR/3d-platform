/** The altitude of a triangle of known area: twice the area over the side it falls on, with no assumption about its angles. */
import { radDiv, radMulRat, radSign } from '../../math/rad';
import { rat } from '../../math/rational';
import type { BoundRuleView, Claim, RuleBinding, Triple } from '../claim/types';
import { theoremLength } from './theoremDeclaration';
import { boundPremises, findClaim, line, makeRule, result, sameLine } from './pilotIncidence';

type Binding = Extract<RuleBinding, { kind: 'metric.altitude-area' }>;
const triangleOf = ({ at, a, b }: Binding): Triple => [at, a, b];
const sameTriangle = (first: Triple, second: Triple) => first.every((point) => second.includes(point));
const footClaim = (b: Binding): Claim => ({ kind: 'foot-line', point: b.at, line: line(b.a, b.b), foot: b.foot });

export const metricAltitudeArea = makeRule({
  id: 'metric.altitude-area',
  theorem: {
    outputKinds: ['length-sq'],
    reads: ['foot-line', 'triangle-area-sq', 'length-sq'],
    outputs: (binding) => {
      return [theoremLength(binding.at, binding.foot)];
    },
    dependencies: (binding) => ({ points: [binding.at, binding.a, binding.b, binding.foot], planes: [] }),
  },
  family: 'planimetry',
  chapter: 'planimetry',
  cost: 1,
  print: 'step',
  *bindings(view) {
    for (const { claim } of view.facts)
      if (claim.kind === 'foot-line')
        yield { kind: 'metric.altitude-area', at: claim.point, a: claim.line[0], b: claim.line[1], foot: claim.foot };
  },
  bound: {
    domain: (_view, b) => new Set([b.at, b.a, b.b]).size === 3,
    *select(view: BoundRuleView, b) {
      const foot = boundPremises(view, [footClaim(b)]);
      if (!foot) return;
      for (const base of view.matching('length-sq', (claim) => sameLine(claim.segment, line(b.a, b.b)) && radSign(claim.value) > 0))
        for (const area of view.matching(
          'triangle-area-sq',
          (claim) => sameTriangle(claim.triangle, triangleOf(b)) && radSign(claim.value) > 0,
        )) {
          if (!view.spend()) return;
          yield [foot[0], base, area];
        }
    },
  },
  hypotheses(_snapshot, b, facts) {
    if (new Set([b.at, b.a, b.b]).size !== 3) return null;
    const base = findClaim(facts, 'length-sq', (claim) => sameLine(claim.segment, line(b.a, b.b)) && radSign(claim.value) > 0),
      area = findClaim(facts, 'triangle-area-sq', (claim) => sameTriangle(claim.triangle, triangleOf(b)) && radSign(claim.value) > 0);
    return base && area ? [footClaim(b), base, area] : null;
  },
  conclude(_snapshot, b, premises) {
    const [, base, area] = premises;
    if (base.kind !== 'length-sq' || area.kind !== 'triangle-area-sq') return null;
    const value = radDiv(radMulRat(area.value, rat(4n)), base.value);
    return value ? result(theoremLength(b.at, b.foot, value)) : null;
  },
});
