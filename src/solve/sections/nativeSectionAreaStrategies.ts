/** Complete bounded area tails over the already proposed native boundary. */
import { factKey, immutable, stableKey } from '../claim/identity';
import type { Cycle, LineRef, ProofContext, ProofSnapshot, Square, Triple } from '../claim/types';
import type { ClaimDemand } from '../planning/demandTypes';
import { MetricSpine, lengthDemand as length, metricLine as line, orthogonalDemand as orthogonal } from '../planning/metricDemands';
import { appendIsoscelesBaseAltitudeArea, isoscelesApex } from '../planning/isoscelesArea';
import { appendNativeTriangleArea } from '../measures/recipes';
import { SECTION_AUTHORITY, sectionCapability } from '../rules/sectionSources';
import type { SectionPlanRecipe } from './types';
import { appendNativeRectangleMetrics, appendNativeTriangleMetrics } from './nativeSectionMetrics';

const sameCycle = (a: Cycle, b: Cycle) => factKey({ kind: 'convex-polygon', cycle: a }) === factKey({ kind: 'convex-polygon', cycle: b });
const convex = (cycle: Cycle): ClaimDemand => ({ kind: 'convex-polygon', cycle });
const on = (point: string, carrier: LineRef): ClaimDemand => ({ kind: 'on-line', point, line: carrier });
const contained = (carrier: LineRef, plane: string): ClaimDemand => ({ kind: 'line-in-plane', line: carrier, plane });
const normal = (carrier: LineRef, plane: string): ClaimDemand => ({ kind: 'line-perp-plane', line: carrier, plane });

function axialArea(s: MetricSpine, triangle: Triple): boolean {
  const f = s.base.figure;
  if (f?.kind !== 'regular-pyramid' || f.base.length !== 12 || !triangle.includes(f.apex)) return false;
  const [a, b] = triangle.filter((p) => p !== f.apex),
    diameter = line(a, b);
  s.addAux({ kind: 'midpoint', a, b }, 'O');
  const centre = s.centre(f.base),
    height = line(f.apex, centre);
  if (!s.ensureLength(a, b) || !s.membership(centre, { kind: 'line', line: diameter }) || !s.contained(diameter, f.basePlane)) return false;
  const centreFact: ClaimDemand = { kind: 'polygon-centre', point: centre, cycle: f.base };
  s.add({ kind: 'pyramid.stated-height', apex: f.apex, centre, base: f.basePlane }, [centreFact]);
  s.add({ kind: 'pyramid.height-direction', apex: f.apex, centre, base: f.basePlane }, [centreFact]);
  s.add({ kind: 'perpendicular.plane-direction', normal: height, line: diameter, plane: f.basePlane }, [
    normal(height, f.basePlane),
    contained(diameter, f.basePlane),
  ]);
  s.add({ kind: 'area.base-altitude', triangle, vertex: f.apex, foot: centre }, [
    on(centre, diameter),
    orthogonal(height, diameter),
    length(a, b),
    length(f.apex, centre),
  ]);
  return true;
}

export function extendNativeSectionAreaRecipes(
  base: ProofSnapshot,
  context: ProofContext,
  corner: SectionPlanRecipe,
  openMetricAreaCycles: readonly Cycle[] = [],
): readonly SectionPlanRecipe[] {
  const cap = sectionCapability(base);
  if (
    cap?.family !== 'native-section' ||
    !SECTION_AUTHORITY.validate(base) ||
    !['synthetic', 'traces'].includes(context.method) ||
    corner.route ||
    corner.question.kind !== 'section' ||
    base.section?.kind !== 'section' ||
    corner.question.plane !== base.section.plane ||
    !sameCycle(cap.cycle, corner.cycle) ||
    corner.goalCorners.length ||
    Object.keys(corner.auxiliaries).length
  )
    return [];
  // Ordinary enrolled corner consumers keep their boundary producer and open triangle goals.
  // Native program/continuation consumers still request the closed compatibility language explicitly.
  if (cap.orbit === 'box-corner-triangle' && openMetricAreaCycles.some((cycle) => sameCycle(cycle, corner.cycle))) return [];
  for (const [id, record] of Object.entries(base.planes))
    if (corner.planes[id] && stableKey(corner.planes[id]) !== stableKey(record)) return [];
  const s = new MetricSpine(base);
  Object.assign(s.planes, corner.planes);
  const cycle = corner.cycle;
  if (cycle.length === 3) {
    const triangle: Triple = [cycle[0], cycle[1], cycle[2]];
    if (cap.orbit === 'box-edge-point-triangle') {
      if (!appendNativeTriangleMetrics(s, triangle)) return [];
      const apex = isoscelesApex(s, triangle);
      // The median of an isosceles triangle is its altitude: Heron is the last resort for the other triangles.
      if (!apex || !appendIsoscelesBaseAltitudeArea(s, triangle, apex))
        for (const kind of ['area.equilateral', 'area.heron'] as const)
          s.add(
            { kind, triangle },
            triangle.map((p, at) => length(p, triangle[(at + 1) % 3])),
          );
    } else if (!(cap.orbit === 'pyramid12-axial-triangle' ? axialArea(s, triangle) : appendNativeTriangleArea(s, triangle, 'sides')))
      return [];
    s.add({ kind: 'section.area-fan', cycle, triangles: [triangle] }, [convex(cycle), { kind: 'triangle-area-sq', triangle }]);
  } else if (cycle.length === 4) {
    const square: Square = [cycle[0], cycle[1], cycle[2], cycle[3]];
    if (
      !appendNativeRectangleMetrics(s, square, (r) => {
        s.add({ kind: 'section.area-rectangle', cycle: r }, [
          base.figure?.kind === 'regular-octahedron' ? { kind: 'square', cycle: r } : { kind: 'shape', cycle: r, property: 'rectangle' },
          length(r[0], r[1]),
          length(r[1], r[2]),
        ]);
      })
    )
      return [];
  } else return [];
  s.add({ kind: 'section.area-goal', plane: corner.question.plane, cycle }, [
    { kind: 'section-boundary', plane: corner.question.plane, cycle },
    { kind: 'polygon-area-sq', cycle },
  ]);
  const tail = s.demands.slice();
  s.demands.length = 0;
  for (const d of [...corner.demands, ...tail]) s.add(d.binding, d.facts);
  if (Object.keys(s.auxiliaries).length > 3 || s.demands.length > 160) return [];
  return [
    immutable({
      ...corner,
      id: `${corner.id}.area`,
      planes: s.planes,
      auxiliaries: s.auxiliaries,
      demands: s.demands,
      ruleIds: [...new Set(s.demands.map((d) => d.binding.kind))],
    }),
  ];
}
