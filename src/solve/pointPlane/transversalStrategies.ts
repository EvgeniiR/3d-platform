import { recipeAlternatives } from '../planning/recipeAlternatives';
/** Native roles select witnesses; reusable school compositions establish every relation and measurement. */
import { radEq, radFromRat } from '../../math/rad';
import { rat } from '../../math/rational';
import { DistanceComposition } from '../planning/distanceComposition';
import { lengthDemand, metricLine, orthogonalDemand } from '../planning/metricDemands';
import type { DistanceRecipe, ClaimDemand } from '../planning/distanceTypes';
import type { ProofSnapshot, Square, Triple } from '../claim/types';
import { planeTriple } from '../claim/planes';

const member = (point: string, plane: string): ClaimDemand => ({ kind: 'in-plane', point, plane });
const normal = (a: string, b: string, plane: string): ClaimDemand => ({ kind: 'line-perp-plane', line: metricLine(a, b), plane });
const HALF = radFromRat(rat(1, 2));

/** A retained diagonal midpoint lies on the other diagonal through a checked parallelogram theorem. */
function diagonalMidpointIncidence(plan: DistanceComposition, cycle: Square, centre: string, plane: string): boolean {
  const m = plan.metric,
    base = m.base,
    [a, b, , d] = cycle,
    basePlane = m.carrier([a, b, d]),
    midpoint = m.division(centre);
  if (!midpoint || !m.construct(centre)) return false;
  const shape: ClaimDemand =
    base.figure?.kind === 'regular-prism' ? { kind: 'square', cycle } : { kind: 'shape', cycle, property: 'parallelogram' };
  if (base.figure?.kind === 'box') {
    const nativeCycle = [base.figure.bottom, base.figure.top].find((face) => cycle.every((point) => face.includes(point)))!;
    const [p, q, r, s] = nativeCycle;
    m.add({ kind: 'section.native-face', cycle: nativeCycle, plane: basePlane });
    m.add({ kind: 'section.shape', cycle: nativeCycle, property: 'parallelogram' }, [
      { kind: 'convex-polygon', cycle: nativeCycle },
      { kind: 'parallel-directions', first: [p, q], second: [r, s] },
      { kind: 'parallel-directions', first: [q, r], second: [s, p] },
    ]);
  }
  m.add({ kind: 'section.diagonal-midpoints', cycle, point: centre }, [shape, midpoint]);
  m.add({ kind: 'incidence.affine', point: centre, carrier: { kind: 'plane', plane } }, [
    { kind: 'division', point: centre, a: b, b: d, t: HALF },
    member(b, plane),
    member(d, plane),
  ]);
  for (const point of [b, d]) plan.membership(point, plane);
  return true;
}

/** Central reflection followed by a perpendicular section, applicable to a parallelogram and a normal at its opposite vertex. */
export function reflectedSectionDistance(base: ProofSnapshot, cycle: Square, apex: string, plane: string): DistanceRecipe | null {
  const plan = new DistanceComposition(base),
    m = plan.metric,
    [a, b, c, d] = cycle,
    basePlane = m.carrier([a, b, d]);
  const centre = m.addAux({ kind: 'midpoint', a, b: c }, 'O');
  if (!m.construct(centre) || !plan.right(c, b, d)) return null;
  const midpoint = m.division(centre)!;
  if (!diagonalMidpointIncidence(plan, cycle, centre, plane)) return null;
  let h: string | null;
  const squareBase =
    base.figure?.kind === 'regular-prism' || (base.figure?.kind === 'box' && radEq(base.figure.edges[0], base.figure.edges[1]));
  if (squareBase) {
    // The base midpoint is the altitude foot by equal-side metric evidence, including inverse dimension definitions.
    m.registerDivision(centre, b, d, HALF);
    if (!m.ensureLength(c, b) || !m.ensureLength(c, d) || !m.ensureLength(b, d)) return null;
    m.add({ kind: 'metric.isosceles-altitude', vertex: c, a: b, b: d, midpoint: centre }, [
      { kind: 'division', point: centre, a: b, b: d, t: HALF },
      lengthDemand(c, b),
      lengthDemand(c, d),
      lengthDemand(b, d),
    ]);
    m.registerLength(c, centre);
    if (!plan.onLine(centre, metricLine(b, d))) return null;
    h = centre;
  } else h = plan.rightAltitude(c, b, d);

  if (!h || !plan.membership(h, basePlane) || !m.ensureLength(c, apex)) return null;
  const section = m.carrier([c, h, apex]);
  // The source normal is perpendicular to every line of the base, including CH and BD.
  for (const line of [metricLine(c, h), metricLine(b, d)]) {
    if (!plan.lineIn(line, basePlane)) return null;
    m.add({ kind: 'perpendicular.plane-direction', normal: metricLine(c, apex), line, plane: basePlane }, [
      normal(c, apex, basePlane),
      { kind: 'line-in-plane', line, plane: basePlane },
    ]);
  }
  if (!plan.twoDirections(metricLine(b, d), metricLine(c, h), metricLine(c, apex), section, c)) return null;
  const foot = plan.rightAltitude(c, h, apex);
  if (!foot || !plan.perpendicularSection(c, foot, metricLine(h, apex), section, plane, metricLine(b, d))) return null;
  // The reflection consumes the original AC midpoint, even when another theorem also bisects BD.
  m.registerDivision(centre, midpoint.a, midpoint.b, midpoint.t);
  if (!plan.centralTransfer(a, c, centre, plane)) return null;
  return plan.finish('point-plane.reflected-section');
}

/** Tetrahedron volume from an independent supporting triangle and normal, followed by the area of the requested base. */
export function independentBaseHeightDistance(
  base: ProofSnapshot,
  point: string,
  plane: string,
  supporting: Triple,
  apex: string,
  supportingFoot: string,
  rightVertex: string,
): DistanceRecipe | null {
  const plan = new DistanceComposition(base),
    m = plan.metric,
    supportingPlane = m.carrier(supporting),
    target = planeTriple(base, plane);
  if (!target) return null;
  const [first, second] = supporting.filter((id) => id !== rightVertex);
  if (
    !plan.right(rightVertex, first, second) ||
    !m.ensureLength(rightVertex, first) ||
    !m.ensureLength(rightVertex, second) ||
    !m.ensureLength(apex, supportingFoot) ||
    !plan.membership(supportingFoot, supportingPlane)
  )
    return null;
  m.add({ kind: 'area.right-triangle', triangle: supporting, rightVertex }, [
    orthogonalDemand([rightVertex, first], [rightVertex, second]),
    lengthDemand(rightVertex, first),
    lengthDemand(rightVertex, second),
  ]);
  for (const id of supporting) if (!plan.membership(id, supportingPlane)) return null;
  m.add(
    { kind: 'volume.base-height', tetra: [apex, ...supporting], apex, base: supporting, basePlane: supportingPlane, foot: supportingFoot },
    [
      { kind: 'triangle-area-sq', triangle: supporting },
      ...supporting.map((id) => member(id, supportingPlane)),
      member(supportingFoot, supportingPlane),
      normal(apex, supportingFoot, supportingPlane),
      lengthDemand(apex, supportingFoot),
    ],
  );
  for (let i = 0; i < 3; i++) if (!m.ensureLength(target[i], target[(i + 1) % 3]) || !plan.membership(target[i], plane)) return null;
  m.add(
    { kind: 'area.heron', triangle: target },
    target.map((id, i) => lengthDemand(id, target[(i + 1) % 3])),
  );
  const volumeBase = [apex, ...supporting].filter((id) => id !== point) as unknown as Triple;
  m.add({ kind: 'distance.from-volume', point, plane, base: volumeBase }, [
    { kind: 'tetra-volume-sq', tetra: [point, ...target] },
    { kind: 'triangle-area-sq', triangle: target },
    ...target.map((id) => member(id, plane)),
  ]);
  return plan.finish('point-plane.independent-base-height', 'volume');
}

/** A source-native parallelogram with the target plane through the other diagonal and an opposite normal. */
export function nativeTransversalDistances(
  base: ProofSnapshot,
  point: string,
  plane: string,
  method: 'synthetic' | 'volume',
  active: ReadonlySet<string> = new Set(),
): readonly DistanceRecipe[] {
  if (active.has(point)) return [];
  const f = base.figure,
    target = planeTriple(base, plane);
  if (!target || !f || (f.kind !== 'box' && !(f.kind === 'regular-prism' && f.bottom.length === 4))) return [];
  for (const [lower, upper] of [
    [f.bottom, f.top],
    [f.top, f.bottom],
  ] as const) {
    const at = lower.indexOf(point);
    if (at < 0) continue;
    const cycle = [0, 1, 2, 3].map((i) => lower[(at + i) % 4]) as unknown as Square,
      [a, b, c, d] = cycle,
      apex = upper[(at + 2) % 4];
    if (![b, d, apex].every((id) => target.includes(id))) continue;
    return recipeAlternatives([
      ...(method === 'synthetic' ? [reflectedSectionDistance(base, cycle, apex, plane)] : []),
      independentBaseHeightDistance(base, a, plane, [a, b, d], apex, c, a),
    ]);
  }
  const extension = new DistanceComposition(base),
    d = extension.metric.division(point);
  if (d && radEq(d.t, HALF)) {
    for (const cycle of [f.bottom, f.top]) {
      const at = cycle.indexOf(d.a);
      if (at < 0 || cycle[(at + 2) % 4] !== d.b) continue;
      const oriented = [0, 1, 2, 3].map((i) => cycle[(at + i) % 4]) as unknown as Square;
      if (![oriented[1], oriented[3]].every((id) => target.includes(id))) continue;
      if (!diagonalMidpointIncidence(extension, oriented, point, plane)) return [];
      extension.metric.add({ kind: 'distance.zero', point, plane }, [member(point, plane)]);
      const recipe = extension.finish('point-plane.diagonal-incidence', method === 'volume' ? 'volume' : 'geometry');
      return recipe ? [recipe] : [];
    }
  }

  if (!d) return [];
  const recipes: DistanceRecipe[] = [];
  for (const [a, b] of [
    [d.a, d.b],
    [d.b, d.a],
  ]) {
    const probe = new DistanceComposition(base);
    if (!probe.membership(a, plane)) continue;
    for (const parent of nativeTransversalDistances(base, b, plane, method, new Set(active).add(point))) {
      // Every affine rival starts with fresh caches and only its own parent's immutable theorem requests.
      const composed = new DistanceComposition(base),
        m = composed.metric;
      Object.assign(m.auxiliaries, parent.auxiliaries);
      Object.assign(m.planes, parent.planes);
      for (const request of parent.demands) m.add(request.binding, request.facts);
      if (!m.construct(point) || !composed.membership(a, plane)) continue;
      if (parent.argument === 'geometry') {
        m.add({ kind: 'distance.share-scale', point, a, b, plane }, [member(a, plane), d, { kind: 'distance-sq', point: b, plane }]);
      } else {
        const reading = parent.demands.find(
          (request) => request.binding.kind === 'distance.from-volume' && request.binding.point === b,
        )?.binding;
        if (reading?.kind !== 'distance.from-volume') continue;
        const fixed = reading.base;
        m.add({ kind: 'volume.affine-scale', fixed, a, b, point }, [
          d,
          member(a, plane),
          ...fixed.map((id) => member(id, plane)),
          { kind: 'tetra-volume-sq', tetra: [...fixed, b] },
        ]);
        m.add({ kind: 'distance.from-volume', point, plane, base: fixed }, [
          { kind: 'tetra-volume-sq', tetra: [...fixed, point] },
          { kind: 'triangle-area-sq', triangle: target },
          ...target.map((id) => member(id, plane)),
        ]);
      }
      const recipe = composed.finish(
        parent.argument === 'volume' ? 'point-plane.affine-base-height' : 'point-plane.affine-reflected-section',
        parent.argument,
      );
      if (recipe) recipes.push(recipe);
    }
  }
  return recipeAlternatives(recipes);
}
