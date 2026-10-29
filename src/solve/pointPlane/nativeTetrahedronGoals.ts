/** Existing native centre constructions propose axes; all centre, regularity and metric ports stay OPEN. */
import { parseExact } from '../../math/parse';
import { canonicalLine } from '../claim/identity';
import { holds } from '../claim/truth';
import type { ClaimPattern, ProofSnapshot } from '../claim/types';
import { tetrahedronRegularityPremises } from '../rules/figureCapabilities';
import { structuralIndex } from '../planning/structure';
import type { TechniqueProposal } from '../planning/techniques/types';
import { length, member, orthogonal } from '../planning/techniques/distanceSchemes';

export function nativeTetrahedronGoals(snapshot: ProofSnapshot, target: string, plane: string, limit: number) {
  const index = structuralIndex(snapshot),
    rows: TechniqueProposal['rows'][number][] = [];
  const declaredTargets: ClaimPattern[] = [];
  const vertices = [...new Set(index.structure.faces.flat())];
  if (vertices.length !== 4 || index.structure.faces.some((face) => face.length !== 3) || index.structure.normals.length)
    return {
      rows,
      declaredTargets,
      generation: { id: 'native-tetrahedron-goals', examined: 0, generated: 0, capHit: false, limits: { work: limit }, reasons: {} },
    };
  let examined = 0,
    capHit = false;
  const spend = () => (examined < limit ? (++examined, true) : ((capHit = true), false));
  const add = (
    target: ClaimPattern,
    binding: TechniqueProposal['rows'][number]['obligation']['binding'],
    premises: readonly ClaimPattern[],
  ) => rows.push({ target, obligation: { binding, premises, conditions: [] } });
  const division = (point: string): Extract<ClaimPattern, { kind: 'division' }> | null => {
    const d = snapshot.points[point]?.definition;
    return d?.kind === 'midpoint' || d?.kind === 'division'
      ? { kind: 'division', point, a: d.a, b: d.b, t: d.kind === 'midpoint' ? parseExact('1/2') : d.t }
      : null;
  };
  for (const ring of index.structure.rings) {
    if (!ring.regular || ![3, 4, 6].includes(ring.cycle.length)) continue;
    const cycle = ring.cycle,
      regular: ClaimPattern = { kind: 'regular-polygon', cycle };
    for (const centre of Object.keys(snapshot.points)) {
      if (!spend()) break;
      const d = division(centre);
      if (!d || !holds(snapshot, { kind: 'polygon-centre', point: centre, cycle })) continue;
      const claim: ClaimPattern = { kind: 'polygon-centre', point: centre, cycle };
      if (cycle.length === 3) {
        for (const medianMidpoint of [d.a, d.b]) {
          const median = division(medianMidpoint);
          if (!median || ![median.a, median.b].every((p) => cycle.includes(p))) continue;
          add(claim, { kind: 'regular.centre', cycle, centre, medianMidpoint }, [regular, median, d]);
        }
      } else add(claim, { kind: 'regular.centre', cycle, centre }, [regular, d]);
      const radialVertices = cycle.length === 3 ? [cycle.find((p) => p === d.a || p === d.b)!] : cycle;
      for (const vertex of radialVertices)
        add(length(centre, vertex), { kind: 'regular.radius', cycle, centre, vertex }, [regular, claim, length(cycle[0], cycle[1])]);
      for (const apex of index.structure.faces.flat().filter((p, at, a) => !cycle.includes(p) && a.indexOf(p) === at)) {
        if (!spend()) break;
        const n = canonicalLine([apex, centre]),
          height = length(apex, centre);
        for (const base of Object.keys(snapshot.planes)) {
          if (!spend()) break;
          if (!cycle.every((point) => holds(snapshot, { kind: 'in-plane', point, plane: base }))) continue;
          const normal: ClaimPattern = { kind: 'line-perp-plane', line: n, plane: base };
          add(normal, { kind: 'pyramid.height-direction', apex, centre, base }, [claim, ...tetrahedronRegularityPremises(snapshot)]);
          declaredTargets.push(height, normal, ...radialVertices.map((vertex) => length(centre, vertex)));
          for (const vertex of radialVertices) {
            const radius = canonicalLine([centre, vertex]);
            add(orthogonal(n, radius), { kind: 'perpendicular.plane-direction', normal: n, line: radius, plane: base }, [
              normal,
              { kind: 'line-in-plane', line: radius, plane: base },
            ]);
            add(height, { kind: 'metric.pythagoras-leg', at: centre, a: vertex, b: apex }, [
              orthogonal(radius, n),
              length(...radius),
              length(vertex, apex),
            ]);
          }
          if (apex === target && base === plane)
            add({ kind: 'distance-sq', point: target, plane }, { kind: 'distance.perpendicular', point: target, foot: centre, plane }, [
              member(centre, plane),
              normal,
              height,
            ]);
        }
      }
    }
  }
  return {
    rows,
    declaredTargets,
    generation: { id: 'native-tetrahedron-goals', examined, generated: rows.length, capHit, limits: { work: limit }, reasons: {} },
  };
}
