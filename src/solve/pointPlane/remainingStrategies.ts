import { nativeTransversalDistances } from './transversalStrategies';
import { DistanceComposition } from '../planning/distanceComposition';
import { sectionProjection } from '../planning/planeProjection';
import { recipeAlternatives } from '../planning/recipeAlternatives';
import { planeTriple, requirePlaneTriple } from '../claim/planes';
/** Direct-source distance recipes. Coordinates select witnesses; every conclusion requests a theorem. */
import { RAD_ONE, radSub } from '../../math/rad';
import { compare, stableKey } from '../claim/identity';
import type { LineRef, ProofSnapshot, Triple } from '../claim/types';
import { lengthDemand, metricLine, orthogonalDemand } from '../planning/metricDemands';
import { pyramidBaseVolumeRecipe } from '../planning/pyramidVolume';
import { homotheticPlaneDistance } from '../measures/homotheticDistance';
import type { ClaimDemand, DistancePlanner, DistanceRecipe } from '../planning/distanceTypes';
import { POINT_PLANE_RULES } from '../rules/pointPlaneRegistry';

const member = (point: string, plane: string): ClaimDemand => ({ kind: 'in-plane', point, plane });
const normal = (line: LineRef, plane: string): ClaimDemand => ({ kind: 'line-perp-plane', line, plane });

function reuse(base: ProofSnapshot, point: string, plane: string): DistanceRecipe | null {
  const seed = new DistanceComposition(base),
    m = seed.metric,
    triple = requirePlaneTriple(base, plane);
  if (seed.membership(point, plane)) {
    m.add({ kind: 'distance.zero', point, plane }, [member(point, plane)]);
    return seed.finish('point-plane.reuse-perpendicular');
  }
  const f = base.figure;
  if (f?.kind === 'regular-pyramid') m.centre(f.base);
  for (const foot of Object.keys(seed.snapshot.points).sort(compare)) {
    const plan = new DistanceComposition(base);
    if (f?.kind === 'regular-pyramid') plan.metric.centre(f.base);
    if (!plan.nonzero(point, foot) || !plan.membership(foot, plane)) continue;
    const pair = triple.filter((id) => id !== foot).slice(0, 2);
    if (pair.length !== 2 || !plan.isRight([point, foot], [foot, pair[0]]) || !plan.isRight([point, foot], [foot, pair[1]])) continue;
    if (!pair.every((id) => plan.right(foot, point, id)) || !plan.metric.ensureLength(point, foot)) continue;
    if (!plan.twoDirections(metricLine(point, foot), metricLine(foot, pair[0]), metricLine(foot, pair[1]), plane, foot)) continue;
    if (plan.read(point, foot, plane)) return plan.finish('point-plane.reuse-perpendicular');
  }
  return null;
}

/**
 * The routes to the distance of a division point, offered together and priced by the search (D-100): the foot
 * the point has of its own, the affine scale from a point whose distance is known, and the textbook argument
 * (a parallel to the perpendicular of that point, cut by similar triangles).
 */
function affineReuse(base: ProofSnapshot, point: string, plane: string, active = new Set<string>()): DistanceRecipe | null {
  if (active.has(point)) return null;
  const routes: DistanceRecipe[] = [];
  const direct = reuse(base, point, plane);
  if (direct) routes.push(direct);
  const seed = new DistanceComposition(base),
    division = seed.metric.division(point);
  if (division) {
    const next = new Set(active).add(point);
    for (const [a, b] of [
      [division.a, division.b],
      [division.b, division.a],
    ]) {
      const probe = new DistanceComposition(base);
      if (!probe.membership(a, plane)) continue;
      const parent = affineReuse(base, b, plane, next);
      if (!parent) continue;
      const found = routes.length;
      const scale = withParent(base, parent);
      if (scale.metric.construct(point)) {
        scale.metric.add({ kind: 'distance.share-scale', point, a, b, plane }, [
          member(a, plane),
          division,
          { kind: 'distance-sq', point: b, plane },
        ]);
        const route = scale.finish('point-plane.reuse-perpendicular');
        if (route) routes.push(route);
      }
      const book = withParent(base, parent);
      const textbook = textbookRoute(book, parent, point, a, b, plane) ? book.finish('point-plane.reuse-perpendicular') : null;
      if (textbook) routes.push(textbook);
      if (routes.length > found) break;
    }
  }
  return unite(base, routes);
}

function withParent(base: ProofSnapshot, parent: DistanceRecipe): DistanceComposition {
  const plan = new DistanceComposition(base);
  Object.assign(plan.metric.auxiliaries, parent.auxiliaries);
  Object.assign(plan.metric.planes, parent.planes);
  for (const demand of parent.demands) plan.metric.add(demand.binding, demand.facts);
  return plan;
}

/**
 * M on AB with A in the plane and B above a foot F: the parallel to BF through M meets AF in H at M's share, so
 * MH is perpendicular to the plane (a parallel to a perpendicular) and its length follows by similar triangles.
 */
function textbookRoute(plan: DistanceComposition, parent: DistanceRecipe, point: string, a: string, b: string, plane: string): boolean {
  const m = plan.metric,
    d = m.division(point);
  const foot = parent.demands.find((demand) => demand.binding.kind === 'distance.from-foot' && demand.binding.point === b)?.binding;
  if (!d || foot?.kind !== 'distance.from-foot' || foot.plane !== plane || foot.foot === a || !plan.nonzero(b, foot.foot)) return false;
  const f = foot.foot,
    share = d.a === a ? d.t : radSub(RAD_ONE, d.t);
  if (!plan.membership(f, plane)) return false;
  const h = m.addAux({ kind: 'division', a, b: f, t: share }, 'H');
  if (h === point || !m.construct(h) || !m.ensureLength(b, f)) return false;
  const above = metricLine(b, f),
    parallel = metricLine(point, h),
    dh = m.division(h);
  if (!dh) return false;
  m.add({ kind: 'similarity.parallel-division', vertex: a, first: b, second: f, point, image: h }, [d, dh, lengthDemand(b, f)]);
  m.add({ kind: 'perpendicular.parallel-normal', line: parallel, normal: above, plane }, [
    { kind: 'parallel-directions', first: parallel, second: above },
    normal(above, plane),
  ]);
  return plan.read(point, h, plane);
}

const RULE_COST = new Map(POINT_PLANE_RULES.map((rule) => [rule.id, rule.cost]));
const demandCost = (recipe: DistanceRecipe) => recipe.demands.reduce((sum, demand) => sum + (RULE_COST.get(demand.binding.kind) ?? 0), 0);
/**
 * One recipe holding every route, so cost decides among them. When the finite auxiliary allowance cannot hold
 * them all, the largest legal set of routes is kept, the cheapest by the summed cost of its rules.
 */
function unite(base: ProofSnapshot, routes: readonly DistanceRecipe[]): DistanceRecipe | null {
  const merge = (chosen: readonly DistanceRecipe[]): DistanceRecipe | null => {
    const plan = new DistanceComposition(base);
    for (const route of chosen) {
      Object.assign(plan.metric.auxiliaries, route.auxiliaries);
      Object.assign(plan.metric.planes, route.planes);
      for (const demand of route.demands) plan.metric.add(demand.binding, demand.facts);
    }
    return plan.finish('point-plane.reuse-perpendicular');
  };
  for (let size = routes.length; size > 0; size--) {
    const legal: DistanceRecipe[] = [];
    const pick = (from: number, chosen: DistanceRecipe[]) => {
      if (chosen.length === size) {
        const united = merge(chosen);
        if (united) legal.push(united);
        return;
      }
      for (let i = from; i < routes.length; i++) pick(i + 1, [...chosen, routes[i]]);
    };
    pick(0, []);
    if (legal.length) return legal.sort((x, y) => demandCost(x) - demandCost(y) || compare(stableKey(x), stableKey(y)))[0];
  }
  return null;
}

function projection(base: ProofSnapshot, point: string, plane: string, triple: Triple): DistanceRecipe | null {
  const found = sectionProjection(base, point, plane, triple);
  return found?.plan.read(point, found.foot, plane)
    ? found.plan.finish(found.generic ? 'point-plane.generic-projection' : 'point-plane.perpendicular-section')
    : null;
}

function boxVolume(base: ProofSnapshot, point: string, plane: string): DistanceRecipe | null {
  const f = base.figure;
  if (f?.kind !== 'box') return null;
  const triangle = requirePlaneTriple(base, plane),
    tetra = [point, ...triangle] as const;
  const bits = [
    [0, 0, 0],
    [1, 0, 0],
    [1, 1, 0],
    [0, 1, 0],
    [0, 0, 1],
    [1, 0, 1],
    [1, 1, 1],
    [0, 1, 1],
  ];
  const ids = [...f.bottom, ...f.top],
    indices = tetra.map((id) => ids.indexOf(id));
  if (
    new Set(tetra).size !== 4 ||
    indices.some((i) => i < 0) ||
    indices.some((i, at) => indices.slice(at + 1).some((j) => bits[i].filter((value, k) => value !== bits[j][k]).length !== 2))
  )
    return null;
  const plan = new DistanceComposition(base),
    m = plan.metric;
  const edges: LineRef[] = [
    [f.bottom[0], f.bottom[1]],
    [f.bottom[0], f.bottom[3]],
    [f.bottom[0], f.top[0]],
  ];
  const sides: LineRef[] = [
    [triangle[0], triangle[1]],
    [triangle[0], triangle[2]],
    [triangle[1], triangle[2]],
  ];
  if (![...edges, ...sides].every(([a, b]) => m.ensureLength(a, b))) return null;
  const nativeTetra = ([f.bottom[0], f.bottom[2], f.top[1], f.top[3]].includes(point)
    ? [f.bottom[0], f.bottom[2], f.top[1], f.top[3]]
    : [f.bottom[1], f.bottom[3], f.top[0], f.top[2]]) as unknown as typeof tetra;
  m.add({ kind: 'volume.box-corners', tetra: nativeTetra }, [
    orthogonalDemand(edges[0], edges[1]),
    orthogonalDemand(edges[0], edges[2]),
    orthogonalDemand(edges[1], edges[2]),
    ...edges.map((edge) => lengthDemand(...edge)),
  ]);
  m.add(
    { kind: 'area.heron', triangle },
    sides.map((edge) => lengthDemand(...edge)),
  );
  m.add(
    { kind: 'area.equilateral', triangle },
    sides.map((edge) => lengthDemand(...edge)),
  );
  triangle.forEach((id) => m.membership(id, { kind: 'plane', plane }));
  m.add({ kind: 'distance.from-volume', point, plane, base: nativeTetra.filter((id) => id !== point) as unknown as Triple }, [
    { kind: 'tetra-volume-sq', tetra },
    { kind: 'triangle-area-sq', triangle },
    ...triangle.map((id) => member(id, plane)),
  ]);
  return plan.finish('point-plane.box-corners', 'volume');
}

/** One finite geometry witness and one independently justified volume argument, never a search retry. */
export const remainingPointPlaneStrategies: DistancePlanner = ({ question, base, context, route }) => {
  if (
    question.kind !== 'distance-point-plane' ||
    context.method === 'traces' ||
    route ||
    !base.figure ||
    !planeTriple(base, question.plane)
  )
    return [];
  const figure = base.figure;
  const transversal = nativeTransversalDistances(
    base,
    question.point,
    question.plane,
    context.method === 'volume' ? 'volume' : 'synthetic',
  );
  if (transversal.length) return transversal;
  if (figure.kind === 'general-prism' || figure.kind === 'general-pyramid') return [];
  const native = new Set(
    figure.kind === 'box' || figure.kind === 'regular-prism'
      ? [...figure.bottom, ...figure.top]
      : figure.kind === 'regular-pyramid'
        ? [...figure.base, figure.apex]
        : figure.kind === 'regular-octahedron'
          ? [...figure.equator, ...figure.poles]
          : figure.vertices,
  );
  if (
    Object.entries(base.points).some(
      ([id, record]) => !native.has(id) && record.definition.kind !== 'midpoint' && record.definition.kind !== 'division',
    )
  )
    return [];
  const { point, plane } = question,
    triangle = [...requirePlaneTriple(base, plane)].sort(compare) as unknown as Triple;
  const volume =
    boxVolume(base, point, plane) ??
    (base.figure.kind === 'regular-pyramid' && point === base.figure.apex ? pyramidBaseVolumeRecipe(base, plane) : null);
  const homothetic = homotheticPlaneDistance(base, point, plane, context);
  if (context.method === 'volume') return volume ? [volume, ...homothetic] : homothetic;
  const geometry = [affineReuse(base, point, plane)];
  // General authored-plane closure remains outside this finite activation partition.
  // The native box projection has an independently certified volume competitor.
  if (volume?.id === 'point-plane.box-corners' && [point, ...triangle].every((id) => native.has(id))) {
    const candidates = triangle
      .map((c) => {
        const [a, b] = triangle.filter((id) => id !== c);
        return projection(base, point, plane, [a, b, c]);
      })
      .filter((value): value is DistanceRecipe => !!value);
    geometry.push(...candidates);
  }
  return recipeAlternatives([...geometry, volume, ...homothetic]);
};
