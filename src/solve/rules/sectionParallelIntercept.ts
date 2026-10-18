/** The intercept theorem in a parallelogram, retaining its directed source division. */
import { RAD_ONE, radSub } from '../../math/rad';
import type { Claim, RuleBinding } from '../claim/types';
import { boundPremises, direction, findClaim, makeRule, result, sameLine } from './pilotIncidence';

type Binding = Extract<RuleBinding, { kind: 'section.parallel-intercept' }>;
const expected = (b: Binding, division: Extract<Claim, { kind: 'division' }>): readonly Claim[] => [
  { kind: 'equal-directed-segments', first: [b.a, b.b], second: [b.p, b.q] },
  { kind: 'not-parallel-directions', first: [b.a, b.b], second: [b.a, b.p] },
  division,
  { kind: 'on-line', point: b.m, line: [b.b, b.q] },
  { kind: 'parallel-directions', first: [b.h, b.m], second: [b.a, b.b] },
];
export const sectionParallelIntercept = makeRule({
  id: 'section.parallel-intercept',
  family: 'planimetry',
  chapter: 'parallelism',
  cost: 1,
  print: 'step',
  *bindings(view) {
    for (const b of view.requestedBindings ?? []) {
      if (!view.spend()) return;
      if (b.kind === 'section.parallel-intercept') yield b;
    }
  },
  bound: {
    domain: (v, b) => new Set([b.a, b.b, b.p, b.q]).size === 4 && !!direction(v.snapshot, [b.h, b.m]),
    *select(v, b) {
      for (const d of v.matching('division', (d) => d.point === b.h && sameLine([d.a, d.b], [b.a, b.p]))) {
        const p = boundPremises(v, expected(b, d));
        if (p) yield p;
      }
    },
  },
  hypotheses(s, b, f) {
    if (new Set([b.a, b.b, b.p, b.q]).size !== 4 || !direction(s, [b.h, b.m])) return null;
    const d = findClaim(f, 'division', (d) => d.point === b.h && sameLine([d.a, d.b], [b.a, b.p]));
    return d ? expected(b, d) : null;
  },
  conclude(_s, b, p) {
    const d = p[2];
    if (d.kind !== 'division') return null;
    return result(
      { kind: 'division', point: b.m, a: b.b, b: b.q, t: d.a === b.a ? d.t : radSub(RAD_ONE, d.t) },
      { kind: 'equal-directed-segments', first: [b.h, b.m], second: [b.a, b.b] },
    );
  },
});
