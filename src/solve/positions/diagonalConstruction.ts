/** Shared school lemmas for midpoint parallelograms and their diagonal incidence. */
import { RAD_ONE, radFromRat } from '../../math/rad';
import { rat } from '../../math/rational';
import { canonicalLine, compare, stableKey } from '../claim/identity';
import type { LineRef, Square, Triple } from '../claim/types';
import type { ClaimDemand } from '../planning/demandTypes';
import { MetricSpine, lengthDemand } from '../planning/metricDemands';
import { sectionNativeFaces } from '../rules/sectionIncidence';
type Division = Extract<ClaimDemand, { kind: 'division' }>;
const HALF = radFromRat(rat(1, 2));
const lineKey = (line: LineRef) => stableKey(canonicalLine(line));
const reverse = ([a, b]: LineRef): LineRef => [b, a];
const parallel = (first: LineRef, second: LineRef): ClaimDemand => ({ kind: 'parallel-directions', first, second });
const noncollinear = (triangle: Triple): ClaimDemand => ({ kind: 'noncollinear', triangle });
function midline(spine: MetricSpine, first: Division, second: Division): LineRef | null {
  const apex = [first.a, first.b].find((point) => point === second.a || point === second.b);
  if (!apex) return null;
  const reference: LineRef = [first.a === apex ? first.b : first.a, second.a === apex ? second.b : second.a];
  const face = sectionNativeFaces(spine.base.figure!).find((cycle) => [apex, ...reference].every((point) => cycle.includes(point)));
  const triangle: Triple = [apex, ...reference];
  if (face) {
    const plane = spine.carrier(face.slice(0, 3) as unknown as Triple);
    spine.add({ kind: 'section.native-face', cycle: face, plane });
    spine.add({ kind: 'section.noncollinear', cycle: face, triangle }, [{ kind: 'convex-polygon', cycle: face }]);
  } else {
    if (!triangle.every((point, i) => spine.ensureLength(point, triangle[(i + 1) % 3]))) return null;
    spine.add(
      { kind: 'area.heron', triangle },
      triangle.map((point, i) => lengthDemand(point, triangle[(i + 1) % 3])),
    );
    spine.add({ kind: 'section.noncollinear-area', triangle }, [{ kind: 'triangle-area-sq', triangle }]);
  }
  spine.add({ kind: 'section.thales-converse', apex, first: reference, second: [first.point, second.point] }, [
    noncollinear([apex, ...reference]),
    first,
    second,
  ]);
  return reference;
}

export function appendMidpointParallelogram(spine: MetricSpine, cycle: Square, halves: ReadonlyMap<string, Division>): boolean {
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

export function appendDiagonalDirections(spine: MetricSpine, cycle: Square, point: string): boolean {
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
