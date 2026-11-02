/** Value-free inverse schemas. All metric constraints are discharged by the forward checker. */
import { canonicalLine } from '../claim/identity';
import { holds } from '../claim/truth';
import type { Claim } from '../claim/types';
import { drainInspectionCursor, INSPECTED, inspectionCursor, type InspectionSequence } from '../claim/inspectionCursor';
import type { BackwardObligation, BackwardView, ClaimPattern, RuleSpec } from '../claim/types';
const length = (a: string, b: string): ClaimPattern => ({ kind: 'length-sq', segment: canonicalLine([a, b]) });
const right = (at: string, a: string, b: string): ClaimPattern => ({
  kind: 'orthogonal-directions',
  first: canonicalLine([at, a]),
  second: canonicalLine([at, b]),
});
type TriangleKind = 'area.right-triangle' | 'area.base-altitude' | 'area.equilateral' | 'area.heron';
function* triangleAreaSteps(kind: TriangleKind, view: Omit<BackwardView, 'spend'>): InspectionSequence<BackwardObligation> {
  if (view.goal.kind !== 'triangle-area-sq') return;
  const triangle = view.goal.triangle;
  if (new Set(triangle).size !== 3 || !triangle.every((p) => view.points.includes(p))) return;
  if (kind === 'area.heron' || kind === 'area.equilateral') {
    yield INSPECTED;
    const [a, b, c] = triangle;
    yield {
      kind: 'value',
      value: {
        binding: { kind, triangle },
        premises: [length(a, b), length(b, c), length(c, a)],
        conditions: kind === 'area.equilateral' ? ['positive-lengths', 'equal-lengths'] : ['positive-lengths', 'nondegenerate-triangle'],
      },
    };
    return;
  }
  for (const vertex of triangle) {
    const [a, b] = triangle.filter((p) => p !== vertex);
    if (kind === 'area.right-triangle') {
      yield INSPECTED;
      yield {
        kind: 'value',
        value: {
          binding: { kind, triangle, rightVertex: vertex },
          premises: [right(vertex, a, b), length(vertex, a), length(vertex, b)],
          conditions: ['positive-lengths'],
        },
      };
      continue;
    }
    // A foot is an admitted object, never a coordinate guess or an unbounded new construction.
    for (const foot of view.points) {
      yield INSPECTED;
      const definition = view.snapshot.points[foot]?.definition;
      if (
        foot === vertex ||
        definition?.kind !== 'foot-line' ||
        definition.point !== vertex ||
        canonicalLine(definition.line).join('\0') !== canonicalLine([a, b]).join('\0')
      )
        continue;
      yield {
        kind: 'value',
        value: {
          binding: { kind, triangle, vertex, foot },
          premises: [
            { kind: 'on-line', point: foot, line: canonicalLine([a, b]) },
            { kind: 'orthogonal-directions', first: canonicalLine([vertex, foot]), second: canonicalLine([a, b]) },
            length(a, b),
            length(vertex, foot),
          ],
          conditions: ['positive-lengths'],
        },
      };
    }
  }
}
export function triangleAreaBackward(kind: TriangleKind): NonNullable<RuleSpec['backward']> {
  const open = (view: Omit<BackwardView, 'spend'>) => inspectionCursor(triangleAreaSteps(kind, view));
  return function* (view) {
    yield* drainInspectionCursor(open(view), view.spend);
  };
}
function* pythagorasSteps(
  kind: 'metric.pythagoras' | 'metric.pythagoras-leg',
  view: Omit<BackwardView, 'spend'>,
): InspectionSequence<BackwardObligation> {
  if (view.goal.kind !== 'length-sq') return;
  const [u, v] = canonicalLine(view.goal.segment);
  if (u === v || ![u, v].every((p) => view.points.includes(p))) return;
  const held = view.early
    ? new Map(
        (view.factsOfKind?.('length-sq') ?? view.facts ?? [])
          .filter((claim) => claim.kind === 'length-sq')
          .map((claim) => [canonicalLine(claim.segment).join('\0'), claim]),
      )
    : null;
  for (const third of view.points) {
    yield INSPECTED;
    if (third === u || third === v) continue;
    const bindings =
      kind === 'metric.pythagoras'
        ? [{ kind, at: third, a: u, b: v } as const]
        : [{ kind, at: u, a: third, b: v } as const, { kind, at: v, a: third, b: u } as const];
    for (const binding of bindings) {
      yield INSPECTED;
      const first = length(binding.at, binding.a),
        second = kind === 'metric.pythagoras' ? length(binding.at, binding.b) : length(binding.a, binding.b);
      const firstHeld = held?.get(canonicalLine([binding.at, binding.a]).join('\0')),
        secondHeld = held?.get(canonicalLine(kind === 'metric.pythagoras' ? [binding.at, binding.b] : [binding.a, binding.b]).join('\0'));
      if (view.early && (!firstHeld || !secondHeld)) continue;
      // Exact geometry screens theorem roles only; the perpendicular remains an independently checked open hypothesis.
      if (view.geometricScreening && !holds(view.snapshot, right(binding.at, binding.a, binding.b) as Claim)) continue;
      yield {
        kind: 'value',
        value: {
          binding,
          premises: [right(binding.at, binding.a, binding.b), firstHeld ?? first, secondHeld ?? second],
          conditions: kind === 'metric.pythagoras' ? ['positive-lengths'] : ['positive-lengths', 'positive-difference'],
        },
      };
    }
  }
}
export function pythagorasBackward(kind: 'metric.pythagoras' | 'metric.pythagoras-leg'): NonNullable<RuleSpec['backward']> {
  const open = (view: Omit<BackwardView, 'spend'>) => inspectionCursor(pythagorasSteps(kind, view));
  return function* (view) {
    yield* drainInspectionCursor(open(view), view.spend);
  };
}
