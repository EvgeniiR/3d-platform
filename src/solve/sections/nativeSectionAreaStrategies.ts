/** Complete bounded area tails over the already proposed native boundary. */
import { factKey, immutable, stableKey } from '../claim/identity';
import type { Cycle, LineRef, ProofContext, ProofSnapshot, Square, Triple } from '../claim/types';
import type { ClaimDemand } from '../planning/demandTypes';
import { MetricSpine, lengthDemand as length, metricLine as line, orthogonalDemand as orthogonal } from '../planning/metricDemands';
import { appendNativeTriangleArea } from '../measures/recipes';
import { SECTION_AUTHORITY, sectionCapability } from '../rules/sectionSources';
import type { SectionPlanRecipe } from './types';

const sameCycle = (a: Cycle, b: Cycle) => factKey({ kind: 'convex-polygon', cycle: a }) === factKey({ kind: 'convex-polygon', cycle: b });
const convex = (cycle: Cycle): ClaimDemand => ({ kind: 'convex-polygon', cycle });
const on = (point: string, carrier: LineRef): ClaimDemand => ({ kind: 'on-line', point, line: carrier });
const contained = (carrier: LineRef, plane: string): ClaimDemand => ({ kind: 'line-in-plane', line: carrier, plane });
const normal = (carrier: LineRef, plane: string): ClaimDemand => ({ kind: 'line-perp-plane', line: carrier, plane });

/** A hexagonal short diagonal is an altitude at an existing vertex. A diameter is
 * the hypotenuse with that altitude and one side; neither route builds a centre. */
function hexagonChord(s: MetricSpine, cycle: Cycle, a: string, b: string): boolean {
  const i = cycle.indexOf(a),
    j = cycle.indexOf(b),
    distance = Math.min((j - i + 6) % 6, (i - j + 6) % 6);
  if (cycle.length !== 6 || i < 0 || j < 0 || !distance) return false;
  if (distance === 1) return s.ensureLength(a, b);
  const short = (foot: string, vertex: string) => {
    const at = cycle.findIndex(
      (p, k) =>
        ((cycle.indexOf(vertex) - k + 6) % 6 === 4 && p === foot) ||
        ((cycle.indexOf(vertex) - k + 6) % 6 === 3 && cycle[(k + 1) % 6] === foot),
    );
    if (at < 0) return false;
    const side = line(cycle[at], cycle[(at + 1) % 6]);
    if (!s.ensureLength(...side) || !s.membership(foot, { kind: 'line', line: side })) return false;
    s.add({ kind: 'regular.side-altitude', cycle, vertex, side, foot }, [
      { kind: 'regular-polygon', cycle },
      length(...side),
      on(foot, side),
    ]);
    return true;
  };
  if (distance === 2) return short(a, b);
  const at = cycle[(i + 2) % 6];
  if (!short(at, a) || !s.ensureLength(at, b)) return false;
  for (const [first, second] of [
    [a, b],
    [b, a],
  ])
    s.add({ kind: 'metric.pythagoras', at, a: first, b: second }, [orthogonal(line(at, a), line(at, b)), length(at, a), length(at, b)]);
  return true;
}

function rectangle(s: MetricSpine, cycle: Square): boolean {
  const f = s.base.figure;
  if (!f) return false;
  if (f.kind === 'regular-octahedron') {
    const [a, b, c, d] = f.equator,
      [north, south] = f.poles;
    const square = [f.equator, [north, a, south, c], [north, b, south, d]].find((candidate) => sameCycle(candidate, cycle)) as
      Square | undefined;
    if (!square || !s.ensureLength(square[0], square[1]) || !s.ensureLength(square[1], square[2])) return false;
    s.add({ kind: 'section.area-rectangle', cycle: square }, [
      { kind: 'square', cycle: square },
      length(square[0], square[1]),
      length(square[1], square[2]),
    ]);
    return true;
  }
  // At most the eight equivalent rectangle orientations, matching the original
  // directed equality proposer. No coordinate classification or inferred value.
  for (const direction of [cycle, [...cycle].reverse()])
    for (let start = 0; start < 4; start++) {
      const r = [...direction.slice(start), ...direction.slice(0, start)] as unknown as Square;
      const [a, b, c, d] = r;
      s.add({ kind: 'section.parallelogram', cycle: r }, [{ kind: 'equal-directed-segments', first: [a, b], second: [d, c] }]);
      if (!s.orthogonal(line(a, b), line(a, d))) continue;
      for (const [x, y] of [
        [a, b],
        [b, c],
      ]) {
        const ring = f.kind === 'regular-prism' ? [f.bottom, f.top].find((ring) => ring.includes(x) && ring.includes(y)) : undefined;
        if (!(ring ? hexagonChord(s, ring, x, y) : s.ensureLength(x, y))) return false;
      }
      s.add({ kind: 'section.shape', cycle: r, property: 'rectangle' }, [
        convex(r),
        { kind: 'shape', cycle: r, property: 'parallelogram' },
        orthogonal(line(a, b), line(a, d)),
      ]);
      s.add({ kind: 'section.area-rectangle', cycle: r }, [{ kind: 'shape', cycle: r, property: 'rectangle' }, length(a, b), length(b, c)]);
    }
  return true;
}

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
  for (const [id, record] of Object.entries(base.planes))
    if (corner.planes[id] && stableKey(corner.planes[id]) !== stableKey(record)) return [];
  const s = new MetricSpine(base);
  Object.assign(s.planes, corner.planes);
  const cycle = corner.cycle;
  if (cycle.length === 3) {
    const triangle: Triple = [cycle[0], cycle[1], cycle[2]];
    if (!(cap.orbit === 'pyramid12-axial-triangle' ? axialArea(s, triangle) : appendNativeTriangleArea(s, triangle, 'sides'))) return [];
    s.add({ kind: 'section.area-fan', cycle, triangles: [triangle] }, [convex(cycle), { kind: 'triangle-area-sq', triangle }]);
  } else if (cycle.length === 4) {
    if (!rectangle(s, [cycle[0], cycle[1], cycle[2], cycle[3]])) return [];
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
