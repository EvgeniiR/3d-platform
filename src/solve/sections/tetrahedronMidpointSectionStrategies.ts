import { figureCapabilities } from '../rules/figureCapabilities';
/** Four face midlines close the retained regular-tetrahedron midpoint cut. */
import { RAD_ONE, radDiv, radFromInt } from '../../math/rad';
import { immutable } from '../claim/identity';
import type { LineRef, Square } from '../claim/types';
import { lengthDemand as length, metricLine as line, orthogonalDemand as orthogonal } from '../planning/metricDemands';
import { SECTION_AUTHORITY, sectionCapability } from '../rules/sectionSources';
import { TraceBoundaryBuilder, contained, direction, member, nc, on, parallel } from './traceBoundaryBuilder';
import type { SectionPlanner } from './types';
const HALF = radDiv(RAD_ONE, radFromInt(2))!;
const tetrahedronMidpointSection = (
  { base, context, question, route }: Parameters<SectionPlanner>[0],
  boundaryOnly: boolean,
): ReturnType<SectionPlanner> => {
  const cap = sectionCapability(base);
  if (
    cap?.family !== 'midpoint-section' ||
    cap.orbit !== 'tetrahedron-midpoint-square' ||
    figureCapabilities(base.figure)?.kind !== 'regular-tetrahedron' ||
    (!boundaryOnly && question.kind !== 'section') ||
    base.section?.kind !== question.kind ||
    base.section.plane !== question.plane ||
    route ||
    !SECTION_AUTHORITY.validate(base) ||
    !['synthetic', 'traces'].includes(context.method)
  )
    return [];
  const b = new TraceBoundaryBuilder(base, question),
    s = b.s,
    { A, B, C, D, M, N, K } = cap.roles;
  const L = s.addAux({ kind: 'midpoint', a: B, b: D }, 'L');
  if (!s.construct(L)) return [];
  b.register({ kind: 'division', point: L, a: B, b: D, t: HALF });
  b.goals.push({ point: L, edge: [B, D] });
  const midline = (apex: string, first: LineRef, second: LineRef) => {
    b.noncollinearTriangle([apex, ...first]);
    s.add({ kind: 'section.thales-converse', apex, first, second }, [nc([apex, ...first]), ...second.map((p) => b.shares.get(p)!)]);
  };
  midline(A, [B, C], [M, N]);
  midline(C, [A, D], [N, K]);
  midline(D, [C, B], [K, L]);
  midline(B, [A, D], [M, L]);
  b.inDirection([N, K], question.plane);
  b.transferDirection([A, D], [N, K], question.plane);
  s.add({ kind: 'section.parallel-membership', point: L, through: M, direction: [A, D], plane: question.plane }, [
    member(M, question.plane),
    parallel([M, L], [A, D]),
    direction([A, D], question.plane),
  ]);
  b.online(L, [B, D]);
  const corner = b.finish('section.tetrahedron-midpoint-square.corners', [M, N, K, L]);
  if (boundaryOnly) return [corner];
  const cycle = corner.cycle as Square;
  b.transitive([M, N], [B, C], [K, L]);
  b.transitive([N, K], [A, D], [M, L]);
  s.add({ kind: 'section.parallelogram', cycle }, [{ kind: 'convex-polygon', cycle }, parallel([M, N], [K, L]), parallel([N, K], [M, L])]);
  for (const edge of [
    [A, B],
    [A, C],
    [A, D],
    [B, C],
    [B, D],
    [C, D],
  ] as const)
    if (!s.ensureLength(...edge)) return [];
  for (const [first, second] of [
    [
      [M, N],
      [B, C],
    ],
    [
      [N, K],
      [A, D],
    ],
    [
      [K, L],
      [C, B],
    ],
    [
      [M, L],
      [A, D],
    ],
  ] as const)
    s.add({ kind: 'section.scale-length', first, second }, [{ kind: 'directed-scale', first, second, scale: HALF }, length(...second)]);
  const E = s.addAux({ kind: 'midpoint', a: B, b: C }, 'E');
  if (!s.construct(E)) return [];
  for (const vertex of [A, D])
    s.add({ kind: 'metric.isosceles-altitude', vertex, a: B, b: C, midpoint: E }, [
      s.division(E)!,
      length(vertex, B),
      length(vertex, C),
      length(B, C),
    ]);
  const plane = s.carrier([A, D, E]),
    ae = line(A, E),
    de = line(D, E),
    bc = line(B, C),
    ad = line(A, D);
  for (const carrier of [ae, de, ad]) {
    if (!s.contained(carrier, plane)) return [];
  }
  for (const carrier of [ae, de]) if (!s.membership(E, { kind: 'line', line: carrier })) return [];
  s.add({ kind: 'perpendicular.two-directions', line: bc, first: ae, second: de, plane, intersection: E }, [
    orthogonal(bc, ae),
    orthogonal(bc, de),
    contained(ae, plane),
    contained(de, plane),
    on(E, ae),
    on(E, de),
  ]);
  s.add({ kind: 'perpendicular.plane-direction', normal: bc, line: ad, plane }, [
    { kind: 'line-perp-plane', line: bc, plane },
    contained(ad, plane),
  ]);
  s.add({ kind: 'parallel.perpendicular-transfer', first: bc, second: line(M, N), normal: ad }, [parallel([M, N], bc), orthogonal(bc, ad)]);
  s.add({ kind: 'parallel.perpendicular-transfer', first: ad, second: line(N, K), normal: line(M, N) }, [
    parallel([N, K], ad),
    orthogonal(ad, [M, N]),
  ]);
  s.add({ kind: 'section.shape', cycle, property: 'rectangle' }, [
    { kind: 'convex-polygon', cycle },
    { kind: 'shape', cycle, property: 'parallelogram' },
    orthogonal([M, N], [N, K]),
  ]);
  s.add({ kind: 'section.area-rectangle', cycle }, [
    { kind: 'shape', cycle, property: 'rectangle' },
    length(cycle[0], cycle[1]),
    length(cycle[1], cycle[2]),
  ]);
  s.add({ kind: 'section.area-goal', plane: question.plane, cycle }, [
    { kind: 'section-boundary', plane: question.plane, cycle },
    { kind: 'polygon-area-sq', cycle },
  ]);
  return [
    immutable({
      ...corner,
      id: 'section.tetrahedron-midpoint-square.area',
      planes: s.planes,
      auxiliaries: s.auxiliaries,
      demands: s.demands,
      ruleIds: [...new Set(s.demands.map((d) => d.binding.kind))],
    }),
  ];
};
export const tetrahedronMidpointSectionCorners: SectionPlanner = (input) => tetrahedronMidpointSection(input, true);
export const tetrahedronMidpointSectionAreaPlanner: SectionPlanner = (input) => tetrahedronMidpointSection(input, false);
