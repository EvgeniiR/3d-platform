/** Line–plane angles read from a constructed orthogonal projection of one end of the line. */
import { immutable, stableKey } from '../claim/identity';
import { figureCapabilities } from '../rules/figureCapabilities';
import { radCmp, radFromRat, radIsZero } from '../../math/rad';
import { vAdd, vEq, vLenSq, vScale, vSub } from '../../math/vec3';
import { resolvePoint } from '../claim/truth';
import { DistanceComposition } from '../planning/distanceComposition';
import { rat } from '../../math/rational';
import { planeTriple } from '../claim/planes';
import type { Cycle, LineRef, Square } from '../claim/types';
import { appendParallelDirections } from '../planning/schoolConstructions';
import { figureVertices } from '../claim/sectionTruth';
import { resolvePlane } from '../claim/truth';
import { vCross, vIsZero, vDot } from '../../math/vec3';
import { MetricSpine } from '../planning/metricDemands';
import { axialProjections, sectionProjection, type PlaneProjection } from '../planning/planeProjection';
import { lengthDemand as length, metricLine as line, orthogonalDemand as orthogonal } from '../planning/metricDemands';
import { readsByTangent } from '../rules/angleMetric';
import type { AnglePlanRecipe, AngleStrategyInput, ClaimDemand } from './types';

const member = (point: string, plane: string): ClaimDemand => ({ kind: 'in-plane', point, plane });
const normal = (carrier: LineRef, plane: string): ClaimDemand => ({ kind: 'line-perp-plane', line: carrier, plane });
const on = (point: string, carrier: LineRef): ClaimDemand => ({ kind: 'on-line', point, line: carrier });

/** Membership of a point in the plane, proved from the figure's sources and the point's definition. */
function inPlane(projection: PlaneProjection, at: string): boolean {
  return projection.plan.metric.membership(at, { kind: 'plane', plane: projection.plane });
}

/** The angle at `at` (a point of the plane on the line) between the line and the projection of `far`. */
function readAngle(projection: PlaneProjection, carrier: LineRef, at: string, input: AngleStrategyInput): AnglePlanRecipe | null {
  const { plan, point: far, plane, foot } = projection,
    m = plan.metric;
  if (
    !m.membership(at, { kind: 'plane', plane }) ||
    !m.membership(at, { kind: 'line', line: carrier }) ||
    !m.membership(far, { kind: 'line', line: carrier })
  )
    return null;
  const realized = [on(at, carrier), on(far, carrier)],
    height = line(far, foot);
  if (at === foot) {
    m.add({ kind: 'angle.line-plane-projection', line: carrier, plane, at, far, foot }, [
      member(at, plane),
      ...realized,
      { kind: 'foot-plane', point: far, plane, foot },
    ]);
    return m.finish(`line-plane.projection.${projection.via}`);
  }
  if (!plan.lineIn(line(at, foot), plane) || !m.ensureLength(far, foot) || !m.ensureLength(at, foot) || !m.ensureLength(at, far))
    return null;
  m.add({ kind: 'perpendicular.plane-direction', normal: height, line: line(foot, at), plane }, [
    normal(height, plane),
    { kind: 'line-in-plane', line: line(foot, at), plane },
  ]);
  const [a, b] = height;
  const metrics = [orthogonal([foot, at], [foot, far]), length(at, foot), length(far, foot), length(at, far)];
  // An angle the answer writes with arctg is read from the legs by its tangent.
  if (readsByTangent(m.snapshot, at, a, b, foot)) m.add({ kind: 'angle.right-tangent', at, a, b, right: foot }, metrics.slice(0, 3));
  else m.add({ kind: 'angle.right-ratio', at, a, b, right: foot }, metrics);
  m.add({ kind: 'angle.line-plane-projection', line: carrier, plane, at, far, foot }, [
    member(at, plane),
    ...realized,
    { kind: 'foot-plane', point: far, plane, foot },
    { kind: 'angle', target: { kind: 'rays', at, first: far, second: foot } },
  ]);
  void input;
  return m.finish(`line-plane.projection.${projection.via}`);
}

/**
 * A line whose midpoint is also the midpoint of two points of the plane (the diagonals of a parallelogram of the figure) meets
 * the plane there. Returns that point, with its memberships and the parallelogram evidence proved.
 */
function diagonalCrossing(projection: PlaneProjection, carrier: LineRef): string | null {
  const { plan, ring, trace, plane } = projection,
    m = plan.metric,
    figure = figureCapabilities(m.base.figure),
    triple = planeTriple(m.base, plane)!;
  const position = (id: string) => resolvePoint(m.base, id);
  const middle = (a: string, b: string) => {
    const p = position(a),
      q = position(b);
    return p && q ? vScale(vAdd(p, q), radFromRat(rat(1, 2))) : null;
  };
  const target = middle(...carrier);
  if (!target) return null;
  const candidates: LineRef[] = [trace, ...[0, 1, 2].map((i): LineRef => line(triple[i], triple[(i + 1) % 3]))];
  for (const [u, v] of candidates) {
    const centre = middle(u, v);
    if (!centre || !vEq(centre, target) || carrier.includes(u) || carrier.includes(v)) continue;
    // The first pair of plane points with the line's midpoint is the one construction offered; a failure leaves no recipe.
    return tryCrossing(
      plan,
      ring,
      [u, v],
      carrier,
      plane,
      figure?.kind === 'box',
      figure?.kind === 'regular-prism' || figure?.kind === 'regular-pyramid',
    );
  }
  return null;
}

function tryCrossing(
  plan: DistanceComposition,
  ring: Cycle,
  [u, v]: LineRef,
  carrier: LineRef,
  plane: string,
  box: boolean,
  regular: boolean,
): string | null {
  const m = plan.metric;
  const centre = m.addAux({ kind: 'midpoint', a: u, b: v }, 'O');
  if (!m.construct(centre)) return null;
  // The four points as the cycle u, p, v, q, in the order that makes u-v and p-q the diagonals.
  // The shorter way round from u keeps the opposite sides on edges of the figure, whichever end of the line is named first.
  const reach = (id: string) => {
    const from = resolvePoint(m.base, u),
      to = resolvePoint(m.base, id);
    return from && to ? vLenSq(vSub(to, from)) : null;
  };
  const first = reach(carrier[0]),
    second = reach(carrier[1]);
  const ends = first && second && radCmp(second, first) < 0 ? [carrier[1], carrier[0]] : carrier;
  const cycle = [u, ends[0], v, ends[1]] as unknown as Square;
  const onRing = ring.length === 4 && cycle.every((id) => ring.includes(id));
  const square = Object.entries(m.base.sources).find(
    ([, record]) => record.claim.kind === 'square' && onRing && stableKey([...record.claim.cycle].sort()) === stableKey([...cycle].sort()),
  );
  let shape: ClaimDemand;
  if (square) {
    m.add({ kind: 'source.admit', source: square[0] });
    shape = { kind: 'square', cycle: square[1].claim.kind === 'square' ? square[1].claim.cycle : cycle };
  } else if (onRing && regular) {
    // The base of a regular prism or pyramid with four vertices is a square by the definition of the figure.
    m.add({ kind: 'definition.regular-base', source: 'figure', cycle: ring });
    shape = { kind: 'square', cycle: ring as unknown as Square };
  } else if (onRing && box) {
    m.add({ kind: 'definition.native-rectangle', cycle });
    shape = { kind: 'shape', cycle, property: 'rectangle' };
  } else {
    // A section of the figure: two opposite sides are equal and parallel by the definition of the figure.
    const sides: [LineRef, LineRef] = [
      [cycle[0], cycle[1]],
      [cycle[3], cycle[2]],
    ];
    m.add({ kind: 'section.parallelogram', cycle }, [{ kind: 'equal-directed-segments', first: sides[0], second: sides[1] }]);
    shape = { kind: 'shape', cycle, property: 'parallelogram' };
  }
  m.add({ kind: 'section.diagonal-midpoints', cycle: shape.kind === 'square' ? shape.cycle : cycle, point: centre }, [
    shape,
    m.division(centre)!,
  ]);
  if (!m.membership(centre, { kind: 'plane', plane }) || !m.membership(centre, { kind: 'line', line: line(u, v) })) return null;
  // The registered division of the second diagonal is the one `division()` returns from here on.
  m.registerDivision(centre, carrier[0], carrier[1], radFromRat(rat(1, 2)));
  return centre;
}

/** Projection of either end of the line, with the other end (or the point where the line meets the plane) in the plane. */
export function planProjectionAngles(input: AngleStrategyInput): readonly AnglePlanRecipe[] {
  if (input.question.kind !== 'angle-line-plane' || input.route || input.context.method !== 'synthetic' || !input.base.admission) return [];
  const { line: carrier, plane } = input.question.target;
  if (!planeTriple(input.base, plane)) return [];
  const recipes: AnglePlanRecipe[] = [];
  const triple = planeTriple(input.base, plane)!;
  for (const [at, far] of [carrier, [carrier[1], carrier[0]] as const]) {
    const projections: PlaneProjection[] = [...axialProjections(input.base, far, plane)];
    // The general construction competes where a vertical section does not apply.
    if (!projections.length)
      for (const c of triple) {
        const [a, b] = triple.filter((id) => id !== c);
        const found = sectionProjection(input.base, far, plane, [a, b, c]);
        if (found) projections.push(found);
      }
    for (const projection of projections) {
      const crossing = inPlane(projection, at) ? at : diagonalCrossing(projection, carrier);
      const recipe = crossing ? readAngle(projection, line(...carrier), crossing, input) : null;
      if (recipe) recipes.push(immutable({ ...recipe, id: `${recipe.id}.${recipes.length}` }));
    }
  }
  return recipes;
}

/**
 * A line parallel to a line of the plane makes the angle zero, whether or not it lies in the plane: no angle is computed to
 * tell the two apart. Exact positions only select the line of the plane; the parallelism is proved from the figure.
 */
export function planParallelAngles(input: AngleStrategyInput): readonly AnglePlanRecipe[] {
  if (input.question.kind !== 'angle-line-plane' || input.route || input.context.method !== 'synthetic' || !input.base.admission) return [];
  const { line: requested, plane } = input.question.target,
    carrier = line(...requested),
    target = resolvePlane(input.base, plane),
    figure = figureCapabilities(input.base.figure);
  if (!target || !figure) return [];
  const direction = (a: string, b: string) => {
    const p = resolvePoint(input.base, a),
      q = resolvePoint(input.base, b);
    return p && q ? vSub(q, p) : null;
  };
  const inside = (id: string) => {
    const position = resolvePoint(input.base, id);
    return !!position && radIsZero(vDot(vSub(position, target.point), target.normal));
  };
  const along = direction(...carrier);
  if (!along) return [];
  const points = [...new Set([...figureVertices(figure), ...(planeTriple(input.base, plane) ?? [])])].filter(inside);
  const recipes: AnglePlanRecipe[] = [];
  for (let i = 0; i < points.length; i++)
    for (let j = i + 1; j < points.length; j++) {
      const parallel = line(points[i], points[j]),
        other = direction(points[i], points[j]);
      if (stableKey(parallel) === stableKey(carrier) || !other || !vIsZero(vCross(along, other))) continue;
      const spine = new MetricSpine(input.base);
      if (!spine.contained(parallel, plane) || !appendParallelDirections(spine, carrier, parallel)) continue;
      spine.add({ kind: 'angle.line-plane-parallel', line: carrier, plane, parallel }, [
        { kind: 'parallel-directions', first: carrier, second: parallel },
        { kind: 'line-in-plane', line: parallel, plane },
      ]);
      const recipe = spine.finish(`line-plane.parallel.${recipes.length}`);
      if (recipe) recipes.push(recipe);
    }
  return recipes;
}
