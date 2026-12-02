/** Parallel lines cut equal directed intercepts on the opposite sides of a parallelogram. */
import { RAD_ONE, radAdd, radEq, radSub } from '../../math/rad';
import { factKey } from '../claim/identity';
import type { Claim, RuleBinding } from '../claim/types';
import { boundPremises, direction, findClaim, makeRule, result, sameLine } from './pilotIncidence';

type Binding = Extract<RuleBinding, { kind: 'section.parallel-chord-intercept' }>;
function support(binding: Binding, facts: readonly Claim[]): readonly Claim[] | null {
  const [a, b, c, d] = binding.cycle;
  const shape = facts.find(
    (claim) =>
      (claim.kind === 'square' ||
        (claim.kind === 'shape' && ['parallelogram', 'rectangle', 'rhombus', 'square'].includes(claim.property))) &&
      factKey({ kind: 'convex-polygon', cycle: claim.cycle }) === factKey({ kind: 'convex-polygon', cycle: binding.cycle }),
  );
  const reference = findClaim(facts, 'division', (claim) => claim.point === binding.reference && sameLine([claim.a, claim.b], [a, b]));
  const through = findClaim(facts, 'division', (claim) => claim.point === binding.through && sameLine([claim.a, claim.b], [d, c]));
  return shape && reference && through
    ? [
        shape,
        reference,
        through,
        { kind: 'on-line', point: binding.point, line: [a, b] },
        { kind: 'parallel-directions', first: [binding.through, binding.point], second: [binding.reference, c] },
      ]
    : null;
}
export const parallelChordIntercept = makeRule({
  id: 'section.parallel-chord-intercept',
  theorem: {
    reads: ['square', 'shape', 'division', 'on-line', 'parallel-directions'],
    outputKinds: ['division', 'equal-directed-segments'],
    dependencies: (binding) => ({ points: [...binding.cycle, binding.reference, binding.through, binding.point], planes: [] }),
  },
  family: 'planimetry',
  chapter: 'parallelism',
  cost: 1,
  print: 'step',
  *bindings(view) {
    for (const binding of view.requestedBindings ?? []) {
      if (!view.spend()) return;
      if (binding.kind === 'section.parallel-chord-intercept') yield binding;
    }
  },
  bound: {
    domain: (view, binding) =>
      new Set(binding.cycle).size === 4 &&
      !!direction(view.snapshot, [binding.reference, binding.cycle[2]]) &&
      !!direction(view.snapshot, [binding.through, binding.point]),
    *select(view, binding) {
      const [a, b, c, d] = binding.cycle;
      const sameCycle = (cycle: readonly string[]) =>
        factKey({ kind: 'convex-polygon', cycle }) === factKey({ kind: 'convex-polygon', cycle: binding.cycle });
      const shapes = [
        ...view.matching('square', (claim) => sameCycle(claim.cycle)),
        ...view.matching(
          'shape',
          (claim) => sameCycle(claim.cycle) && ['parallelogram', 'rectangle', 'rhombus', 'square'].includes(claim.property),
        ),
      ];
      for (const shape of shapes)
        for (const reference of view.matching(
          'division',
          (claim) => claim.point === binding.reference && sameLine([claim.a, claim.b], [a, b]),
        ))
          for (const through of view.matching(
            'division',
            (claim) => claim.point === binding.through && sameLine([claim.a, claim.b], [d, c]),
          )) {
            const expected = support(binding, [shape, reference, through]);
            if (!expected) continue;
            const premises = boundPremises(view, expected);
            if (premises) yield premises;
          }
    },
  },
  hypotheses(snapshot, binding, facts) {
    return new Set(binding.cycle).size === 4 &&
      direction(snapshot, [binding.reference, binding.cycle[2]]) &&
      direction(snapshot, [binding.through, binding.point])
      ? support(binding, facts)
      : null;
  },
  conclude(_snapshot, binding, premises) {
    const reference = premises[1],
      through = premises[2];
    if (reference.kind !== 'division' || through.kind !== 'division') return null;
    const [a, b, c, d] = binding.cycle;
    const p = reference.a === a ? reference.t : radSub(RAD_ONE, reference.t);
    const q = through.a === d ? through.t : radSub(RAD_ONE, through.t);
    const division: Claim = { kind: 'division', point: binding.point, a, b, t: radSub(radAdd(p, q), RAD_ONE) };
    // The equality claim owns nonzero directed segments; coincident intercepts retain only the division.
    return radEq(q, RAD_ONE)
      ? result(division)
      : result(division, { kind: 'equal-directed-segments', first: [binding.reference, binding.point], second: [c, binding.through] });
  },
});
