/** Opposite edges of a regular tetrahedron: two isosceles medians span a plane perpendicular to the common base. */
import { canonicalLine } from '../claim/identity';
import { figureCapabilities } from '../rules/figureCapabilities';
import { MetricSpine, lengthDemand, metricLine, orthogonalDemand } from '../planning/metricDemands';
import type { PerpendicularPlannerInput, PerpendicularRecipe } from './types';

export function planTetrahedronPerpendicular({ base, context, question }: PerpendicularPlannerInput): readonly PerpendicularRecipe[] {
  const f = figureCapabilities(base.figure);
  if (f?.kind !== 'regular-tetrahedron' || context.method !== 'synthetic' || question.kind !== 'prove-lines-perpendicular') return [];
  const { first, second } = question;
  if (new Set([...first, ...second]).size !== 4 || ![...first, ...second].every((point) => f.vertices.includes(point))) return [];
  const recipes: PerpendicularRecipe[] = [];
  // Either requested edge can carry the common median; the first order is the teacher's.
  for (const [diagonal, space] of [
    [first, second],
    [second, first],
  ] as const) {
    const spine = new MetricSpine(base);
    const [b, d] = diagonal,
      [a, far] = space;
    const midpoint = spine.addAux({ kind: 'midpoint', a: b, b: d }, 'H');
    if (!spine.construct(midpoint) || ![b, d].every((end) => [a, far].every((vertex) => spine.ensureLength(vertex, end)))) continue;
    if (!spine.ensureLength(b, d) || !spine.noncollinear(a, midpoint, far)) continue;
    const division = spine.division(midpoint)!;
    for (const vertex of [a, far])
      spine.add({ kind: 'metric.isosceles-altitude', vertex, a: division.a, b: division.b, midpoint }, [
        division,
        lengthDemand(vertex, b),
        lengthDemand(vertex, d),
        lengthDemand(b, d),
      ]);
    const plane = spine.carrier([a, midpoint, far]),
      one = metricLine(a, midpoint),
      two = metricLine(midpoint, far);
    if (
      ![one, two, space].every((line) => spine.contained(line, plane)) ||
      ![one, two].every((line) => spine.membership(midpoint, { kind: 'line', line }))
    )
      continue;
    const normal = canonicalLine(diagonal);
    spine.add({ kind: 'perpendicular.two-directions', line: normal, first: one, second: two, plane, intersection: midpoint }, [
      orthogonalDemand(normal, one),
      orthogonalDemand(normal, two),
      { kind: 'line-in-plane', line: one, plane },
      { kind: 'line-in-plane', line: two, plane },
      { kind: 'on-line', point: midpoint, line: one },
      { kind: 'on-line', point: midpoint, line: two },
    ]);
    spine.add({ kind: 'perpendicular.plane-direction', normal, line: canonicalLine(space), plane }, [
      { kind: 'line-perp-plane', line: normal, plane },
      { kind: 'line-in-plane', line: canonicalLine(space), plane },
    ]);
    const recipe = spine.finish(`perpendicular.tetrahedron-medians.${recipes.length}`);
    if (recipe) recipes.push(recipe);
  }
  return recipes;
}
