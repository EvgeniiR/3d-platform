/** Two lines through one point: a common point and a noncollinear triangle prove "intersecting" without a coordinate witness. */
import { canonicalLine } from '../claim/identity';
import type { Cycle, LineRef, Triple } from '../claim/types';
import type { ClaimDemand } from '../planning/demandTypes';
import { MetricSpine } from '../planning/metricDemands';
import { sectionNativeFaces } from '../rules/sectionIncidence';
import { nativeTriangle } from './closureStrategies';
import { outside } from './goalGeneration';
import type { PositionPlannerInput, PositionRecipe } from './types';

const member = (point: string, plane: string): ClaimDemand => ({ kind: 'in-plane', point, plane });
const on = (point: string, line: LineRef): ClaimDemand => ({ kind: 'on-line', point, line });

/** The point and its division parents: the points whose face membership a division reading may consult. */
function ancestry(spine: MetricSpine, point: string, seen = new Set<string>()): string[] {
  if (seen.has(point)) return [];
  seen.add(point);
  const d = spine.division(point);
  return d ? [point, ...ancestry(spine, d.a, seen), ...ancestry(spine, d.b, seen)] : [point];
}
/**
 * Noncollinearity of the triangle from the figure: all three vertices of one native face, otherwise two points of a native face
 * and a point outside its plane.
 */
export function noncollinear(spine: MetricSpine, triangle: Triple): boolean {
  const figure = spine.base.figure!;
  const faces = sectionNativeFaces(figure);
  if (triangle.every((p) => faces.some((face) => face.includes(p)))) {
    const probe = spine.fork();
    if (nativeTriangle(probe, triangle)) {
      nativeTriangle(spine, triangle);
      return true;
    }
  }
  for (const face of faces)
    for (const apart of triangle) {
      const rest = triangle.filter((p) => p !== apart);
      const probe = spine.fork(),
        plane = probe.carrier(face.slice(0, 3) as unknown as Triple);
      if (!rest.every((p) => probe.membership(p, { kind: 'plane', plane })) || !outside(probe, apart, face, plane)) continue;
      const planeId = spine.carrier(face.slice(0, 3) as unknown as Triple);
      return separate(spine, face, planeId, rest as [string, string], apart);
    }
  return false;
}
function separate(spine: MetricSpine, face: Cycle, plane: string, rest: readonly [string, string], apart: string): boolean {
  const triple = new Set<string>(face.slice(0, 3));
  if (rest.flatMap((p) => ancestry(spine, p)).some((p) => face.includes(p) && !triple.has(p)))
    spine.add({ kind: 'section.native-face', cycle: face, plane });
  if (!rest.every((p) => spine.membership(p, { kind: 'plane', plane })) || !outside(spine, apart, face, plane)) return false;
  spine.add({ kind: 'incidence.noncollinear-plane', triangle: [rest[0], rest[1], apart], plane }, [
    member(rest[0], plane),
    member(rest[1], plane),
    { kind: 'not-in-plane', point: apart, plane },
  ]);
  return true;
}

export function planCommonPoint({ base, question }: PositionPlannerInput): readonly PositionRecipe[] {
  if (question.kind !== 'lines-position' || !base.figure) return [];
  const first = canonicalLine(question.first),
    second = canonicalLine(question.second),
    shared = first.filter((p) => second.includes(p));
  if (shared.length !== 1) return [];
  const [point] = shared,
    q = first.find((p) => p !== point)!,
    r = second.find((p) => p !== point)!;
  const spine = new MetricSpine(base);
  if (!spine.noncollinear(point, q, r) || !noncollinear(spine, [point, q, r])) return [];
  const triangle: Triple = [point, q, r];
  const pair = [
    [point, q],
    [point, r],
  ] as LineRef[];
  spine.add({ kind: 'section.nonparallel', first: pair[0], second: pair[1], triangle }, [{ kind: 'noncollinear', triangle }]);
  if (!spine.membership(point, { kind: 'line', line: first }) || !spine.membership(point, { kind: 'line', line: second })) return [];
  spine.add({ kind: 'position.intersection', first, second, point }, [
    on(point, first),
    on(point, second),
    { kind: 'not-parallel-directions', first, second },
  ]);
  const recipe = spine.finish('position.common-point');
  return recipe ? [recipe] : [];
}
