/** The target measure depends on both the checked share and its original cutting-plane incidence. */
import { RAD_ONE, radDiv, radMul, radSign, radSquare, radSub } from '../../math/rad';
import { vDot, vSub } from '../../math/vec3';
import { resolvePlane, resolvePoint } from '../claim/truth';
import type { Claim, RuleBinding, ProofSnapshot } from '../claim/types';
import { boundPremises, findClaim, makeRule, result, sameLine } from './pilotIncidence';
type Binding = Extract<RuleBinding, { kind: 'measure.trace-meeting' }>;
function selected(s: ProofSnapshot, b: Binding, facts: readonly Claim[]) {
  const plane = resolvePlane(s, b.plane),
    a = resolvePoint(s, b.a),
    end = resolvePoint(s, b.b);
  if (!plane || !a || !end || !radSign(vDot(plane.normal, vSub(end, a)))) return null;
  const division = findClaim(facts, 'division', (c) => c.point === b.point && sameLine([c.a, c.b], [b.a, b.b]));
  if (!division) return null;
  const t = division.a === b.a ? division.t : radSub(RAD_ONE, division.t);
  if (b.measure === 'ratio' && (radSign(t) <= 0 || radSign(radSub(RAD_ONE, t)) <= 0 || !radDiv(t, radSub(RAD_ONE, t)))) return null;
  const length = findClaim(facts, 'length-sq', (c) => sameLine(c.segment, [b.a, b.b]) && radSign(c.value) > 0);
  if (b.measure === 'length' && !length) return null;
  return {
    t,
    division,
    length,
    claims: [division, { kind: 'in-plane' as const, point: b.point, plane: b.plane }, ...(b.measure === 'length' ? [length!] : [])],
  };
}
export const traceMeetingReading = makeRule({
  id: 'measure.trace-meeting',
  family: 'planimetry',
  chapter: 'parallelism',
  cost: 1,
  print: 'step',
  *bindings() {
    /* The continuation retains the original request and its target point. */
  },
  bound: {
    domain: (_v, b) => new Set([b.a, b.b, b.point]).size === 3,
    *select(v, b) {
      const facts: Claim[] = [];
      for (const entry of v.facts) {
        if (!v.spend()) return;
        facts.push(entry.claim);
      }
      const chosen = selected(v.snapshot, b, facts);
      const premises = chosen && boundPremises(v, chosen.claims);
      if (premises) yield premises;
    },
  },
  hypotheses: (s, b, facts) => selected(s, b, facts)?.claims ?? null,
  conclude(s, b, premises) {
    const chosen = selected(s, b, premises);
    if (!chosen) return null;
    return b.measure === 'ratio'
      ? result({
          kind: 'length-ratio-sq',
          numerator: [b.a, b.point],
          denominator: [b.point, b.b],
          value: radSquare(radDiv(chosen.t, radSub(RAD_ONE, chosen.t))!),
        })
      : result({ kind: 'length-sq', segment: [b.a, b.point], value: radMul(radSquare(chosen.t), chosen.length!.value) });
  },
});
