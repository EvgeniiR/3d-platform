/** Equal radii and the common height give congruent lateral right triangles. */
import { RAD_ONE, radEq, radSign, radSub } from '../../math/rad';
import { factKey } from '../claim/identity';
import type { Claim, RuleBinding } from '../claim/types';
import { validateFigureSource } from './figureSources';
import { boundPremises, findClaim, makeRule, result, sameLine } from './pilotIncidence';

export const sectionPyramidLateralCongruence = makeRule({
  id: 'section.pyramid-lateral-congruence',
  family: 'planimetry',
  chapter: 'polyhedra',
  cost: 2,
  print: 'step',
  *bindings(v) {
    for (const b of v.requestedBindings ?? []) {
      if (!v.spend()) return;
      if (b.kind === 'section.pyramid-lateral-congruence') yield b;
    }
  },
  hypotheses(s, b) {
    const f = validateFigureSource(s);
    if (
      f?.kind !== 'regular-pyramid' ||
      ![3, 4].includes(f.base.length) ||
      f.apex !== b.apex ||
      factKey({ kind: 'regular-polygon', cycle: f.base }) !== factKey({ kind: 'regular-polygon', cycle: b.cycle }) ||
      b.cycle.includes(b.centre) ||
      b.centre === b.apex
    )
      return null;
    return [
      ...b.cycle.map((point) => ({ kind: 'in-plane' as const, point, plane: f.basePlane })),
      { kind: 'not-in-plane', point: b.apex, plane: f.basePlane },
      { kind: 'regular-polygon', cycle: b.cycle },
      { kind: 'polygon-centre', point: b.centre, cycle: b.cycle },
      { kind: 'line-perp-plane', line: [b.apex, b.centre], plane: f.basePlane },
    ];
  },
  conclude(_s, b) {
    if (b.cycle.length === 3) {
      const claims: Claim[] = [];
      for (let i = 0; i < 3; i++)
        for (let j = i + 1; j < 3; j++)
          claims.push(
            { kind: 'equal-length', first: [b.apex, b.cycle[i]], second: [b.apex, b.cycle[j]] },
            { kind: 'equal-length', first: [b.cycle[i], b.cycle[(i + 1) % 3]], second: [b.cycle[j], b.cycle[(j + 1) % 3]] },
          );
      return result(...claims);
    }
    const [a, bb, c, d] = b.cycle;
    return result(
      { kind: 'equal-length', first: [b.apex, a], second: [b.apex, bb] },
      { kind: 'equal-length', first: [b.apex, d], second: [b.apex, c] },
      { kind: 'equal-length', first: [a, d], second: [bb, c] },
    );
  },
});
type Binding = Extract<RuleBinding, { kind: 'section.congruent-cevians' }>;
function premises(b: Binding, f: readonly Claim[]): readonly Claim[] | null {
  const [o, a, v] = b.firstTriangle,
    [p, c, w] = b.secondTriangle;
  if (new Set([o, a, v]).size !== 3 || new Set([p, c, w]).size !== 3 || b.first === b.second) return null;
  const first = findClaim(f, 'division', (d) => d.point === b.first && sameLine([d.a, d.b], [o, a]));
  const second = findClaim(f, 'division', (d) => d.point === b.second && sameLine([d.a, d.b], [p, c]));
  if (!first || !second) return null;
  const t = first.a === o ? first.t : radSub(RAD_ONE, first.t),
    u = second.a === p ? second.t : radSub(RAD_ONE, second.t);
  if (!radEq(t, u) || radSign(t) <= 0 || radSign(radSub(RAD_ONE, t)) <= 0) return null;
  return [
    { kind: 'equal-length', first: [o, a], second: [p, c] },
    { kind: 'equal-length', first: [o, v], second: [p, w] },
    { kind: 'equal-length', first: [a, v], second: [c, w] },
    first,
    second,
  ];
}
export const sectionCongruentCevians = makeRule({
  id: 'section.congruent-cevians',
  family: 'planimetry',
  chapter: 'planimetry',
  cost: 3,
  print: 'step',
  *bindings(v) {
    for (const b of v.requestedBindings ?? []) {
      if (!v.spend()) return;
      if (b.kind === 'section.congruent-cevians') yield b;
    }
  },
  bound: {
    domain: () => true,
    *select(v, b) {
      const e = premises(
          b,
          v.facts.map((f) => f.claim),
        ),
        p = e && boundPremises(v, e);
      if (p) yield p;
    },
  },
  hypotheses: (_s, b, f) => premises(b, f),
  conclude: (_s, b) => result({ kind: 'equal-length', first: [b.firstTriangle[2], b.first], second: [b.secondTriangle[2], b.second] }),
});
export const SECTION_CONGRUENCE_RULES = [sectionPyramidLateralCongruence, sectionCongruentCevians] as const;
