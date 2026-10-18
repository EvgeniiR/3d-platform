/** School metric and positive shape requests shared by classification and area goals. */
import { appendStructuralPolygonAngles } from './polygonAngleDemands';
import type { Cycle, LineRef, SectionKindValue, SectionShapeProperty } from '../claim/types';
import type { ClaimDemand } from './demandTypes';
import { MetricSpine, lengthDemand as length, orthogonalDemand as orthogonal } from './metricDemands';
import { appendNativeDirectedEquality, appendParallelDirections, parallelDemand } from './schoolConstructions';
const convex = (cycle: Cycle): ClaimDemand => ({ kind: 'convex-polygon', cycle });
const shape = (cycle: Cycle, property: SectionShapeProperty): ClaimDemand => ({ kind: 'shape', cycle, property });
const sides = (cycle: Cycle): LineRef[] => cycle.map((p, i) => [p, cycle[(i + 1) % cycle.length]]);
function orientations(cycle: Cycle): Cycle[] {
  return [cycle, [...cycle].reverse()].flatMap((order) => order.map((_, start) => [...order.slice(start), ...order.slice(0, start)]));
}

/** All side and short-diagonal metrics supply both positive shape tests and their strict exclusions. */
export function appendPolygonShapeDemands(s: MetricSpine, cycle: Cycle, value?: SectionKindValue): ClaimDemand[] {
  const edge = sides(cycle),
    facts: ClaimDemand[] = [];
  for (const segment of edge) {
    s.ensureLength(...segment);
    facts.push(length(...segment));
  }
  if (value === 'regular-polygon') {
    const angles = appendStructuralPolygonAngles(s, cycle);
    if (angles) return [...facts, ...angles];
  }
  for (let i = 0; i < cycle.length; i++) {
    const diagonal: LineRef = [cycle[i], cycle[(i + 2) % cycle.length]];
    s.ensureLength(...diagonal);
    facts.push(length(...diagonal));
  }
  if (cycle.length === 3) {
    for (const property of ['equilateral-triangle', 'isosceles-triangle'] as const) {
      for (const order of orientations(cycle)) s.add({ kind: 'section.shape', cycle: order, property }, [convex(cycle), ...facts]);
      facts.push(shape(cycle, property));
    }
  }
  if (cycle.length === 4) {
    const directPairs: boolean[] = [];
    for (let pair = 0; pair < 2; pair++) {
      directPairs.push(appendParallelDirections(s, edge[pair], edge[pair + 2]));
      facts.push(parallelDemand(edge[pair], edge[pair + 2]));
    }
    // When both parallel pairs have independent proofs, the property-only rule
    // avoids reconstructing an equality that a native definition already emits.
    if (!directPairs.every(Boolean))
      for (const order of [cycle, [...cycle].reverse()])
        for (let start = 0; start < cycle.length; start++) {
          const r = [...order.slice(start), ...order.slice(0, start)] as unknown as readonly [string, string, string, string];
          const [a, b, c, d] = r;
          const directed = appendNativeDirectedEquality(s, [a, b], [d, c]);
          s.add({ kind: 'section.parallelogram', cycle: r }, [
            ...(directed ? [directed] : []),
            convex(r),
            { kind: 'equal-directed-segments', first: [a, b], second: [d, c] },
            parallelDemand([a, b], [c, d]),
            parallelDemand([b, c], [d, a]),
          ]);
        }
    const properties: readonly SectionShapeProperty[] = [
      'parallelogram',
      'rectangle',
      'rhombus',
      'trapezoid',
      'isosceles-trapezoid',
      'right-trapezoid',
    ];
    const propertyFacts = properties.map((property) => shape(cycle, property));
    for (const order of orientations(cycle))
      for (const property of properties)
        s.add({ kind: 'section.shape', cycle: order, property }, [convex(cycle), ...facts, ...propertyFacts]);
    facts.push(...propertyFacts);
  }
  // A true right angle can be proved either directly or by the converse of Pythagoras.
  // Non-right exclusions read the independently proved three squared lengths themselves.
  for (let i = 0; i < cycle.length; i++) {
    const at = cycle[i],
      a = cycle[(i + cycle.length - 1) % cycle.length],
      b = cycle[(i + 1) % cycle.length];
    s.orthogonal([at, a], [at, b]);
    s.add({ kind: 'metric.pythagoras-converse', at, a, b }, [length(at, a), length(at, b), length(a, b)]);
    facts.push(orthogonal([at, a], [at, b]));
  }
  if (value === 'square' && cycle.length === 4)
    facts.push({ kind: 'square', cycle: cycle as unknown as readonly [string, string, string, string] });
  if (value === 'regular-polygon') facts.push({ kind: 'regular-polygon', cycle });
  return facts;
}
