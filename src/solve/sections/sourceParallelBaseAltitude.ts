/** Measure the separation of two traces using a right triangle in one of their supporting faces. */
import { RAD_ONE, RAD_ZERO, radAsRat, radEq, radSign, radSub, type Rad } from '../../math/rad';
import { canonicalLine, factKey } from '../claim/identity';
import { holds } from '../claim/truth';
import type { Cycle, LineRef, Square } from '../claim/types';
import { lengthDemand } from '../planning/metricDemands';
import { figureStructure } from '../planning/structure/figureStructure';
import { sameLine } from '../rules/pilotIncidence';
import { nativeParallelFacts } from './sourceNativeDirectionClosure';
import { contained, equal, member, nc, on, parallel, type Division, type TraceBoundaryBuilder } from './traceBoundaryBuilder';

const orthogonal = (first: LineRef, second: LineRef) => ({ kind: 'orthogonal-directions' as const, first, second });
const normal = (line: LineRef, plane: string) => ({ kind: 'line-perp-plane' as const, line, plane });
const interior = (t: Rad) => radSign(t) > 0 && radSign(radSub(RAD_ONE, t)) > 0;

function edgeShare(g: TraceBoundaryBuilder, point: string, edge: LineRef): Rad | null {
  if (point === edge[0]) return RAD_ZERO;
  if (point === edge[1]) return RAD_ONE;
  const share = g.shares.get(point);
  if (!share || !sameLine([share.a, share.b], edge)) return null;
  const { t } = g.share(point, ...edge);
  return interior(t) ? t : null;
}

type ProjectedVertex = { point: string; lateral: LineRef; share: Rad; division?: Division };

function projectedVertex(
  g: TraceBoundaryBuilder,
  vertex: string,
  edge: LineRef,
  corresponding: ReadonlyMap<string, string>,
): ProjectedVertex | null {
  const foot = corresponding.get(vertex);
  if (foot && edge.includes(foot)) return { point: vertex, lateral: [vertex, foot], share: foot === edge[0] ? RAD_ZERO : RAD_ONE };
  // A normal through an authored edge point needs just one translated division.
  // A vertex already obtained by a trace does not start another division branch.
  if (g.base.points[vertex]?.origin !== 'given') return null;
  const division = g.shares.get(vertex);
  if (!division) return null;
  const a = corresponding.get(division.a);
  const b = corresponding.get(division.b);
  if (!a || !b || !sameLine([a, b], edge) || !interior(division.t) || !radAsRat(division.t)) return null;
  return { point: vertex, lateral: [division.a, a], share: a === edge[0] ? division.t : radSub(RAD_ONE, division.t), division };
}

/** The two named points already lie on one native edge, and their positions in it are checked divisions or endpoints. */
function edgeLength(g: TraceBoundaryBuilder, edge: LineRef, first: string, second: string): void {
  if (sameLine(edge, [first, second])) return;
  const length = lengthDemand(...edge);
  const shares = [first, second].filter((point) => !edge.includes(point)).map((point) => g.share(point, ...edge));
  if (shares.length === 1) {
    const [share] = shares;
    g.s.add({ kind: 'metric.division-length', a: edge[0], b: edge[1], point: share.point }, [share, length]);
  } else {
    g.s.add({ kind: 'metric.division-pair', first, second, a: edge[0], b: edge[1] }, [...shares, length]);
  }
}

function project(g: TraceBoundaryBuilder, candidate: ProjectedVertex, edge: LineRef, plane: string): string {
  const { division, lateral, point } = candidate;
  if (!division) return lateral[1];
  const [a, b] = lateral[1] === edge[0] ? edge : [edge[1], edge[0]];
  const midpoint = radEq(division.t, radSub(RAD_ONE, division.t));
  const projection = g.s.addAux(midpoint ? { kind: 'midpoint', a, b } : { kind: 'division', a, b, t: division.t }, 'T');
  if (!g.s.construct(projection)) throw Error('A projected division requires its construction');
  const projected = g.register({ kind: 'division', point: projection, a, b, t: division.t });
  g.s.add(
    {
      kind: midpoint ? 'parallel.midpoint-transfer' : 'section.parallel-division-transfer',
      a: division.a,
      b: division.b,
      p: a,
      q: b,
      h: point,
      m: projection,
    },
    [equal([division.a, division.b], [a, b]), division, projected],
  );
  const rise: LineRef = [point, projection];
  g.s.add({ kind: 'perpendicular.parallel-normal', line: rise, normal: lateral, plane }, [parallel(rise, lateral), normal(lateral, plane)]);
  g.s.add({ kind: 'metric.equal-segment', first: canonicalLine(lateral), second: canonicalLine(rise) }, [
    equal(rise, lateral),
    lengthDemand(...lateral),
  ]);
  return projection;
}

function proveAltitude(
  g: TraceBoundaryBuilder,
  cycle: Square,
  firstLeg: LineRef,
  secondLeg: LineRef,
  plane: string,
  oppositePlane: string,
  candidate: ProjectedVertex,
): void {
  const [a, b] = cycle;
  const first = g.contain([a, b], plane);
  const second = g.contain([cycle[2], cycle[3]], oppositePlane);
  const bases = [first, second] as const;
  const cutting = g.question.plane;
  g.contain(first, cutting);
  g.contain(second, cutting);
  g.s.add({ kind: 'position.parallel-plane-traces', first, second, firstPlane: plane, secondPlane: oppositePlane, cutting }, [
    contained(first, plane),
    contained(second, oppositePlane),
    contained(first, cutting),
    contained(second, cutting),
  ]);

  const vertex = candidate.point;
  const projection = project(g, candidate, firstLeg, plane);
  g.inPlane(projection, plane);
  g.online(projection, firstLeg);
  const rise: LineRef = [vertex, projection];
  const foot = g.s.addAux({ kind: 'foot-line', point: projection, line: first }, 'H');
  if (!g.s.construct(foot)) throw Error('An altitude requires its foot construction');
  const offset: LineRef = [projection, foot];
  const planarFoot = { kind: 'foot-line' as const, point: projection, line: first, foot };
  g.s.add({ kind: 'projection.foot-plane', point: vertex, foot: projection, plane }, [member(projection, plane), normal(rise, plane)]);
  g.s.add({ kind: 'incidence.point-on-contained-line', point: foot, line: first, plane }, [on(foot, first), contained(first, plane)]);
  g.s.add({ kind: 'incidence.line-in-plane', line: offset, plane }, [member(projection, plane), member(foot, plane)]);
  g.s.add({ kind: 'perpendicular.plane-direction', normal: rise, line: offset, plane }, [normal(rise, plane), contained(offset, plane)]);
  g.s.add({ kind: 'perpendicular.three', point: vertex, projection, foot, plane, line: first }, [
    { kind: 'foot-plane', point: vertex, foot: projection, plane },
    member(projection, plane),
    contained(first, plane),
    planarFoot,
  ]);

  const right = firstLeg[0];
  const rightTriangle = [right, a, b] as const;
  const aSide: LineRef = [right, a];
  const bSide: LineRef = [right, b];
  const cornerAngle = orthogonal(firstLeg, secondLeg);
  const proofOfFirst = sameLine(firstLeg, aSide) ? cornerAngle : orthogonal(aSide, secondLeg);
  if (!sameLine(firstLeg, aSide)) {
    g.subparallel(aSide, firstLeg);
    g.s.add({ kind: 'parallel.perpendicular-transfer', first: firstLeg, second: aSide, normal: secondLeg }, [
      parallel(firstLeg, aSide),
      cornerAngle,
    ]);
  }
  if (!sameLine(secondLeg, bSide)) {
    g.subparallel(bSide, secondLeg);
    g.s.add({ kind: 'parallel.perpendicular-transfer', first: secondLeg, second: bSide, normal: aSide }, [
      parallel(secondLeg, bSide),
      proofOfFirst,
    ]);
  }
  edgeLength(g, firstLeg, right, a);
  edgeLength(g, secondLeg, right, b);
  edgeLength(g, firstLeg, projection, a);
  g.noncollinearTriangle(rightTriangle);
  g.s.add({ kind: 'metric.pythagoras', at: right, a, b }, [lengthDemand(right, a), lengthDemand(right, b), orthogonal(aSide, bSide)]);
  const legCarrier = sameLine(firstLeg, aSide) ? undefined : firstLeg;
  g.s.add({ kind: 'metric.right-triangle-offset-altitude', point: projection, a, b, right, foot, ...(legCarrier ? { legCarrier } : {}) }, [
    nc(rightTriangle),
    on(projection, firstLeg),
    ...(legCarrier ? [on(a, firstLeg)] : []),
    orthogonal(aSide, bSide),
    planarFoot,
    lengthDemand(projection, a),
    lengthDemand(right, b),
    lengthDemand(a, b),
  ]);
  g.s.add({ kind: 'metric.pythagoras', at: projection, a: vertex, b: foot }, [
    orthogonal(rise, offset),
    lengthDemand(...rise),
    lengthDemand(...offset),
  ]);
  g.s.add({ kind: 'section.area-parallel-bases', cycle, bases, vertex, foot }, [
    { kind: 'convex-polygon', cycle },
    parallel(first, second),
    on(foot, first),
    orthogonal([vertex, foot], first),
    lengthDemand(...first),
    lengthDemand(...second),
    lengthDemand(vertex, foot),
  ]);
}

/** Offer one altitude only when the two traces and a complete native right-triangle frame are already located. */
export function extendParallelBaseAltitude(g: TraceBoundaryBuilder, cycle: Cycle, available: number): void {
  if (cycle.length !== 4 || available < 1) return;
  const { normals } = figureStructure(g.base.figure);
  if (normals.length < 4) return;
  let facts: Set<string> | undefined;
  const onFace = (point: string, face: Cycle) => {
    const division = g.shares.get(point);
    return face.includes(point) || (!!division && face.includes(division.a) && face.includes(division.b));
  };

  for (let at = 0; at < 4; at++) {
    const order: Square = [cycle[at], cycle[(at + 1) % 4], cycle[(at + 2) % 4], cycle[(at + 3) % 4]];
    const [start, end, next, last] = order;
    if (!holds(g.s.snapshot, { kind: 'parallel-directions', first: [start, end], second: [next, last] })) continue;
    for (const face of g.native) {
      if (face.length !== 4 || !onFace(start, face) || !onFace(end, face)) continue;
      const corresponding = new Map<string, string>();
      for (const { line, foot, ring } of normals) {
        if (foot === 'centre' || ring.length !== 4 || !ring.every((point) => face.includes(point))) continue;
        corresponding.set(
          line.find((point) => point !== foot)!,
          foot,
        );
      }
      if (corresponding.size !== 4) continue;
      const opposite = g.native.find((other) => other.length === 4 && other.every((point) => corresponding.has(point)));
      if (!opposite || !onFace(next, opposite) || !onFace(last, opposite)) continue;
      const plane = g.facePlane(face);
      facts ??= new Set(nativeParallelFacts(g).map(factKey));
      for (let i = 0; i < 4; i++) {
        const right = face[i];
        const legs: [LineRef, LineRef] = [
          [right, face[(i + 1) % 4]],
          [right, face[(i + 3) % 4]],
        ];
        if (!facts.has(factKey(orthogonal(...legs)))) continue;
        for (const [firstLeg, secondLeg] of [legs, [legs[1], legs[0]]] as const) {
          const aShare = edgeShare(g, start, firstLeg);
          const bShare = edgeShare(g, end, secondLeg);
          if (!aShare || !bShare || radEq(aShare, RAD_ZERO) || radEq(bShare, RAD_ZERO)) continue;
          for (const vertex of [next, last]) {
            const candidate = projectedVertex(g, vertex, firstLeg, corresponding);
            if (!candidate || radEq(candidate.share, aShare) || radEq(candidate.share, RAD_ZERO)) continue;
            if (!facts.has(factKey(normal(candidate.lateral, plane)))) continue;
            if (candidate.division) {
              const { a, b } = candidate.division;
              const witness = {
                kind: 'equal-directed-segments' as const,
                first: [a, b] as LineRef,
                second: [corresponding.get(a)!, corresponding.get(b)!] as LineRef,
              };
              if (available < 2 || !facts.has(factKey(witness))) continue;
            }
            proveAltitude(g, order, firstLeg, secondLeg, plane, g.facePlane(opposite), candidate);
            return;
          }
        }
      }
    }
  }
}
