/** Finite tetrahedron bimedians: one semantic witness, with every division proved by a theorem. */
import { RAD_ONE, radEq, radFromRat } from '../../math/rad';
import { rat } from '../../math/rational';
import { canonicalLine, compare, factKey, immutable, stableKey } from '../claim/identity';
import type { LineRef, ProofContext, ProofSnapshot, RuleBinding, Square, Triple } from '../claim/types';
import type { ClaimDemand } from '../planning/demandTypes';
import type { DistanceRecipe } from '../planning/distanceTypes';
import { MetricSpine } from '../planning/metricDemands';
import { sectionNativeFaces } from '../rules/sectionIncidence';
import type { SolveInput } from '../types';

type Segments = Extract<RuleBinding, { kind: 'position.concurrent' }>['segments'];
type Division = Extract<ClaimDemand, { kind: 'division' }>;
const HALF = radFromRat(rat(1, 2));
const lineKey = (line: LineRef) => stableKey(canonicalLine(line));
const reverse = ([a, b]: LineRef): LineRef => [b, a];
const parallel = (first: LineRef, second: LineRef): ClaimDemand => ({ kind: 'parallel-directions', first, second });
const noncollinear = (triangle: Triple): ClaimDemand => ({ kind: 'noncollinear', triangle });
const division = (point: string, [a, b]: LineRef): Division => ({ kind: 'division', point, a, b, t: HALF });

/** The source, not a midpoint's numerical realization, supplies its native edge role. */
function sourceHalf(base: ProofSnapshot, point: string): Division | null {
  const record = base.points[point],
    figure = base.figure;
  if (record?.origin !== 'given' || figure?.kind !== 'regular-tetrahedron') return null;
  const d = record.definition;
  if (d.kind !== 'midpoint' && d.kind !== 'division') return null;
  if (d.a === d.b || ![d.a, d.b].every((end) => figure.vertices.includes(end))) return null;
  if (d.kind === 'division' && !radEq(d.t, HALF)) return null;
  const expected = division(point, [d.a, d.b]);
  const source = Object.values(base.sources).find(
    (entry) =>
      entry.origin.kind === 'point-definition' &&
      entry.origin.point === point &&
      entry.claim.kind === 'division' &&
      factKey(entry.claim) === factKey(expected),
  );
  return source?.claim.kind === 'division' ? source.claim : null;
}

function midline(spine: MetricSpine, first: Division, second: Division): LineRef | null {
  const apex = [first.a, first.b].find((point) => point === second.a || point === second.b);
  if (!apex) return null;
  const reference: LineRef = [first.a === apex ? first.b : first.a, second.a === apex ? second.b : second.a];
  const face = sectionNativeFaces(spine.base.figure!).find((cycle) => [apex, ...reference].every((point) => cycle.includes(point)));
  if (!face || face.length !== 3) return null;
  const triangle = face as Triple,
    plane = spine.carrier(triangle);
  spine.add({ kind: 'section.native-face', cycle: face, plane });
  spine.add({ kind: 'section.noncollinear', cycle: face, triangle }, [{ kind: 'convex-polygon', cycle: face }]);
  spine.add({ kind: 'section.thales-converse', apex, first: reference, second: [first.point, second.point] }, [
    noncollinear([apex, ...reference]),
    first,
    second,
  ]);
  return reference;
}

function midpointParallelogram(spine: MetricSpine, cycle: Square, halves: ReadonlyMap<string, Division>): boolean {
  const [a, b, c, d] = cycle,
    first: LineRef = [a, b],
    second: LineRef = [d, c],
    reference = midline(spine, halves.get(a)!, halves.get(b)!),
    other = midline(spine, halves.get(d)!, halves.get(c)!);
  if (!reference || !other || stableKey(reference) !== stableKey(other)) return false;
  spine.add({ kind: 'section.scale-compose', first, via: reference, second }, [
    { kind: 'directed-scale', first, second: reference, scale: HALF },
    { kind: 'directed-scale', first: second, second: other, scale: HALF },
  ]);
  // The leaf consumes the actual unit scale; the planner never substitutes an equality source.
  spine.add({ kind: 'section.parallelogram', cycle }, [{ kind: 'directed-scale', first, second, scale: RAD_ONE }]);
  return true;
}

function collinear(spine: MetricSpine, first: LineRef, second: LineRef, line: LineRef): boolean {
  const carrier = canonicalLine(line);
  if (![...first, ...second].every((point) => spine.membership(point, { kind: 'line', line: carrier }))) return false;
  const pair = [canonicalLine(first), canonicalLine(second)].sort((a, b) => compare(lineKey(a), lineKey(b)));
  // Incidence insertion order may reverse the proposer's endpoints; these are the same two requested carriers.
  for (const a of [pair[0], reverse(pair[0])])
    for (const b of [pair[1], reverse(pair[1])])
      spine.add(
        { kind: 'section.collinear-directions', first: a, second: b, carrier },
        [...new Set([...first, ...second])].map((point) => ({ kind: 'on-line', point, line: carrier })),
      );
  return true;
}

function diagonalDirections(spine: MetricSpine, cycle: Square, point: string): boolean {
  const [a, b, c, d] = cycle,
    first: LineRef = [a, c],
    second: LineRef = [b, d],
    triangle: Triple = [a, b, c];
  spine.add({ kind: 'section.noncollinear', triangle, cycle }, [{ kind: 'convex-polygon', cycle }]);
  if (!collinear(spine, [a, point], first, first) || !collinear(spine, [a, b], [a, b], [a, b])) return false;
  for (const [target, reference] of [
    [[a, b, point], triangle],
    [
      [a, point, b],
      [a, c, b],
    ],
  ] as readonly (readonly [Triple, Triple])[]) {
    spine.add({ kind: 'section.noncollinear-transfer', triangle: target, reference }, [
      noncollinear(reference),
      parallel([target[0], target[1]], [reference[0], reference[1]]),
      parallel([target[0], target[2]], [reference[0], reference[2]]),
    ]);
    const sides: LineRef[] = [
      [target[0], target[1]],
      [target[0], target[2]],
      [target[1], target[2]],
    ];
    const pair = sides.filter((side) => side.includes(point));
    spine.add({ kind: 'section.nonparallel', triangle: target, first: pair[0], second: pair[1] }, [noncollinear(target)]);
  }
  // This registry entry requests a theorem's output, not a change to the witness's midpoint definition.
  spine.registerDivision(point, b, d, HALF);
  if (!collinear(spine, second, [point, b], second)) return false;
  for (const referenceFirst of [
    [a, point],
    [point, a],
  ] as LineRef[])
    for (const referenceSecond of [
      [b, point],
      [point, b],
    ] as LineRef[])
      for (const targetFirst of [first, reverse(first)])
        for (const targetSecond of [second, reverse(second)])
          spine.add({ kind: 'section.nonparallel-transfer', first: targetFirst, second: targetSecond, referenceFirst, referenceSecond }, [
            { kind: 'not-parallel-directions', first: referenceFirst, second: referenceSecond },
            parallel(first, referenceFirst),
            parallel(second, referenceSecond),
          ]);
  return true;
}

/** This pure planner neither widens public capability nor searches for a proof. */
export function planPositionConcurrency(input: {
  readonly base: ProofSnapshot;
  readonly context: ProofContext;
  readonly segments: Segments;
  readonly route?: SolveInput['route'];
}): readonly DistanceRecipe[] {
  const { base, context, segments, route } = input;
  if (context.method !== 'synthetic' || route || !base.admission || base.figure?.kind !== 'regular-tetrahedron') return [];
  if (segments.length !== 3 || segments.some((segment) => segment.length !== 2) || new Set(segments.flat()).size !== 6) return [];
  const halves = new Map<string, Division>();
  for (const point of segments.flat()) {
    const half = sourceHalf(base, point);
    if (!half) return [];
    halves.set(point, half);
  }
  if (new Set([...halves.values()].map((half) => lineKey([half.a, half.b]))).size !== 6) return [];
  if (segments.some((ends) => new Set(ends.flatMap((point) => [halves.get(point)!.a, halves.get(point)!.b])).size !== 4)) return [];
  const spine = new MetricSpine(base);
  if (!segments.flat().every((point) => spine.construct(point))) return [];
  const [hub, second, third] = segments,
    cycles: readonly [Square, Square] = [
      [hub[0], second[0], hub[1], second[1]],
      [hub[0], third[0], hub[1], third[1]],
    ];
  if (!cycles.every((cycle) => midpointParallelogram(spine, cycle, halves))) return [];
  const point = spine.addAux({ kind: 'midpoint', a: hub[0], b: hub[1] }, 'T');
  if (!spine.construct(point)) return [];
  for (const cycle of cycles)
    spine.add({ kind: 'section.diagonal-midpoints', cycle, point }, [
      { kind: 'shape', cycle, property: 'parallelogram' },
      division(point, hub),
    ]);
  if (!diagonalDirections(spine, cycles[0], point)) return [];
  spine.add({ kind: 'position.concurrent', segments, point }, [
    ...segments.map((segment) => division(point, segment)),
    { kind: 'not-parallel-directions', first: hub, second },
  ]);
  const recipe = spine.finish('position.tetrahedron-bimedians');
  if (!recipe) return [];
  // This affine argument needs native face incidence, but no regularity or metric definition expansion.
  const demands = recipe.demands.filter(({ binding }) => binding.kind !== 'definition.regular-base');
  return immutable([
    { ...recipe, demands, ruleIds: [...new Set(demands.map(({ binding }) => binding.kind))].sort(compare), witnesses: [point] },
  ]);
}
