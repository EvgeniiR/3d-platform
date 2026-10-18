/** Signed Menelaus: two authored/proved side shares and a checked transversal determine the third. */
import { RAD_ONE, radDiv, radIsZero, radMul, radSub } from '../../math/rad';
import type { Claim, DivisionRef, RuleBinding } from '../claim/types';
import { boundPremises, findClaim, makeRule, result, sameLine } from './pilotIncidence';

type Binding = Extract<RuleBinding, { kind: 'section.menelaus' }>;
type Division = Extract<Claim, { kind: 'division' }>;
const references = (b: Binding): readonly DivisionRef[] => [
  { point: b.first, a: b.triangle[0], b: b.triangle[1] },
  { point: b.second, a: b.triangle[1], b: b.triangle[2] },
];
function oriented(facts: readonly Claim[], ref: DivisionRef) {
  const claim = findClaim(facts, 'division', (c) => c.point === ref.point && sameLine([c.a, c.b], [ref.a, ref.b]));
  return claim ? { claim, t: claim.a === ref.a ? claim.t : radSub(RAD_ONE, claim.t) } : null;
}
function intercept(first: Division, second: Division, b: Binding) {
  const [m, n] = references(b).map((r) => oriented([first, second], r)!.t),
    remainder = radMul(radSub(RAD_ONE, m), radSub(RAD_ONE, n));
  if ([m, n, radSub(RAD_ONE, m), radSub(RAD_ONE, n)].some(radIsZero)) return null;
  return radDiv(remainder, radSub(remainder, radMul(m, n)));
}
function fixed(b: Binding): Claim[] {
  return [
    { kind: 'noncollinear', triangle: b.triangle },
    { kind: 'on-line', point: b.target, line: [b.first, b.second] },
    { kind: 'on-line', point: b.target, line: [b.triangle[2], b.triangle[0]] },
  ];
}
export const sectionMenelaus = makeRule({
  id: 'section.menelaus',
  family: 'planimetry',
  chapter: 'parallelism',
  cost: 1,
  print: 'step',
  *bindings() {
    /* A finite planner names each of the two textbook transversals. */
  },
  bound: {
    domain: (_v, b) => new Set(b.triangle).size === 3 && new Set([b.first, b.second, b.target]).size === 3,
    *select(v, b) {
      const premises = boundPremises(v, fixed(b));
      if (!premises) return;
      const [a, c] = references(b);
      for (const first of v.matching('division', (d) => d.point === a.point && sameLine([d.a, d.b], [a.a, a.b])))
        for (const second of v.matching('division', (d) => d.point === c.point && sameLine([d.a, d.b], [c.a, c.b]))) {
          if (!v.spend()) return;
          if (intercept(first, second, b)) yield [...premises, first, second];
        }
    },
  },
  hypotheses(_s, b, facts) {
    if (new Set(b.triangle).size !== 3 || new Set([b.first, b.second, b.target]).size !== 3) return null;
    const [first, second] = references(b).map((r) => oriented(facts, r));
    return first && second && intercept(first.claim, second.claim, b) ? [...fixed(b), first.claim, second.claim] : null;
  },
  conclude(_s, b, premises) {
    const [first, second] = references(b).map((r) => oriented(premises, r)!.claim),
      t = intercept(first, second, b);
    return t ? result({ kind: 'division', point: b.target, a: b.triangle[2], b: b.triangle[0], t }) : null;
  },
});
