/**
 * Two planes through triples of vertices are parallel when two sides of the first triangle are parallel to two sides of the
 * second (the textbook criterion), proved for faces and diagonal sections alike. A vertex of the first outside the second
 * excludes coincidence: the plane through two vertices of a face and a third vertex off that face is another plane.
 */
import { canonicalLine } from '../claim/identity';
import { planeTriple } from '../claim/planes';
import type { Cycle, LineRef, Triple } from '../claim/types';
import type { ClaimDemand } from '../planning/demandTypes';
import { MetricSpine } from '../planning/metricDemands';
import { sectionNativeFaces } from '../rules/sectionIncidence';
import { noncollinear } from './commonPoint';
import { proveParallel } from './goalGeneration';
import type { PositionPlannerInput, PositionRecipe } from './types';

const member = (point: string, plane: string): ClaimDemand => ({ kind: 'in-plane', point, plane });
const direction = (line: LineRef, plane: string): ClaimDemand => ({ kind: 'direction-in-plane', line, plane });
const parallel = (first: LineRef, second: LineRef): ClaimDemand => ({ kind: 'parallel-directions', first, second });
const sides = (t: Triple): LineRef[] => [canonicalLine([t[0], t[1]]), canonicalLine([t[0], t[2]]), canonicalLine([t[1], t[2]])];

function inDirection(spine: MetricSpine, line: LineRef, plane: string): boolean {
  if (!spine.contained(line, plane)) return false;
  spine.add({ kind: 'section.direction-contained', line, plane }, [{ kind: 'line-in-plane', line, plane }]);
  return true;
}
/** A vertex of the first triple lies off the second plane: two of its points on a face with the vertex, the third off the face. */
function witnessOutside(spine: MetricSpine, first: Triple, second: Triple, planeFirst: string, planeSecond: string): string | null {
  for (const face of sectionNativeFaces(spine.base.figure!))
    for (const apart of second) {
      const through = second.filter((p) => p !== apart);
      if (face.includes(apart) || !through.every((p) => face.includes(p))) continue;
      for (const point of first) {
        if (!face.includes(point) || through.includes(point)) continue;
        const trial = spine.fork();
        if (attemptOutside(trial, face, point, apart, through as [string, string], second, planeFirst, planeSecond)) {
          attemptOutside(spine, face, point, apart, through as [string, string], second, planeFirst, planeSecond);
          return point;
        }
      }
    }
  return null;
}
function attemptOutside(
  spine: MetricSpine,
  face: Cycle,
  point: string,
  apart: string,
  through: readonly [string, string],
  second: Triple,
  planeFirst: string,
  planeSecond: string,
): boolean {
  const support = spine.carrier(face.slice(0, 3) as unknown as Triple);
  const triangle: Triple = [point, through[0], through[1]];
  if (!noncollinear(spine, triangle) || !spine.membership(point, { kind: 'plane', plane: planeFirst })) return false;
  for (const p of second) if (!spine.membership(p, { kind: 'plane', plane: planeSecond })) return false;
  const triple = new Set<string>(face.slice(0, 3));
  if (triangle.some((p) => !triple.has(p))) spine.add({ kind: 'section.native-face', cycle: face, plane: support });
  spine.add({ kind: 'position.native-outside', point: apart, plane: support, face });
  spine.add({ kind: 'position.outside-spanned', point, plane: planeSecond, support, through, apart }, [
    ...triangle.map((p) => member(p, support)),
    { kind: 'noncollinear', triangle },
    { kind: 'not-in-plane', point: apart, plane: support },
    ...second.map((p) => member(p, planeSecond)),
  ]);
  return true;
}

export function planDiagonalPlanes({ base, context, question, route }: PositionPlannerInput): readonly PositionRecipe[] {
  if (question.kind !== 'prove-planes-parallel' || context.method !== 'synthetic' || route || !base.admission || !base.figure) return [];
  const first = planeTriple(base, question.first),
    second = planeTriple(base, question.second);
  if (!first || !second) return [];
  const faces = sectionNativeFaces(base.figure);
  const isFace = (t: Triple) => faces.some((face) => t.every((p) => face.includes(p)));
  if (isFace(first) && isFace(second)) return [];
  const own = sides(first),
    other = sides(second);
  // Every pairing of sides is tried; the proof with the fewest requested theorems is the shortest school argument.
  let best: PositionRecipe | null = null;
  for (let i = 0; i < 3; i++)
    for (let j = i + 1; j < 3; j++)
      for (let a = 0; a < 3; a++)
        for (let b = 0; b < 3; b++) {
          if (a === b) continue;
          const spine = new MetricSpine(base);
          const pairs: [LineRef, LineRef][] = [
            [own[i], other[a]],
            [own[j], other[b]],
          ];
          if (!build(spine, question.first, question.second, first, second, pairs)) continue;
          const recipe = spine.finish('position.diagonal-planes');
          if (recipe && (!best || recipe.demands.length < best.demands.length)) best = recipe;
        }
  return best ? [best] : [];
}
function build(
  spine: MetricSpine,
  planeFirst: string,
  planeSecond: string,
  first: Triple,
  second: Triple,
  pairs: readonly [LineRef, LineRef][],
): boolean {
  for (const [line, reference] of pairs) {
    if (!inDirection(spine, line, planeFirst) || !inDirection(spine, reference, planeSecond) || !proveParallel(spine, line, reference))
      return false;
    spine.add({ kind: 'section.direction-transfer', line, reference, plane: planeSecond }, [
      parallel(line, reference),
      direction(reference, planeSecond),
    ]);
  }
  const directions = pairs.map(([line]) => line).sort((x, y) => (JSON.stringify(x) < JSON.stringify(y) ? -1 : 1)) as unknown as readonly [
    LineRef,
    LineRef,
  ];
  if (!noncollinear(spine, first)) return false;
  spine.add({ kind: 'section.nonparallel', first: directions[0], second: directions[1], triangle: first }, [
    { kind: 'noncollinear', triangle: first },
  ]);
  spine.add({ kind: 'position.plane-directions', first: planeFirst, second: planeSecond, directions }, [
    ...directions.flatMap((line) => [direction(line, planeFirst), direction(line, planeSecond)]),
    { kind: 'not-parallel-directions', first: directions[0], second: directions[1] },
  ]);
  const witness = witnessOutside(spine, first, second, planeFirst, planeSecond);
  if (!witness) return false;
  spine.add({ kind: 'position.parallel-planes', first: planeFirst, second: planeSecond, witness }, [
    { kind: 'parallel-plane-directions', first: planeFirst, second: planeSecond },
    member(witness, planeFirst),
    { kind: 'not-in-plane', point: witness, plane: planeSecond },
  ]);
  return true;
}
