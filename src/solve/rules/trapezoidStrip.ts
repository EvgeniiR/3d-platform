/** Equal outer bases let two adjacent trapezoid areas share their full perpendicular height. */
import { radAdd, radDiv, radEq, radFromInt, radMul, radSign, radSqrt } from '../../math/rad';
import { vLenSq, vSub } from '../../math/vec3';
import { holds, resolvePoint } from '../claim/truth';
import type { IncrementalGeometryView, IncrementalGeometryCursor } from './incrementalGeometry';
import { openPolygonMetric } from './polygonMetricProposals';
import { factKey } from '../claim/identity';
import { certifiesPolygonPartition, polygonChordPartitions, polygonChordPartitionsCursor } from '../claim/polygonPartitions';
import type { Claim, Cycle, LineRef, ProofSnapshot, RuleBinding, RuleRegistry, Square } from '../claim/types';
import { boundPremises, direction, findClaim, makeRule, result, sameLine } from './pilotIncidence';

type Binding = Extract<RuleBinding, { kind: 'section.area-trapezoid-strip' }>;
const edges = (cycle: Cycle): LineRef[] => cycle.map((point, i) => [point, cycle[(i + 1) % cycle.length]]);

/** Pure topology enumerates every admissible strip; geometry supplies none of its premises. */
export function trapezoidStripLayouts(cycle: Cycle, parts: readonly Cycle[]): readonly Pick<Binding, 'cycle' | 'parts' | 'bases'>[] {
  if (parts.length !== 2 || parts.some((part) => part.length !== 4) || !certifiesPolygonPartition(cycle, parts)) return [];
  const [first, second] = parts.map(edges);
  const shared = first.flatMap((edge, i) => second.flatMap((other, j) => (sameLine(edge, other) ? [{ edge, i, j }] : [])));
  if (shared.length !== 1) return [];
  const { edge, i, j } = shared[0];
  if (edges(cycle).some((outer) => sameLine(outer, edge))) return [];
  return [{ cycle, parts: parts as unknown as readonly [Square, Square], bases: [first[(i + 2) % 4], edge, second[(j + 2) % 4]] }];
}

function support(b: Binding): Claim[] {
  return [
    { kind: 'convex-polygon', cycle: b.cycle },
    { kind: 'polygon-partition', cycle: b.cycle, parts: b.parts },
    { kind: 'parallel-directions', first: b.bases[0], second: b.bases[1] },
    { kind: 'parallel-directions', first: b.bases[1], second: b.bases[2] },
    { kind: 'on-line', point: b.transversal[0], line: b.bases[0] },
    { kind: 'on-line', point: b.transversal[1], line: b.bases[2] },
    { kind: 'orthogonal-directions', first: b.transversal, second: b.bases[0] },
  ];
}
function valid(b: Binding) {
  return trapezoidStripLayouts(b.cycle, b.parts).some((layout) => layout.bases.every((base, i) => sameLine(base, b.bases[i])));
}

/** The exact model compares the outer bases; the theorem's check still reads their proved lengths. */
function equalOuterBases(snapshot: ProofSnapshot, { bases }: Binding) {
  const [outer, , opposite] = bases.map((segment) => {
    const [a, b] = segment.map((point) => resolvePoint(snapshot, point));
    return a && b ? vLenSq(vSub(b, a)) : null;
  });
  return !!outer && !!opposite && radEq(outer, opposite);
}

/** Invert the original strip theorem over polygon chords, retaining every premise as an open obligation. */
function* stripInverse(view: IncrementalGeometryView): IncrementalGeometryCursor {
  const goal = view.goal;
  if (goal.kind !== 'polygon-area-sq') return;
  const partitions = polygonChordPartitionsCursor(goal.cycle);
  while (true) {
    while (!view.spend()) yield { kind: 'checkpoint' };
    const step = partitions.step();
    if (step.kind === 'done') return;
    if (step.kind !== 'value') continue;
    for (const layout of trapezoidStripLayouts(step.value.cycle, step.value.parts))
      for (const first of layout.bases[0])
        for (const second of layout.bases[2]) {
          while (!view.spend()) yield { kind: 'checkpoint' };
          const binding: Binding = { kind: 'section.area-trapezoid-strip', ...layout, transversal: [first, second] };
          const snapshot = view.snapshot();
          // The exact model selects a perpendicular transversal and equal outer-base roles, never their proof.
          const geometric = support(binding);
          if (!geometric.every((claim) => holds(snapshot, claim))) continue;
          const metrics: Extract<Claim, { kind: 'length-sq' }>[] = [];
          for (const segment of [...binding.bases, binding.transversal]) {
            while (!view.spend()) yield { kind: 'checkpoint' };
            const a = resolvePoint(snapshot, segment[0]),
              b = resolvePoint(snapshot, segment[1]);
            if (!a || !b) break;
            const value = vLenSq(vSub(b, a));
            if (radSign(value) <= 0) break;
            metrics.push({ kind: 'length-sq', segment, value });
          }
          const [outer, middle, opposite] = metrics;
          if (
            !outer ||
            !middle ||
            !opposite ||
            metrics.length !== 4 ||
            !radEq(outer.value, opposite.value) ||
            !radSqrt(radMul(outer.value, middle.value))
          )
            continue;
          yield {
            kind: 'row',
            obligation: { binding, premises: [...geometric, ...metrics.map((claim) => openPolygonMetric(claim))], conditions: [] },
          };
        }
  }
}

export const sectionAreaTrapezoidStrip = makeRule({
  id: 'section.area-trapezoid-strip',
  theorem: {
    outputKinds: ['polygon-area-sq'],
    reads: [],
    backwardEarly: true,
    deferred: true,
    inverse: stripInverse,
    outputs: (binding) => [{ kind: 'polygon-area-sq', cycle: binding.cycle }],
    dependencies: (binding) => ({ points: [...new Set([...binding.cycle, ...binding.transversal])], planes: [] }),
  },
  backwardKinds: ['polygon-area-sq'],
  *backward(view) {
    if (view.goal.kind !== 'polygon-area-sq') return;
    for (const partition of polygonChordPartitions(view.goal.cycle, view.spend))
      for (const layout of trapezoidStripLayouts(partition.cycle, partition.parts))
        for (const first of layout.bases[0])
          for (const second of layout.bases[2]) {
            if (!view.spend()) return;
            const binding: Binding = { kind: 'section.area-trapezoid-strip', ...layout, transversal: [first, second] };
            // The exact model rejects a layout whose bases are not parallel or whose transversal is not perpendicular.
            if (
              valid(binding) &&
              [...binding.bases, binding.transversal].every((line) => !!direction(view.snapshot, line)) &&
              support(binding).every((claim) => holds(view.snapshot, claim)) &&
              equalOuterBases(view.snapshot, binding)
            )
              yield {
                binding,
                premises: [
                  ...support(binding),
                  ...[...binding.bases, binding.transversal].map((segment) => ({ kind: 'length-sq' as const, segment })),
                ],
                conditions: [],
              };
          }
  },
  family: 'planimetry',
  chapter: 'planimetry',
  cost: 3,
  print: 'step',
  *bindings(view) {
    const seen = new Set<string>();
    for (const binding of view.requestedBindings ?? []) {
      if (!view.spend()) return;
      if (binding.kind !== 'section.area-trapezoid-strip') continue;
      const key = JSON.stringify(binding);
      if (!seen.has(key)) {
        seen.add(key);
        yield binding;
      }
    }
    for (const { claim } of view.facts) {
      if (!view.spend()) return;
      if (claim.kind !== 'polygon-partition') continue;
      for (const layout of trapezoidStripLayouts(claim.cycle, claim.parts))
        for (const first of layout.bases[0])
          for (const second of layout.bases[2]) {
            if (!view.spend()) return;
            const binding: Binding = { kind: 'section.area-trapezoid-strip', ...layout, transversal: [first, second] },
              key = JSON.stringify(binding);
            if (!seen.has(key)) {
              seen.add(key);
              yield binding;
            }
          }
    }
  },
  bound: {
    domain: (view, b) => valid(b) && [...b.bases, b.transversal].every((line) => !!direction(view.snapshot, line)),
    *select(view, b) {
      const geometric = boundPremises(view, support(b));
      if (!geometric) return;
      const segments = [...b.bases, b.transversal];
      function* visit(at: number, selected: readonly Claim[]): Iterable<readonly Claim[]> {
        if (!view.spend()) return;
        if (at === segments.length) {
          const [u, middle, v] = selected;
          if (
            u.kind === 'length-sq' &&
            middle.kind === 'length-sq' &&
            v.kind === 'length-sq' &&
            radEq(u.value, v.value) &&
            radSqrt(radMul(u.value, middle.value))
          )
            yield [...geometric!, ...selected];
          return;
        }
        for (const length of view.matching('length-sq', (claim) => sameLine(claim.segment, segments[at]) && radSign(claim.value) > 0))
          yield* visit(at + 1, [...selected, length]);
      }
      yield* visit(0, []);
    },
  },
  hypotheses(snapshot, b, facts) {
    if (!valid(b) || ![...b.bases, b.transversal].every((line) => direction(snapshot, line))) return null;
    // The supporting claims are built here, so their key is not cached: compute it once, not once per fact.
    const geometric = support(b).map((claim) => {
      const key = factKey(claim);
      return facts.find((actual) => factKey(actual) === key);
    });
    const metrics = [...b.bases, b.transversal].map((segment) =>
      findClaim(facts, 'length-sq', (claim) => sameLine(segment, claim.segment) && radSign(claim.value) > 0),
    );
    if (geometric.some((claim) => !claim) || metrics.some((claim) => !claim)) return null;
    const [outer, middle, opposite] = metrics;
    if (!radEq(outer!.value, opposite!.value) || !radSqrt(radMul(outer!.value, middle!.value))) return null;
    return [
      ...geometric.filter((claim): claim is Claim => !!claim),
      ...metrics.filter((claim): claim is Extract<Claim, { kind: 'length-sq' }> => !!claim),
    ];
  },
  conclude(_snapshot, { cycle }, premises) {
    const [outer, middle, , height] = premises.slice(7);
    if (outer.kind !== 'length-sq' || middle.kind !== 'length-sq' || height.kind !== 'length-sq') return null;
    const product = radSqrt(radMul(outer.value, middle.value));
    if (!product) return null;
    const sumSquare = radAdd(radAdd(outer.value, middle.value), radMul(radFromInt(2), product));
    const value = radDiv(radMul(sumSquare, height.value), radFromInt(4));
    return value ? result({ kind: 'polygon-area-sq', cycle, value }) : null;
  },
});
export const TRAPEZOID_STRIP_RULES: RuleRegistry = [sectionAreaTrapezoidStrip];
