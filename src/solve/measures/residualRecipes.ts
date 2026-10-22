import { figureCapabilities } from '../rules/figureCapabilities';
/** Bounded native centroid and triangle arguments; every derived division has a demanded producer. */
import { RAD_ONE, radDiv, radEq, radFromInt } from '../../math/rad';
import { canonicalLine, stableKey } from '../claim/identity';
import { planeTriple } from '../claim/planes';
import type { LineRef, ProofContext, ProofSnapshot, Triple } from '../claim/types';
import type { ClaimDemand } from '../planning/demandTypes';
import { MetricSpine, lengthDemand as length, metricLine as line, orthogonalDemand as orthogonal } from '../planning/metricDemands';
import { sectionNativeFaces } from '../rules/sectionIncidence';
import { finishMeasure } from './divisionRecipes';
import { appendHexagonShortChord, appendNativeTriangleArea } from './recipes';
import type { MeasureRecipe } from './types';

const HALF = radDiv(RAD_ONE, radFromInt(2))!,
  TWO_THIRDS = radDiv(radFromInt(2), radFromInt(3))!;
const same = (a: LineRef, b: LineRef) => stableKey(canonicalLine(a)) === stableKey(canonicalLine(b));
const member = (point: string, plane: string): ClaimDemand => ({ kind: 'in-plane', point, plane });
const on = (point: string, carrier: LineRef): ClaimDemand => ({ kind: 'on-line', point, line: carrier });

export function centroidRatioRecipes(
  base: ProofSnapshot,
  numerator: LineRef,
  denominator: LineRef,
  _context: ProofContext,
): readonly MeasureRecipe[] {
  const f = figureCapabilities(base.figure);
  if (!base.admission || f?.kind !== 'regular-tetrahedron') return [];
  for (const [inner, outer] of [
    [numerator, denominator],
    [denominator, numerator],
  ] as const) {
    const centres = inner.map((point) =>
      Object.entries(base.sources).find(
        ([, source]) =>
          source.origin.kind === 'point-definition' &&
          source.origin.point === point &&
          source.claim.kind === 'triangle-centroid' &&
          source.claim.point === point,
      ),
    );
    const p = centres[0]?.[1].claim,
      q = centres[1]?.[1].claim;
    if (p?.kind !== 'triangle-centroid' || q?.kind !== 'triangle-centroid' || inner[0] === inner[1]) continue;
    const common = p.triangle.filter((point) => q.triangle.includes(point));
    const a = p.triangle.find((point) => !common.includes(point)),
      b = q.triangle.find((point) => !common.includes(point));
    if (common.length !== 2 || !a || !b || !same([a, b], outer) || ![...common, a, b].every((point) => f.vertices.includes(point)))
      continue;
    const plan = new MetricSpine(base),
      midpoint = plan.addAux({ kind: 'midpoint', a: common[0], b: common[1] }, 'U');
    if (!plan.construct(midpoint)) return [];
    for (const [point, vertex, source] of [
      [inner[0], a, centres[0]!],
      [inner[1], b, centres[1]!],
    ] as const) {
      plan.add({ kind: 'source.admit', source: source[0] });
      plan.add({ kind: 'centre.triangle-median', centre: point, triangle: [vertex, common[0], common[1]], midpoint }, [
        source[1].claim,
        plan.division(midpoint)!,
      ]);
      plan.registerDivision(point, vertex, midpoint, TWO_THIRDS);
    }
    const face = sectionNativeFaces(f).find((cycle) => [a, ...common].every((point) => cycle.includes(point)))!;
    const plane = plan.carrier([face[0], face[1], face[2]]);
    if (!plan.membership(a, { kind: 'plane', plane }) || !plan.membership(midpoint, { kind: 'plane', plane })) return [];
    plan.add({ kind: 'position.native-outside', point: b, plane, face });
    plan.add({ kind: 'incidence.noncollinear-plane', triangle: [a, midpoint, b], plane }, [
      member(a, plane),
      member(midpoint, plane),
      { kind: 'not-in-plane', point: b, plane },
    ]);
    plan.add({ kind: 'section.thales-converse', apex: midpoint, first: [a, b], second: inner }, [
      { kind: 'noncollinear', triangle: [midpoint, a, b] },
      plan.division(inner[0])!,
      plan.division(inner[1])!,
    ]);
    plan.add({ kind: 'measure.ratio-scale', numerator, denominator }, [
      { kind: 'directed-scale', first: inner, second: [a, b], scale: radDiv(RAD_ONE, radFromInt(3))! },
    ]);
    const recipe = finishMeasure(plan, 'measure.ratio.native-centroids', 'directed-scale-ratio');
    return recipe ? [recipe] : [];
  }
  return [];
}

function pythagoras(plan: MetricSpine, at: string, a: string, b: string): void {
  for (const [first, second] of [
    [a, b],
    [b, a],
  ])
    plan.add({ kind: 'metric.pythagoras', at, a: first, b: second }, [orthogonal([at, a], [at, b]), length(at, a), length(at, b)]);
}
function areaSides(plan: MetricSpine, triangle: Triple): void {
  plan.add({ kind: 'area.heron', triangle }, [
    length(triangle[0], triangle[1]),
    length(triangle[1], triangle[2]),
    length(triangle[2], triangle[0]),
  ]);
}
function isosceles(plan: MetricSpine, vertex: string, a: string, b: string, midpoint: string): void {
  plan.add({ kind: 'metric.isosceles-altitude', vertex, a, b, midpoint }, [
    plan.division(midpoint)!,
    length(vertex, a),
    length(vertex, b),
    length(a, b),
  ]);
}

export function residualTriangleRecipes(base: ProofSnapshot, requested: Triple, _context: ProofContext): readonly MeasureRecipe[] {
  const f = figureCapabilities(base.figure);
  if (!base.admission || !f) return [];
  const probe = new MetricSpine(base);
  const triangle =
    Object.keys(base.planes)
      .map((id) => planeTriple(base, id))
      .find((t) => t && requested.every((point) => t.includes(point))) ?? requested;
  const finish = (plan: MetricSpine, id: string, argument: MeasureRecipe['argument']) => finishMeasure(plan, id, argument);
  if (f.kind === 'regular-prism' && f.bottom.length === 6) {
    for (const [cycle, other] of [
      [f.bottom, f.top],
      [f.top, f.bottom],
    ]) {
      const pair = triangle.filter((point) => cycle.includes(point)),
        top = triangle.find((point) => other.includes(point));
      if (pair.length !== 2 || !top) continue;
      const foot = cycle[other.indexOf(top)],
        positions = [...pair, foot].map((point) => cycle.indexOf(point)).sort((a, b) => a - b);
      if (positions.length !== new Set(positions).size || positions.some((at, i) => (positions[(i + 1) % 3] - at + 6) % 6 !== 2)) continue;
      const plan = new MetricSpine(base);
      plan.carrier(triangle);
      if (
        ![
          [pair[0], pair[1]],
          [pair[0], foot],
          [pair[1], foot],
        ].every(([a, b]) => appendHexagonShortChord(plan, cycle, a, b)) ||
        !plan.ensureLength(foot, top)
      )
        return [];
      for (const vertex of pair) {
        if (!plan.orthogonal(line(foot, vertex), line(foot, top))) return [];
        pythagoras(plan, foot, vertex, top);
      }
      areaSides(plan, triangle);
      const primary = finish(plan, 'measure.triangle.hexagon-short-chords', 'side-area');
      const alternative = new MetricSpine(base);
      const secondary = appendNativeTriangleArea(alternative, triangle, 'sides')
        ? finish(alternative, 'measure.triangle.hexagon-central-chords', 'side-area')
        : null;
      return [primary, secondary].filter((r): r is MeasureRecipe => !!r);
    }
  }
  if (f.kind === 'regular-pyramid' && f.base.length === 6 && triangle.includes(f.apex)) {
    const [a, b] = triangle.filter((point) => point !== f.apex);
    if (!f.base.includes(a) || !f.base.includes(b) || Math.abs(f.base.indexOf(a) - f.base.indexOf(b)) !== 3) return [];
    const plan = new MetricSpine(base),
      corner = f.base[(f.base.indexOf(a) + 1) % 6];
    plan.carrier(triangle);
    if (!appendHexagonShortChord(plan, f.base, corner, b) || !plan.ensureLength(a, corner)) return [];
    pythagoras(plan, corner, a, b);
    plan.addAux({ kind: 'midpoint', a, b }, 'O');
    const foot = plan.centre(f.base),
      height = line(f.apex, foot),
      carrier = line(a, b);
    if (!plan.membership(foot, { kind: 'line', line: carrier }) || !plan.contained(carrier, f.basePlane)) return [];
    const centre: ClaimDemand = { kind: 'polygon-centre', point: foot, cycle: f.base };
    plan.add({ kind: 'pyramid.stated-height', apex: f.apex, centre: foot, base: f.basePlane }, [centre]);
    plan.add({ kind: 'pyramid.height-direction', apex: f.apex, centre: foot, base: f.basePlane }, [centre]);
    plan.add({ kind: 'perpendicular.plane-direction', normal: height, line: carrier, plane: f.basePlane }, [
      { kind: 'line-perp-plane', line: height, plane: f.basePlane },
      { kind: 'line-in-plane', line: carrier, plane: f.basePlane },
    ]);
    plan.add({ kind: 'area.base-altitude', triangle, vertex: f.apex, foot }, [
      on(foot, carrier),
      orthogonal(height, carrier),
      length(a, b),
      length(f.apex, foot),
    ]);
    const primary = finish(plan, 'measure.triangle.hexagon-axis', 'base-altitude'),
      alternative = new MetricSpine(base);
    const secondary = appendNativeTriangleArea(alternative, triangle, 'sides')
      ? finish(alternative, 'measure.triangle.hexagon-axis-sides', 'side-area')
      : null;
    return [primary, secondary].filter((r): r is MeasureRecipe => !!r);
  }
  if (f.kind !== 'regular-tetrahedron') return [];
  const midpoint = triangle.find((point) => !f.vertices.includes(point));
  if (!midpoint) return [];
  const d = probe.division(midpoint),
    pair = triangle.filter((point) => point !== midpoint);
  if (
    !d ||
    !radEq(d.t, HALF) ||
    new Set([...pair, d.a, d.b]).size !== 4 ||
    ![...pair, d.a, d.b].every((point) => f.vertices.includes(point))
  )
    return [];
  const recipes: MeasureRecipe[] = [];
  for (const altitude of [false, true]) {
    const plan = new MetricSpine(base);
    plan.carrier(triangle);
    if (
      !plan.construct(midpoint) ||
      ![
        [pair[0], pair[1]],
        [d.a, d.b],
        ...pair.flatMap((vertex) => [
          [vertex, d.a],
          [vertex, d.b],
        ]),
      ].every(([a, b]) => plan.ensureLength(a, b))
    )
      continue;
    pair.forEach((vertex) => isosceles(plan, vertex, d.a, d.b, midpoint));
    if (altitude) {
      const foot = plan.addAux({ kind: 'midpoint', a: pair[0], b: pair[1] }, 'H');
      if (!plan.construct(foot) || !plan.membership(foot, { kind: 'line', line: line(pair[0], pair[1]) })) continue;
      isosceles(plan, midpoint, pair[0], pair[1], foot);
      plan.add({ kind: 'area.base-altitude', triangle, vertex: midpoint, foot }, [
        on(foot, line(pair[0], pair[1])),
        orthogonal([midpoint, foot], [pair[0], pair[1]]),
        length(pair[0], pair[1]),
        length(midpoint, foot),
      ]);
    } else areaSides(plan, triangle);
    const recipe = finish(
      plan,
      altitude ? 'measure.triangle.tetra-median-altitude' : 'measure.triangle.tetra-medians',
      altitude ? 'base-altitude' : 'side-area',
    );
    if (recipe) recipes.push(recipe);
  }
  return recipes;
}
