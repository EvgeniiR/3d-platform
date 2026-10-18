/** Unequal directed parallel bases force their two joining transversals to meet. */
import { RAD_ONE, radEq } from '../../math/rad';
import type { Claim, RuleBinding } from '../claim/types';
import { directedScaleValue } from './sectionRatios';
import { boundPremises, makeRule, result } from './pilotIncidence';
type Binding = Extract<RuleBinding, { kind: 'section.transversal-nonparallel' }>;
function selected(b: Binding, facts: readonly Claim[]): readonly Claim[] | null {
  const [a, c] = b.first,
    [d, e] = b.second;
  const scale = facts.find(
    (f) => (f.kind === 'directed-scale' || f.kind === 'equal-directed-segments') && directedScaleValue(f, [a, d], [c, e]),
  );
  if (!scale || (scale.kind !== 'directed-scale' && scale.kind !== 'equal-directed-segments')) return null;
  const k = directedScaleValue(scale, [a, d], [c, e]);
  return k && !radEq(k, RAD_ONE) ? [{ kind: 'noncollinear', triangle: [a, c, e] }, scale] : null;
}
export const transversalNonparallel = makeRule({
  id: 'section.transversal-nonparallel',
  family: 'planimetry',
  chapter: 'parallelism',
  cost: 1,
  print: 'step',
  *bindings() {
    /* Only a retained trace requests this finite side condition. */
  },
  bound: {
    domain: (_v, b) => new Set([...b.first, ...b.second]).size === 4,
    *select(v, b) {
      for (const kind of ['directed-scale', 'equal-directed-segments'] as const)
        for (const c of v.matching(kind)) {
          const claims = selected(b, [c]);
          const premises = claims && boundPremises(v, claims);
          if (premises) yield premises;
        }
    },
  },
  hypotheses: (_s, b, facts) => (new Set([...b.first, ...b.second]).size === 4 ? selected(b, facts) : null),
  conclude: (_s, b) => result({ kind: 'not-parallel-directions', first: b.first, second: b.second }),
});
