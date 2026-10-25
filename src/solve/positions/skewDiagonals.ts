/**
 * A diagonal of a parallelogram face and a line that translates the other diagonal along a native edge are skew. The plane of
 * the translated line also holds the other diagonal; the first diagonal meets that plane at the centre of the face, which is not
 * on the translated line because that line is parallel to the other diagonal and distinct from it.
 */
import { canonicalLine } from '../claim/identity';
import type { Cycle, LineRef, Square } from '../claim/types';
import type { ClaimDemand } from '../planning/demandTypes';
import { MetricSpine } from '../planning/metricDemands';
import { appendNativeDirectedEquality, appendParallelDirections } from '../planning/schoolConstructions';
import { sectionNativeFaces } from '../rules/sectionIncidence';
import { outside, proveParallel } from './goalGeneration';
import type { PositionPlannerInput, PositionRecipe } from './types';

const member = (point: string, plane: string): ClaimDemand => ({ kind: 'in-plane', point, plane });
const on = (point: string, line: LineRef): ClaimDemand => ({ kind: 'on-line', point, line });
const parallel = (first: LineRef, second: LineRef): ClaimDemand => ({ kind: 'parallel-directions', first, second });

interface Geometry {
  readonly face: Cycle;
  /** The diagonal of the face that the plane meets, and the other diagonal `[b, d]`. */
  readonly crossing: LineRef;
  readonly b: string;
  readonly d: string;
  /** The translated line `[x, y]`: `x` is the image of `b`, `y` the image of `d`. */
  readonly x: string;
  readonly y: string;
  readonly other: LineRef;
}

/**
 * Lines translated onto each other along native edges: the joining edges are equal and parallel (a chain of native equalities
 * when the figure does not state them directly), so the lines are opposite sides of a parallelogram.
 */
function translated(spine: MetricSpine, first: LineRef, second: LineRef): boolean {
  if (appendParallelDirections(spine, first, second) || proveParallel(spine, first, second)) return true;
  for (const [r, s] of [
    [second[0], second[1]],
    [second[1], second[0]],
  ]) {
    const trial = spine.fork();
    if (!appendNativeDirectedEquality(trial, [first[0], r], [first[1], s])) continue;
    const fact = appendNativeDirectedEquality(spine, [first[0], r], [first[1], s])!;
    spine.add({ kind: 'section.parallelogram', cycle: [first[0], r, s, first[1]] }, [fact]);
    if (proveParallel(spine, first, [r, s])) return true;
  }
  return false;
}

function build(spine: MetricSpine, g: Geometry): boolean {
  const { face, crossing, b, d, x, y, other } = g;
  const [a] = crossing.filter((p) => p !== b && p !== d);
  const planeF = spine.carrier([face[0], face[1], face[2]]);
  // The face is a parallelogram with the centre o on both diagonals.
  if (!appendParallelDirections(spine, [face[0], face[1]], [face[2], face[3]])) return false;
  if (!appendParallelDirections(spine, [face[1], face[2]], [face[3], face[0]])) return false;
  const square = face as unknown as Square;
  spine.add({ kind: 'section.native-face', cycle: face, plane: planeF });
  spine.add({ kind: 'section.shape', cycle: square, property: 'parallelogram' }, [
    { kind: 'convex-polygon', cycle: face },
    parallel([face[0], face[1]], [face[2], face[3]]),
    parallel([face[1], face[2]], [face[3], face[0]]),
  ]);
  const o = spine.addAux({ kind: 'midpoint', a: crossing[0], b: crossing[1] }, 'K');
  if (!spine.construct(o)) return false;
  const division = spine.division(o)!;
  spine.add({ kind: 'section.diagonal-midpoints', cycle: square, point: o }, [
    { kind: 'shape', cycle: square, property: 'parallelogram' },
    division,
  ]);
  if (!spine.membership(o, { kind: 'line', line: crossing })) return false;
  const diagonal = canonicalLine([b, d]);
  spine.registerDivision(o, b, d, division.t);
  if (!spine.membership(o, { kind: 'line', line: diagonal })) return false;
  // The plane through the translated line: it holds b, d and y, and x by the parallel [b, x] ∥ [d, y].
  const pi = spine.carrier([b, d, y]);
  for (const p of [b, d, y]) if (!spine.membership(p, { kind: 'plane', plane: pi })) return false;
  const direction = canonicalLine([d, y]);
  if (!spine.contained(direction, pi) || !translated(spine, [b, x], direction)) return false;
  spine.add({ kind: 'section.direction-contained', line: direction, plane: pi }, [{ kind: 'line-in-plane', line: direction, plane: pi }]);
  spine.add({ kind: 'section.parallel-membership', point: x, through: b, direction, plane: pi }, [
    member(b, pi),
    parallel([b, x], direction),
    { kind: 'direction-in-plane', line: direction, plane: pi },
  ]);
  spine.registerMembership(x, { kind: 'plane', plane: pi });
  if (!spine.contained(other, pi) || !spine.membership(o, { kind: 'plane', plane: pi })) return false;
  // The first diagonal leaves the plane at a: a plane through b, d and y differs from the face plane.
  spine.add({ kind: 'position.native-outside', point: y, plane: planeF, face });
  spine.add({ kind: 'position.outside-spanned', point: a, plane: pi, support: planeF, through: [b, d], apart: y }, [
    ...[a, b, d].map((p) => member(p, planeF)),
    { kind: 'noncollinear', triangle: [a, b, d] },
    { kind: 'not-in-plane', point: y, plane: planeF },
    ...[b, d, y].map((p) => member(p, pi)),
  ]);
  spine.add({ kind: 'section.noncollinear', cycle: face, triangle: [a, b, d] }, [{ kind: 'convex-polygon', cycle: face }]);
  // The centre is off the translated line: the line is parallel to the diagonal through the centre and distinct from it.
  const opposite = sectionNativeFaces(spine.base.figure!).find((cycle) => cycle.includes(x) && cycle.includes(y) && !cycle.includes(b));
  if (!opposite || !translated(spine, diagonal, other)) return false;
  const planeO = spine.carrier([opposite[0], opposite[1], opposite[2]]);
  spine.add({ kind: 'section.native-face', cycle: opposite, plane: planeO });
  if (!outside(spine, b, opposite, planeO) || !spine.contained(other, planeO) || !spine.membership(b, { kind: 'line', line: diagonal }))
    return false;
  spine.add({ kind: 'position.parallel-apart', first: diagonal, second: other, point: o, witness: b, plane: planeO }, [
    parallel(diagonal, other),
    on(b, diagonal),
    on(o, diagonal),
    { kind: 'line-in-plane', line: other, plane: planeO },
    { kind: 'not-in-plane', point: b, plane: planeO },
  ]);
  spine.add({ kind: 'position.skew', first: crossing, second: other, plane: pi, intersection: o, outside: a }, [
    { kind: 'line-in-plane', line: other, plane: pi },
    on(o, crossing),
    member(o, pi),
    on(a, crossing),
    { kind: 'not-in-plane', point: a, plane: pi },
    { kind: 'noncollinear', triangle: [o, ...other] },
  ]);
  return true;
}

export function planSkewDiagonals({ base, context, question, route }: PositionPlannerInput): readonly PositionRecipe[] {
  const figure = base.figure;
  if (
    context.method !== 'synthetic' ||
    route ||
    !base.admission ||
    (figure?.kind !== 'box' && figure?.kind !== 'regular-prism') ||
    (question.kind !== 'lines-position' && question.kind !== 'prove-lines-skew')
  )
    return [];
  const lines = [canonicalLine(question.first), canonicalLine(question.second)] as const;
  for (const [crossing, other] of [lines, [lines[1], lines[0]] as const])
    for (const face of sectionNativeFaces(figure).filter((cycle) => cycle.length === 4))
      for (let shift = 0; shift < 2; shift++) {
        const [p, q, r, s] = [0, 1, 2, 3].map((i) => face[(i + shift) % 4]);
        if (canonicalLine([p, r])[0] !== crossing[0] || canonicalLine([p, r])[1] !== crossing[1]) continue;
        for (const [x, y] of [other, [other[1], other[0]] as LineRef]) {
          if (face.includes(x) || face.includes(y)) continue;
          const spine = new MetricSpine(base);
          if (!build(spine, { face, crossing, b: q, d: s, x, y, other })) continue;
          const recipe = spine.finish('position.skew-diagonals');
          if (recipe) return [recipe];
        }
      }
  return [];
}
