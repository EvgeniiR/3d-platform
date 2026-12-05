/** The perpendicular leg equals the hypotenuse times the sine of the angle between their carriers at the base. */
import { RAD_ONE, radMul, radSign, radSub } from '../../math/rad';
import type { Claim, ProofSnapshot, RuleBinding } from '../claim/types';
import { boundPremises, direction, findClaim, makeRule, result, sameLine } from './pilotIncidence';
import { theoremLength } from './theoremDeclaration';

type Binding = Extract<RuleBinding, { kind: 'metric.altitude-sine' }>;
const angle = (b: Binding) => ({
  kind: 'angle' as const,
  target: { kind: 'rays' as const, at: b.at, first: b.reference, second: b.line.find((end) => end !== b.at)! },
});
const geometry = (b: Binding): readonly Claim[] => [
  { kind: 'on-line', point: b.point, line: [b.at, b.reference] },
  { kind: 'foot-line', point: b.point, line: b.line, foot: b.foot },
];
const domain = (snapshot: ProofSnapshot, b: Binding): boolean =>
  b.line.includes(b.at) &&
  !!direction(snapshot, b.line) &&
  !!direction(snapshot, [b.at, b.reference]) &&
  !!direction(snapshot, [b.at, b.foot]) &&
  !!direction(snapshot, [b.point, b.foot]) &&
  !!direction(snapshot, [b.at, b.point]);
const positiveSine = (c: Extract<Claim, { kind: 'angle' }>): boolean => radSign(radSub(RAD_ONE, c.value.cosSquared)) > 0;

export const metricAltitudeSine = makeRule({
  id: 'metric.altitude-sine',
  theorem: {
    outputKinds: ['length-sq'],
    outputs: (b) => [theoremLength(b.point, b.foot)],
    dependencies: (b) => ({ points: [b.point, b.foot, b.at, b.reference, ...b.line], planes: [] }),
  },
  family: 'planimetry',
  chapter: 'planimetry',
  cost: 2,
  print: 'step',
  bound: {
    domain: (view, b) => domain(view.snapshot, b),
    *select(view, b) {
      const placements = boundPremises(view, geometry(b));
      if (!placements) return;
      for (const measured of view.matchingShape(angle(b), (c) => c.kind === 'angle' && positiveSine(c)))
        for (const hypotenuse of view.matchingShape(theoremLength(b.at, b.point), (c) => c.kind === 'length-sq' && radSign(c.value) > 0)) {
          if (!view.spend()) return;
          yield [...placements, measured, hypotenuse];
        }
    },
  },
  *bindings(view) {
    for (const binding of view.requestedBindings ?? []) {
      if (!view.spend()) return;
      if (binding.kind === 'metric.altitude-sine') yield binding;
    }
  },
  hypotheses(snapshot, b, facts) {
    if (!domain(snapshot, b)) return null;
    const reference = angle(b).target;
    const measured = findClaim(
      facts,
      'angle',
      (c) =>
        c.target.kind === 'rays' &&
        c.target.at === reference.at &&
        sameLine([c.target.first, c.target.second], [reference.first, reference.second]) &&
        positiveSine(c),
    );
    const hypotenuse = findClaim(facts, 'length-sq', (c) => sameLine(c.segment, [b.at, b.point]) && radSign(c.value) > 0);
    return measured && hypotenuse ? [...geometry(b), measured, hypotenuse] : null;
  },
  conclude(_snapshot, b, [, , measured, hypotenuse]) {
    if (measured.kind !== 'angle' || hypotenuse.kind !== 'length-sq') return null;
    // Reversing either ray supplements its angle and leaves the squared sine unchanged.
    return result(theoremLength(b.point, b.foot, radMul(hypotenuse.value, radSub(RAD_ONE, measured.value.cosSquared))));
  },
});
