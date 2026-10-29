import { figureCapabilities } from '../rules/figureCapabilities';
/** Finite authored-division measure declarations over the original admitted source closure. */
import { RAD_ONE, radDiv, radEq, radFromInt, radIsZero, radSub } from '../../math/rad';
import type { LineRef, ProofContext, ProofSnapshot, Tetra, Triple } from '../claim/types';
import { definitionParents } from '../claim/truth';
import { MetricSpine, lengthDemand as length, metricLine as line, orthogonalDemand as orthogonal } from '../planning/metricDemands';
import type { ClaimDemand } from '../planning/demandTypes';
import { snapshotCrossing } from '../rules/authoredCrossings';
import { sectionNativeFaces } from '../rules/sectionIncidence';
import { appendNativeTriangleArea, nativeMeasurePoints, nativeTetrahedronRecipes } from './recipes';
import type { MeasureRecipe } from './types';

export function admittedMeasurePoints(base: ProofSnapshot, selected: readonly string[], allowFaceCentres = false): boolean {
  const figure = figureCapabilities(base.figure);
  if (!figure || !base.admission) return false;
  const native = new Set(nativeMeasurePoints(figure));
  const inspect = (point: string, active: Set<string>): boolean => {
    if (native.has(point)) return true;
    if (active.has(point)) return false;
    const d = base.points[point]?.definition;
    if (d?.kind === 'face-center') {
      if (!allowFaceCentres || !d.refs.every((id) => native.has(id))) return false;
      return Object.values(base.sources).some(
        (source) =>
          source.origin.kind === 'point-definition' &&
          source.origin.point === point &&
          (d.definition === 'triangle-medians'
            ? source.claim.kind === 'triangle-centroid' &&
              source.claim.point === point &&
              source.claim.triangle.length === d.refs.length &&
              source.claim.triangle.every((id) => d.refs.includes(id))
            : source.claim.kind === 'parallelogram-centre' &&
              source.claim.point === point &&
              source.claim.cycle.length === d.refs.length &&
              source.claim.cycle.every((id, at) => d.refs[at] === id)),
      );
    }
    if (d?.kind === 'authored-intersection') {
      const next = new Set(active);
      next.add(point);
      return (
        allowFaceCentres &&
        (figure.kind === 'regular-tetrahedron' || !!snapshotCrossing(base, point)) &&
        definitionParents(d).every((id) => visit(id, next)) &&
        Object.values(base.sources).some((source) => source.origin.kind === 'point-definition' && source.origin.point === point)
      );
    }
    if (!d || !['midpoint', 'division'].includes(d.kind)) return false;
    if (d.kind !== 'midpoint' && d.kind !== 'division') return false;
    const next = new Set(active);
    next.add(point);
    return (
      visit(d.a, next) &&
      visit(d.b, next) &&
      Object.values(base.sources).some((source) => source.origin.kind === 'point-definition' && source.origin.point === point)
    );
  };
  // Shared ancestors authorize the same source definition once, rather than expanding every dependency path.
  const admitted = new Map<string, boolean>();
  const visit = (point: string, active: Set<string>): boolean => {
    if (admitted.has(point)) return admitted.get(point)!;
    const result = inspect(point, active);
    admitted.set(point, result);
    return result;
  };
  return selected.every((point) => visit(point, new Set()));
}
export function finishMeasure(plan: MetricSpine, id: string, argument: MeasureRecipe['argument']): MeasureRecipe | null {
  const recipe = plan.finish(id);
  return recipe ? { ...recipe, argument } : null;
}
function mergeRecipe(base: ProofSnapshot, recipe: MeasureRecipe): MetricSpine {
  const plan = new MetricSpine(base);
  Object.assign(plan.auxiliaries, recipe.auxiliaries);
  Object.assign(plan.planes, recipe.planes);
  for (const demand of recipe.demands) plan.add(demand.binding, demand.facts);
  return plan;
}
export function nativeNoncollinear(plan: MetricSpine, triangle: Triple): boolean {
  const face = sectionNativeFaces(figureCapabilities(plan.base.figure)!).find((cycle) => triangle.every((point) => cycle.includes(point)));
  if (!face) return false;
  const plane = plan.carrier(face.slice(0, 3) as unknown as Triple);
  plan.add({ kind: 'section.native-face', cycle: face, plane });
  const ordered = face.filter((point) => triangle.includes(point)) as unknown as Triple;
  plan.add({ kind: 'section.noncollinear', cycle: face, triangle: ordered }, [{ kind: 'convex-polygon', cycle: face }]);
  return true;
}
/** Same directed share, not coincident positions, supplies the midline theorem's two premises. */
export function appendDivisionScale(
  plan: MetricSpine,
  first: string,
  second: string,
): Extract<ClaimDemand, { kind: 'directed-scale' }> | null {
  const p = plan.division(first),
    q = plan.division(second);
  if (!p || !q) return null;
  const apex = [p.a, p.b].find((point) => [q.a, q.b].includes(point));
  if (!apex) return null;
  const a = p.a === apex ? p.b : p.a,
    b = q.a === apex ? q.b : q.a,
    t = p.a === apex ? p.t : radSub(RAD_ONE, p.t),
    u = q.a === apex ? q.t : radSub(RAD_ONE, q.t);
  if (
    a === b ||
    radIsZero(t) ||
    !radEq(t, u) ||
    !nativeNoncollinear(plan, [apex, a, b]) ||
    !plan.construct(first) ||
    !plan.construct(second)
  )
    return null;
  plan.add({ kind: 'section.thales-converse', apex, first: [a, b], second: [first, second] }, [
    { kind: 'noncollinear', triangle: [apex, a, b] },
    p,
    q,
  ]);
  return { kind: 'directed-scale', first: [first, second], second: [a, b], scale: t };
}
/** Area recipes also need the outer metric; a ratio reader consumes only the scale above. */
function appendDivisionMidline(plan: MetricSpine, first: string, second: string): boolean {
  const scale = appendDivisionScale(plan, first, second);
  if (!scale || !plan.ensureLength(...scale.second)) return false;
  plan.add({ kind: 'section.scale-length', first: scale.first, second: scale.second }, [scale, length(...scale.second)]);
  return true;
}
export function divisionAreaRecipes(base: ProofSnapshot, triangle: Triple, _context: ProofContext): readonly MeasureRecipe[] {
  const recipes: MeasureRecipe[] = [];
  const similar = new MetricSpine(base);
  similar.carrier(triangle);
  if (
    [
      [triangle[0], triangle[1]],
      [triangle[1], triangle[2]],
      [triangle[2], triangle[0]],
    ].every(([a, b]) => appendDivisionMidline(similar, a, b))
  ) {
    for (const kind of ['area.equilateral', 'area.heron'] as const)
      similar.add({ kind, triangle }, [
        length(triangle[0], triangle[1]),
        length(triangle[1], triangle[2]),
        length(triangle[2], triangle[0]),
      ]);
    const recipe = finishMeasure(similar, 'measure.triangle.division-midlines', 'midline-lengths');
    if (recipe) recipes.push(recipe);
  }
  // An independent side-length argument competes only for this admitted common-apex orbit.
  if (!recipes.length) return [];
  const metric = new MetricSpine(base);
  if (appendNativeTriangleArea(metric, triangle, 'sides')) {
    const recipe = finishMeasure(metric, 'measure.triangle.division-sides', 'side-area');
    if (recipe) recipes.push(recipe);
  }
  return recipes;
}
const member = (point: string, plane: string): ClaimDemand => ({ kind: 'in-plane', point, plane });
const normal = (carrier: LineRef, plane: string): ClaimDemand => ({ kind: 'line-perp-plane', line: line(...carrier), plane });

/** Regular tetrahedron height from the established face centre and Pythagoras, with no stated height fiction. */
export function regularTetrahedronVolume(base: ProofSnapshot, tetra: Tetra): readonly MeasureRecipe[] {
  const figure = figureCapabilities(base.figure);
  if (
    !base.admission ||
    figure?.kind !== 'regular-tetrahedron' ||
    new Set(tetra).size !== 4 ||
    !tetra.every((point) => figure.vertices.includes(point))
  )
    return [];
  const inspect = new MetricSpine(base),
    half = radDiv(RAD_ONE, radFromInt(2))!;
  // A native host face may reuse a given midpoint even when its opposite vertex is not the scaling anchor.
  const apex =
    [...figure.vertices].reverse().find(
      (vertex) =>
        tetra.includes(vertex) &&
        Object.keys(base.points).some((point) => {
          if (base.points[point].origin !== 'given') return false;
          const d = inspect.division(point);
          return d && radEq(d.t, half) && [d.a, d.b].every((endpoint) => tetra.includes(endpoint) && endpoint !== vertex);
        }),
    ) ?? tetra[0];
  const vertices = tetra.filter((vertex) => vertex !== apex),
    triangle = vertices as unknown as Triple,
    plan = new MetricSpine(base),
    plane = plan.carrier(triangle);
  if (!appendNativeTriangleArea(plan, triangle, 'sides')) return [];
  const vertex = triangle[0],
    foot = plan.radius(triangle, vertex),
    height = line(apex, foot),
    radius = line(foot, vertex);
  if (!plan.ensureLength(apex, vertex) || !plan.contained(radius, plane)) return [];
  plan.add({ kind: 'pyramid.height-direction', apex, centre: foot, base: plane }, [
    { kind: 'polygon-centre', point: foot, cycle: triangle },
  ]);
  plan.add({ kind: 'perpendicular.plane-direction', normal: height, line: radius, plane }, [
    normal(height, plane),
    { kind: 'line-in-plane', line: radius, plane },
  ]);
  plan.add({ kind: 'metric.pythagoras-leg', at: foot, a: vertex, b: apex }, [
    orthogonal(radius, height),
    length(foot, vertex),
    length(vertex, apex),
  ]);
  if (![...triangle, foot].every((point) => plan.membership(point, { kind: 'plane', plane }))) return [];
  plan.add({ kind: 'volume.base-height', tetra: [apex, ...triangle], apex, base: triangle, basePlane: plane, foot }, [
    { kind: 'triangle-area-sq', triangle },
    ...triangle.map((point) => member(point, plane)),
    member(foot, plane),
    normal(height, plane),
    length(apex, foot),
  ]);
  const recipe = finishMeasure(plan, 'measure.tetra.regular-height', 'base-height');
  return recipe ? [recipe] : [];
}
export function divisionVolumeRecipes(base: ProofSnapshot, tetra: Tetra, context: ProofContext): readonly MeasureRecipe[] {
  const figure = figureCapabilities(base.figure);
  if (!figure) return [];
  const native = nativeMeasurePoints(figure),
    anchor = tetra.find((point) => native.includes(point));
  if (!anchor || tetra.filter((point) => native.includes(point)).length !== 1) return [];
  const inspect = new MetricSpine(base),
    changed = tetra.filter((point) => point !== anchor).map((point) => ({ point, division: inspect.division(point) }));
  if (changed.some(({ division: d }) => !d || ![d.a, d.b].includes(anchor) || !native.includes(d.a) || !native.includes(d.b))) return [];
  const replacements = changed.map(({ point, division: d }) => ({ point, parent: d!.a === anchor ? d!.b : d!.a, division: d! }));
  const host = [anchor, ...replacements.map((item) => item.parent)] as unknown as Tetra;
  if (new Set(host).size !== 4) return [];
  const parents =
    figure.kind === 'regular-tetrahedron' ? regularTetrahedronVolume(base, host) : nativeTetrahedronRecipes(base, host, context);
  const result: MeasureRecipe[] = [];
  for (const parent of parents) {
    const plan = mergeRecipe(base, parent);
    const binding = parent.demands
      .map((d) => d.binding)
      .find((b) => b.kind === 'volume.base-height' || b.kind === 'volume.trirectangular' || b.kind === 'volume.box-corners');
    let current: Tetra =
      binding?.kind === 'volume.trirectangular'
        ? [binding.vertex, ...binding.ends]
        : binding?.kind === 'volume.base-height' || binding?.kind === 'volume.box-corners'
          ? binding.tetra
          : host;
    let valid = true;
    for (const replacement of replacements) {
      const fixed = current.filter((point) => point !== replacement.parent) as unknown as Triple,
        plane = plan.carrier(fixed);
      if (!plan.construct(replacement.point) || ![anchor, ...fixed].every((point) => plan.membership(point, { kind: 'plane', plane }))) {
        valid = false;
        break;
      }
      plan.add({ kind: 'volume.affine-scale', fixed, a: anchor, b: replacement.parent, point: replacement.point }, [
        replacement.division,
        member(anchor, plane),
        ...fixed.map((point) => member(point, plane)),
        { kind: 'tetra-volume-sq', tetra: current },
      ]);
      current = [...fixed, replacement.point];
    }
    if (!valid) continue;
    const recipe = finishMeasure(plan, `${parent.id}.divisions`, 'affine-volume');
    if (recipe) result.push(recipe);
  }
  return result.slice(0, 2);
}
