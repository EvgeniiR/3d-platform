/** Native square diagonals supply a bounded perpendicular section; coordinates only certify its result. */
import { radEq, radFromRat } from '../../math/rad';
import { rat } from '../../math/rational';
import { readsByTangent } from '../rules/angleMetric';
import { resolvePlane, resolvePoint } from '../claim/truth';
import { vDot, vSub } from '../../math/vec3';
import { radIsZero } from '../../math/rad';
import { appendNativePlaneMembership } from '../planning/schoolConstructions';
import { planeTriple } from '../claim/planes';
import type { LineRef, Square } from '../claim/types';
import { MetricSpine, metricLine as line, lengthDemand as length, orthogonalDemand as orthogonal } from '../planning/metricDemands';
import { BOX_VERTEX_BITS } from '../planning/pointPlaneRecipes';
import type { AnglePlanRecipe, AngleStrategyInput, ClaimDemand } from './types';

const contained = (carrier: LineRef, plane: string): ClaimDemand => ({ kind: 'line-in-plane', line: carrier, plane });
const member = (point: string, plane: string): ClaimDemand => ({ kind: 'in-plane', point, plane });
const on = (point: string, carrier: LineRef): ClaimDemand => ({ kind: 'on-line', point, line: carrier });

export function planPerpendicularSections(input: AngleStrategyInput): readonly AnglePlanRecipe[] {
  const figure = input.base.figure;
  if (
    input.context.method !== 'synthetic' ||
    input.route ||
    figure?.kind !== 'box' ||
    figure.mode !== 'edges' ||
    input.question.kind !== 'angle-line-plane'
  )
    return [];
  const { plane, line: requested } = input.question.target;
  const triple = planeTriple(input.base, plane);
  const vertices = [...figure.bottom, ...figure.top];
  if (![...requested, ...(triple ?? [])].every((point) => vertices.includes(point))) return [];
  const targetPlane = resolvePlane(input.base, plane);
  if (!targetPlane) return [];
  const bits = (point: string) => BOX_VERTEX_BITS[vertices.indexOf(point)];
  const faces: { square: Square; axis: number }[] = [
    { square: figure.bottom, axis: 2 },
    { square: figure.top, axis: 2 },
    ...figure.bottom.map((p, i) => ({
      square: [p, figure.bottom[(i + 1) % 4], figure.top[(i + 1) % 4], figure.top[i]] as Square,
      axis: i % 2 === 0 ? 1 : 0,
    })),
  ];
  const plans: AnglePlanRecipe[] = [];
  for (const { square, axis } of faces) {
    const axes = [0, 1, 2].filter((i) => i !== axis);
    if (!radEq(figure.edges[axes[0]], figure.edges[axes[1]])) continue;
    if (bits(requested[0]).some((value, i) => i !== axis && value !== bits(requested[1])[i])) continue;
    for (let shift = 0; shift < 4; shift++) {
      const [a, b, c, d] = [0, 1, 2, 3].map((i) => square[(i + shift) % 4]);
      const high = vertices.find((point) => bits(point).every((value, i) => value === (i === axis ? 1 - bits(c)[i] : bits(c)[i])))!;
      if (
        ![b, d, high].every((point) =>
          triple ? triple.includes(point) : radIsZero(vDot(vSub(resolvePoint(input.base, point)!, targetPlane.point), targetPlane.normal)),
        )
      )
        continue;
      const plan = new MetricSpine(input.base),
        o = plan.addAux({ kind: 'midpoint', a, b: c }, 'O'),
        section = plan.carrier([a, c, high]),
        diagonal = line(b, d),
        baseDiagonal = line(a, c),
        vertical = line(c, high),
        edge = line(o, high);
      if (![b, d, high].every((point) => appendNativePlaneMembership(plan, point, plane)) || !plan.construct(o)) continue;
      const division = plan.division(o)!;
      plan.add({ kind: 'section.diagonal-midpoints', cycle: square, point: o }, [{ kind: 'square', cycle: square }, division]);
      plan.add({ kind: 'square.diagonal-directions', square }, [{ kind: 'square', cycle: square }]);
      if (!plan.orthogonal(diagonal, vertical) || !plan.contained(baseDiagonal, section) || !plan.contained(vertical, section)) continue;
      for (const witness of [baseDiagonal, vertical]) plan.membership(c, { kind: 'line', line: witness });
      plan.add(
        { kind: 'perpendicular.two-directions', line: diagonal, first: baseDiagonal, second: vertical, plane: section, intersection: c },
        [
          orthogonal(diagonal, baseDiagonal),
          orthogonal(diagonal, vertical),
          contained(baseDiagonal, section),
          contained(vertical, section),
          on(c, baseDiagonal),
          on(c, vertical),
        ],
      );
      if (!plan.contained(diagonal, plane)) continue;
      plan.add({ kind: 'perpendicular.planes', first: plane, second: section, line: diagonal }, [
        contained(diagonal, plane),
        { kind: 'line-perp-plane', line: diagonal, plane: section },
      ]);
      // O belongs to the target plane because it bisects the other diagonal as well.
      for (const point of [b, d, high]) plan.membership(point, { kind: 'plane', plane });
      plan.add({ kind: 'incidence.affine', point: o, carrier: { kind: 'plane', plane } }, [
        { kind: 'division', point: o, a: b, b: d, t: radFromRat(rat(1, 2)) },
        member(b, plane),
        member(d, plane),
      ]);
      plan.add({ kind: 'incidence.line-in-plane', line: edge, plane }, [member(o, plane), member(high, plane), division]);
      if (
        !plan.contained(edge, section) ||
        !plan.orthogonal(vertical, line(c, o)) ||
        !plan.ensureLength(c, high) ||
        !plan.ensureLength(c, o)
      )
        continue;
      const realized: ClaimDemand[] = [];
      if (requested.every((point) => vertical.includes(point))) {
        for (const point of [high, c]) plan.membership(point, { kind: 'line', line: requested });
        realized.push(on(high, requested), on(c, requested));
      } else realized.push({ kind: 'parallel-directions', first: requested, second: vertical });
      const [first, second] = line(c, o);
      plan.add(
        {
          kind: readsByTangent(plan.snapshot, high, first, second, c) ? 'angle.right-tangent' : 'angle.right-ratio',
          at: high,
          a: first,
          b: second,
          right: c,
        },
        [orthogonal(vertical, line(c, o)), length(c, high), length(c, o)],
      );
      plan.add({ kind: 'angle.line-plane-section', line: requested, plane, section, at: high, far: c, along: o }, [
        { kind: 'planes-perpendicular', first: section, second: plane },
        contained(vertical, section),
        contained(edge, section),
        contained(edge, plane),
        ...realized,
        { kind: 'angle', target: { kind: 'rays', at: high, first: c, second: o } },
      ]);
      const recipe = plan.finish(`line-plane.perpendicular-section.${plans.length}`);
      if (recipe) plans.push(recipe);
    }
  }
  return plans;
}
