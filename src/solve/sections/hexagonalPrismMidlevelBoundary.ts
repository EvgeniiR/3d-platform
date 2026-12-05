/** A single midlevel trace locates both lateral midpoints of the opposite-edge cut. */
import { radFromRat } from '../../math/rad';
import { rat } from '../../math/rational';
import { factKey } from '../claim/identity';
import type { LineRef, RuleBinding } from '../claim/types';
import { lengthDemand, metricLine, orthogonalDemand } from '../planning/metricDemands';
import type { SectionBoundaryInventory } from '../rules/sectionBoundaryInventory';
import { sectionStrategyCapability } from '../rules/sectionSources';
import { hexagonalPrismMidlevelPremises } from '../rules/hexagonalPrismMidlevel';
import { sameLine } from '../rules/pilotIncidence';
import { nativeParallelFacts, sourceParallel } from './sourceNativeDirectionClosure';
import { extendNativePrismProjection } from './sourcePrismSectionLengths';
import { TraceBoundaryBuilder, contained, direction, equal, member, on, parallel, type Division } from './traceBoundaryBuilder';
import type { SectionBoundaryInput, SectionBoundaryProposal } from './types';

const HALF = radFromRat(rat(1, 2));

export function hexagonalPrismMidlevelBoundary(
  { base, question }: SectionBoundaryInput,
  inventory: SectionBoundaryInventory,
): SectionBoundaryProposal | null {
  if (inventory.slots.length !== 6 || inventory.goalCorners !== 2 || inventory.auxiliaries < 1) return null;
  const capability = sectionStrategyCapability(base);
  if (capability?.family !== 'midpoint-section' || capability.orbit !== 'prism6-opposite-edge-hexagon') return null;
  const { A, B, C, D, E, F, A1, B1, C1, F1 } = capability.roles;
  const first: LineRef = [C, C1];
  const second: LineRef = [F, F1];
  if (![first, second].every((edge) => inventory.goalEdges.some((goal) => sameLine(goal, edge)))) return null;
  const g = new TraceBoundaryBuilder(base, question);
  const ring = [A, B, C, D, E, F] as const;
  const basePlane = g.facePlane(ring);
  const native = nativeParallelFacts(g);
  const lower: LineRef = [D, E];
  const upper: LineRef = [A1, B1];
  const axis: LineRef = [C, F];
  if (!sourceParallel(g, lower, upper, native) || !sourceParallel(g, axis, upper, native)) return null;
  g.inDirection(upper, question.plane);
  g.s.add({ kind: 'section.parallel-membership', point: E, through: D, direction: upper, plane: question.plane }, [
    member(D, question.plane),
    parallel(lower, upper),
    direction(upper, question.plane),
  ]);
  g.transferDirection(axis, upper, question.plane);

  const midpoint = ([a, b]: LineRef, name: string) => {
    const point = g.s.addAux({ kind: 'midpoint', a, b }, name);
    if (!g.s.construct(point)) throw Error('Missing midpoint construction');
    return g.register({ kind: 'division', point, a, b, t: HALF });
  };
  const middle = midpoint([A1, E], 'M');
  const firstMark = midpoint(first, 'P');
  const secondMark = midpoint(second, 'P');
  const { point: p } = firstMark;
  const { point: q } = secondMark;
  g.s.add({ kind: 'incidence.affine', point: middle.point, carrier: { kind: 'plane', plane: question.plane } }, [
    middle,
    member(A1, question.plane),
    member(E, question.plane),
  ]);
  const binding: Extract<RuleBinding, { kind: 'section.hexagonal-prism-midlevel' }> = {
    kind: 'section.hexagonal-prism-midlevel',
    base: ring,
    upper: [A1, C1, F1],
    midpoints: [middle.point, p, q],
    basePlane,
    plane: question.plane,
  };
  const premises = hexagonalPrismMidlevelPremises(binding);
  if (!premises) return null;
  const nativeFacts = new Set(native.map(factKey));
  const translations = premises.filter(({ kind }) => kind === 'line-perp-plane' || kind === 'equal-directed-segments');
  if (translations.some((premise) => !nativeFacts.has(factKey(premise)))) return null;
  g.s.add(binding, premises);
  for (const [point, edge] of [
    [p, first],
    [q, second],
  ] as const) {
    g.online(point, edge);
    g.goals.push({ point, edge });
  }
  const cycle = [A1, B1, p, D, E, q];
  extendNativePrismProjection(g, cycle);
  appendStrip(g, ring, basePlane, [B, B1], upper, lower, firstMark, secondMark);
  return g.finish(cycle);
}

/** The checked half-height chord supplies the common base of two adjacent trapezoids. */
function appendStrip(
  g: TraceBoundaryBuilder,
  ring: readonly [string, string, string, string, string, string],
  base: string,
  [b, bTop]: LineRef,
  upper: LineRef,
  lower: LineRef,
  first: Division,
  second: Division,
): void {
  const [d, e] = lower;
  const { point: p, a: c, b: cTop } = first;
  const { point: q, a: f, b: fTop } = second;
  const axis: LineRef = [c, f];
  const middle: LineRef = [p, q];
  const rise: LineRef = [b, bTop];
  const offset: LineRef = [b, d];
  const height: LineRef = [d, bTop];
  g.s.add({ kind: 'regular.hexagon-diameter', cycle: ring, diameter: axis, side: lower }, [
    { kind: 'regular-polygon', cycle: ring },
    lengthDemand(...lower),
  ]);
  g.s.add({ kind: 'parallel.midpoint-transfer', a: c, b: cTop, p: f, q: fTop, h: p, m: q }, [equal([c, cTop], [f, fTop]), first, second]);
  g.s.add({ kind: 'metric.equal-segment', first: metricLine(...axis), second: metricLine(...middle) }, [
    equal(middle, axis),
    lengthDemand(...axis),
  ]);
  g.transitive(middle, axis, upper);
  g.transitive(middle, upper, lower);

  g.online(d, lower);
  g.online(bTop, upper);
  g.contain(lower, base);
  g.s.add({ kind: 'projection.foot-line', point: b, line: metricLine(...lower), foot: d }, [on(d, lower), orthogonalDemand(offset, lower)]);
  g.s.add({ kind: 'perpendicular.three', point: bTop, projection: b, foot: d, plane: base, line: lower }, [
    { kind: 'foot-plane', point: bTop, foot: b, plane: base },
    member(b, base),
    contained(lower, base),
    { kind: 'foot-line', point: b, foot: d, line: lower },
  ]);
  g.s.add({ kind: 'metric.pythagoras', at: b, a: d, b: bTop }, [
    orthogonalDemand(offset, rise),
    lengthDemand(...offset),
    lengthDemand(...rise),
  ]);

  const [aTop] = upper;
  const cycle = [aTop, bTop, p, d, e, q];
  const parts = [
    [p, d, e, q],
    [q, aTop, bTop, p],
  ] as const;
  const polygon = { kind: 'convex-polygon' as const, cycle };
  g.s.add({ kind: 'section.polygon-partition', cycle, parts }, [polygon]);
  g.s.add({ kind: 'section.area-trapezoid-strip', cycle, parts, bases: [lower, middle, upper], transversal: height }, [
    polygon,
    { kind: 'polygon-partition', cycle, parts },
    parallel(lower, middle),
    parallel(middle, upper),
    on(d, lower),
    on(bTop, upper),
    orthogonalDemand(height, lower),
    ...[lower, middle, upper, height].map(([a, b]) => lengthDemand(a, b)),
  ]);
}
