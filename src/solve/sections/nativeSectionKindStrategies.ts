/** Bounded classification tails consume a certified native boundary and school metric proofs. */
import { factKey, immutable, stableKey } from '../claim/identity';
import type { Cycle, ProofContext, ProofSnapshot, SectionKindValue, Square, Triple } from '../claim/types';
import { lengthDemand as length, MetricSpine } from '../planning/metricDemands';
import { SECTION_AUTHORITY, sectionCapability } from '../rules/sectionSources';
import { appendNativeRectangleMetrics, appendNativeTriangleMetrics } from './nativeSectionMetrics';
import type { SectionPlanRecipe } from './types';

const sameCycle = (a: Cycle, b: Cycle) => factKey({ kind: 'convex-polygon', cycle: a }) === factKey({ kind: 'convex-polygon', cycle: b });

export function extendNativeSectionKindRecipes(
  base: ProofSnapshot,
  context: ProofContext,
  corner: SectionPlanRecipe,
): readonly SectionPlanRecipe[] {
  const cap = sectionCapability(base);
  if (
    cap?.family !== 'native-section' ||
    base.figure?.kind !== 'box' ||
    !SECTION_AUTHORITY.validate(base) ||
    !['synthetic', 'traces'].includes(context.method) ||
    corner.route ||
    corner.question.kind !== 'section-kind' ||
    base.section?.kind !== 'section-kind' ||
    corner.question.plane !== base.section.plane ||
    !sameCycle(cap.cycle, corner.cycle) ||
    corner.goalCorners.length ||
    Object.keys(corner.auxiliaries).length
  )
    return [];
  for (const [id, record] of Object.entries(base.planes))
    if (corner.planes[id] && stableKey(corner.planes[id]) !== stableKey(record)) return [];
  const s = new MetricSpine(base),
    cycle = corner.cycle;
  Object.assign(s.planes, corner.planes);
  const convex = { kind: 'convex-polygon' as const, cycle };
  let values: readonly SectionKindValue[];
  if (['box-corner-triangle', 'box-edge-point-triangle'].includes(cap.orbit) && cycle.length === 3) {
    // The orbit supplies no equality: derive every side from the original edge
    // lengths and authored division before requesting either strongest label.
    if (!appendNativeTriangleMetrics(s, cycle as Triple)) return [];
    for (const property of ['equilateral-triangle', 'isosceles-triangle'] as const)
      s.add({ kind: 'section.shape', cycle, property }, [convex, ...cycle.map((p, at) => length(p, cycle[(at + 1) % 3]))]);
    values = ['equilateral-triangle', 'isosceles-triangle'];
  } else if (['box-diagonal-rectangle', 'box-opposite-edge-rectangle'].includes(cap.orbit) && cycle.length === 4) {
    const square: Square = [cycle[0], cycle[1], cycle[2], cycle[3]];
    if (!appendNativeRectangleMetrics(s, square)) return [];
    // Shape discovery canonicalizes proved cycles. Request every finite traversal,
    // since a retained parallelogram can supply its reverse before the boundary does.
    for (const order of [cycle, [...cycle].reverse()])
      for (let start = 0; start < 4; start++) {
        const r = [...order.slice(start), ...order.slice(0, start)];
        s.add({ kind: 'section.shape', cycle: r, property: 'rhombus' }, [
          { kind: 'convex-polygon', cycle: r },
          { kind: 'shape', cycle: r, property: 'parallelogram' },
          { kind: 'shape', cycle: r, property: 'rectangle' },
          ...r.map((p, at) => length(p, r[(at + 1) % 4])),
        ]);
      }
    // Both are requests, never assertions. The final theorem requires equal sides for
    // square, and positively measured unequal adjacent sides for strict rectangle.
    values = ['square', 'rectangle'];
  } else return [];
  for (const value of values)
    s.add({ kind: 'section.kind-goal', plane: corner.question.plane, cycle, value }, [
      { kind: 'section-boundary', plane: corner.question.plane, cycle },
      convex,
      ...(['equilateral-triangle', 'isosceles-triangle'].includes(value)
        ? [
            { kind: 'shape' as const, cycle, property: value as 'equilateral-triangle' | 'isosceles-triangle' },
            ...(value === 'isosceles-triangle' ? cycle.map((p, at) => length(p, cycle[(at + 1) % 3])) : []),
          ]
        : [
            { kind: 'shape' as const, cycle, property: 'rectangle' as const },
            ...(value === 'square'
              ? [{ kind: 'shape' as const, cycle, property: 'rhombus' as const }]
              : [length(cycle[0], cycle[1]), length(cycle[1], cycle[2])]),
          ]),
    ]);
  const tail = s.demands.slice();
  s.demands.length = 0;
  for (const d of [...corner.demands, ...tail]) s.add(d.binding, d.facts);
  if (s.demands.length > 160) return [];
  return [
    immutable({
      ...corner,
      id: `${corner.id}.kind`,
      planes: s.planes,
      auxiliaries: s.auxiliaries,
      demands: s.demands,
      ruleIds: [...new Set(s.demands.map((d) => d.binding.kind))],
    }),
  ];
}
