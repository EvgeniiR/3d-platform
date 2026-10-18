import { recipeAlternatives } from '../planning/recipeAlternatives';
/** Bounded triangle-to-native-base projections; metric proofs never consume the requested angle. */
import { radEq, RAD_ONE, RAD_ZERO, radIsZero, radSub } from '../../math/rad';
import { planeTriple } from '../claim/planes';
import type { ClaimPattern, Triple } from '../claim/types';
import { MetricSpine, lengthDemand, metricLine } from '../planning/metricDemands';
import type { AnglePlanRecipe, AngleStrategyInput } from './types';

function projectedTriangle(input: AngleStrategyInput, first: string, second: string): AnglePlanRecipe | null {
  const { base } = input,
    figure = base.figure,
    triangle = planeTriple(base, first),
    target = planeTriple(base, second);
  if (!triangle || !target || (figure?.kind !== 'box' && figure?.kind !== 'regular-prism')) return null;
  const bottom = figure.bottom,
    top = figure.top;
  const frames =
    figure.kind === 'box'
      ? [
          { cycle: bottom, across: top },
          { cycle: top, across: bottom },
          { cycle: [bottom[0], bottom[1], top[1], top[0]], across: [bottom[3], bottom[2], top[2], top[3]] },
          { cycle: [bottom[1], bottom[2], top[2], top[1]], across: [bottom[0], bottom[3], top[3], top[0]] },
          { cycle: [bottom[2], bottom[3], top[3], top[2]], across: [bottom[1], bottom[0], top[0], top[1]] },
          { cycle: [bottom[3], bottom[0], top[0], top[3]], across: [bottom[2], bottom[1], top[1], top[2]] },
        ]
      : [
          { cycle: bottom, across: top },
          { cycle: top, across: bottom },
        ];
  const frame = frames.find(({ cycle }) => target.every((point) => cycle.includes(point)));
  if (!frame) return null;
  const { cycle, across } = frame;
  const spine = new MetricSpine(base),
    projected: string[] = [],
    indices: number[] = [];
  for (const point of triangle) {
    let index = cycle.indexOf(point);
    if (index < 0) index = across.indexOf(point);
    if (index < 0) {
      const d = spine.division(point);
      if (!d || radIsZero(d.t) || radEq(d.t, RAD_ONE)) return null;
      index = cycle.findIndex((bottom, at) => [d.a, d.b].includes(bottom) && [d.a, d.b].includes(across[at]));
      if (index < 0 || !spine.construct(point)) return null;
    }
    const foot = cycle[index];
    indices.push(index);
    projected.push(foot);
    if (!spine.membership(point, { kind: 'plane', plane: first }) || !spine.membership(foot, { kind: 'plane', plane: second })) return null;
  }
  if (new Set(projected).size !== 3) return null;
  const feet = projected as unknown as Triple;
  // Retain the actual projected triangle so the finite area requester sees it.
  spine.carrier(feet);
  for (let at = 0; at < 3; at++) {
    const next = (at + 1) % 3,
      first = triangle[at],
      secondPoint = triangle[next],
      firstFoot = feet[at],
      secondFoot = feet[next],
      firstTop = across[indices[at]],
      secondTop = across[indices[next]];
    if (!spine.ensureLength(firstFoot, secondFoot) || !spine.ensureLength(firstFoot, firstTop)) return null;
    const positionShare = (point: string, foot: string, top: string) => {
      if (point === foot) return RAD_ZERO;
      if (point === top) return RAD_ONE;
      const d = spine.division(point)!;
      return d.a === foot ? d.t : radSub(RAD_ONE, d.t);
    };
    const firstShare = positionShare(first, firstFoot, firstTop),
      secondShare = positionShare(secondPoint, secondFoot, secondTop);
    const helper = radIsZero(firstShare)
      ? secondFoot
      : radEq(firstShare, RAD_ONE)
        ? secondTop
        : radEq(firstShare, secondShare)
          ? secondPoint
          : spine.addAux({ kind: 'division', a: secondFoot, b: secondTop, t: firstShare }, 'H');
    if (!spine.construct(helper)) return null;
    const divisions = [first, secondPoint, helper].flatMap((point) => {
      const division = spine.division(point);
      return division ? [division] : [];
    });
    spine.add(
      { kind: 'metric.parallel-heights', first, second: secondPoint, firstFoot, secondFoot, firstTop, secondTop, helper, plane: second },
      [
        ...divisions,
        { kind: 'equal-directed-segments', first: [firstFoot, firstTop], second: [secondFoot, secondTop] },
        { kind: 'line-perp-plane', line: metricLine(firstFoot, firstTop), plane: second },
        { kind: 'line-perp-plane', line: metricLine(secondFoot, secondTop), plane: second },
        { kind: 'in-plane', point: firstFoot, plane: second },
        { kind: 'in-plane', point: secondFoot, plane: second },
        lengthDemand(firstFoot, secondFoot),
        lengthDemand(firstFoot, firstTop),
      ],
    );
  }
  for (const cycle of [triangle, feet]) {
    spine.add(
      { kind: 'area.heron', triangle: cycle },
      cycle.map((point, at) => lengthDemand(point, cycle[(at + 1) % 3])),
    );
    for (const at of cycle) {
      const [a, b] = cycle.filter((point) => point !== at);
      if (spine.orthogonal([at, a], [at, b]))
        spine.add({ kind: 'area.right-triangle', triangle: cycle, rightVertex: at }, [
          { kind: 'orthogonal-directions', first: [at, a], second: [at, b] },
          lengthDemand(at, a),
          lengthDemand(at, b),
        ]);
    }
  }
  const facts: ClaimPattern[] = [
    { kind: 'triangle-area-sq', triangle },
    { kind: 'triangle-area-sq', triangle: feet },
    ...triangle.map((point): ClaimPattern => ({ kind: 'in-plane', point, plane: first })),
    ...feet.map((point): ClaimPattern => ({ kind: 'in-plane', point, plane: second })),
    ...triangle.map((point, at): ClaimPattern =>
      point === feet[at] ? { kind: 'in-plane', point, plane: second } : { kind: 'foot-plane', point, foot: feet[at], plane: second },
    ),
  ];
  spine.add({ kind: 'angle.area-projection', first, second, triangle, projected: feet }, facts);
  return spine.finish('planes.triangle-area-projection');
}
export function planAreaProjection(input: AngleStrategyInput): readonly AnglePlanRecipe[] {
  if (input.question.kind !== 'angle-planes' || input.route) return [];
  const { first, second } = input.question.target;
  return recipeAlternatives([projectedTriangle(input, first, second), projectedTriangle(input, second, first)]);
}
