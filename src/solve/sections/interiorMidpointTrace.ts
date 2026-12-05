/** A section through one vertex of a parallelepiped can follow its traces entirely on the faces. */
import { classifyPolygon } from '../../geometry/polygonKind';
import { radEq, radFromRat } from '../../math/rad';
import { rat } from '../../math/rational';
import { canonicalLine, factKey } from '../claim/identity';
import type { Cycle, LineRef, Square, Triple } from '../claim/types';
import { lengthDemand, orthogonalDemand } from '../planning/metricDemands';
import type { SectionBoundaryInventory } from '../rules/sectionBoundaryInventory';
import { sameLine } from '../rules/pilotIncidence';
import { nativeParallelFacts, sourceParallel } from './sourceNativeDirectionClosure';
import { TraceBoundaryBuilder, contained, direction, equal, member, nc, parallel } from './traceBoundaryBuilder';
import type { SectionBoundaryInput, SectionBoundaryProposal } from './types';

const HALF = radFromRat(rat(1, 2)),
  QUARTER = radFromRat(rat(1, 4)),
  THREE_QUARTERS = radFromRat(rat(3, 4));
const onFace = (face: Cycle, points: readonly string[]) => points.every((p) => face.includes(p));

/** The reference plane contains the two midpoints and a vertex of the rear face. */
export function interiorMidpointTrace(
  { base, question }: SectionBoundaryInput,
  inventory: SectionBoundaryInventory,
): SectionBoundaryProposal | null {
  const plane = base.planes[question.plane];
  if (!plane || !('definition' in plane) || plane.definition.form !== 'parallel-plane') return null;
  if (question.kind === 'section' && base.figure?.kind !== 'box') return null;
  const { point: top, reference } = plane.definition;
  if (inventory.slots.length !== 4 || inventory.goalEdges.length !== 3 || inventory.auxiliaries < 1) return null;
  // Exact positions select a candidate for the strongest requested label. Only its theorem proof establishes the label.
  if (classifyPolygon(inventory.slots.map(({ position }) => position)).code !== 'parallelogram') return null;
  const g = new TraceBoundaryBuilder(base, question);
  const midpoint = (p: string) => {
    const d = g.shares.get(p);
    return d && radEq(d.t, HALF) ? d : undefined;
  };
  const witness = (face: Cycle, one: string, two: string) => {
    const start = face.indexOf(one);
    return [face[(start + 1) % face.length], face[(start + face.length - 1) % face.length]].find((p) => p !== two);
  };
  const facts = nativeParallelFacts(g);
  const native = new Set(facts.map(factKey));
  const sameDirection = (line: LineRef, other: LineRef) => native.has(factKey(equal(line, other)));
  const needs = (edge: LineRef) => inventory.goalEdges.some((goal) => sameLine(goal, edge));
  for (const k of reference) {
    const kd = midpoint(k);
    if (!kd || ![kd.a, kd.b].includes(top)) continue;
    const d = kd.a === top ? kd.b : kd.a;
    for (const e of reference) {
      if (e === k) continue;
      const ed = midpoint(e);
      const c = reference.find((id) => id !== k && id !== e)!;
      if (!ed || !g.native.some((f) => f.includes(c))) continue;
      const rear = g.native.find((f) => f.length === 4 && onFace(f, [d, top, c]));
      const front = g.native.find((f) => f.length === 4 && onFace(f, [ed.a, ed.b]) && !f.some((p) => rear?.includes(p)));
      if (!rear || !front) continue;
      const cTop = witness(rear, c, d);
      if (!cTop || cTop === top || !needs([c, cTop]) || !sameDirection([d, top], [c, cTop])) continue;
      for (const [a, b] of [
        [ed.a, ed.b],
        [ed.b, ed.a],
      ] as const) {
        if (!sameDirection([a, b], [d, c])) continue;
        const aTop = witness(front, a, b);
        const bTop = witness(front, b, a);
        if (!aTop || !bTop || !needs([a, aTop]) || !needs([b, bTop])) continue;
        if (
          !sameDirection([a, aTop], [d, top]) ||
          !sameDirection([a, aTop], [c, cTop]) ||
          !sameDirection([aTop, top], [b, c]) ||
          !sameDirection([b, bTop], [c, cTop]) ||
          !sameDirection([bTop, aTop], [cTop, top])
        )
          continue;
        const sideA = g.native.find((f) => onFace(f, [a, aTop, d, top]));
        const sideB = g.native.find((f) => onFace(f, [b, bTop, c, cTop]));
        if (!sideA || !sideB) continue;
        return construct(g, front, rear, sideA, sideB, [a, b, c, d], [aTop, bTop, cTop, top], e, k);
      }
    }
  }
  return null;
}

function construct(
  g: TraceBoundaryBuilder,
  front: Cycle,
  rear: Cycle,
  sideA: Cycle,
  sideB: Cycle,
  [a, b, c, d]: Square,
  [aTop, bTop, cTop, top]: Square,
  e: string,
  k: string,
): SectionBoundaryProposal {
  const alpha = g.question.plane;
  const frontPlane = g.facePlane(front);
  const rearPlane = g.facePlane(rear);
  const midpoint = (a: string, b: string, name: string) => {
    const point = g.s.addAux({ kind: 'midpoint', a, b }, name);
    if (!g.s.construct(point)) throw Error('Missing trace midpoint construction');
    g.register({ kind: 'division', point, a, b, t: HALF });
    return point;
  };
  const membership = (point: string, through: string, along: LineRef) =>
    g.s.add({ kind: 'section.parallel-membership', point, through, direction: along, plane: alpha }, [
      member(through, alpha),
      parallel([through, point], along),
      direction(along, alpha),
    ]);
  const midline = (apex: string, first: LineRef, second: LineRef) => {
    const triangle: Triple = [apex, ...first];
    g.noncollinearTriangle(triangle);
    g.s.add({ kind: 'section.thales-converse', apex, first, second }, [
      nc(triangle),
      g.share(second[0], apex, first[0]),
      g.share(second[1], apex, first[1]),
    ]);
    return { kind: 'directed-scale' as const, first: second, second: first, scale: HALF };
  };
  const r = midpoint(c, cTop, 'R');
  g.goals.push({ point: r, edge: [c, cTop] });
  g.online(r, [c, cTop]);
  const kScale = g.divisionScale(k, top, d);
  const rScale = g.divisionScale(r, c, cTop);
  const rAlongRear = g.compose([c, r], [c, cTop], [d, top], rScale, equal([c, cTop], [d, top]));
  const rDisplacement = g.compose([c, r], [d, top], [k, top], rAlongRear, kScale);
  g.s.add({ kind: 'section.parallelogram', cycle: [c, r, top, k] }, [rDisplacement]);
  membership(r, top, [k, c]);
  const rearTrace: LineRef = [top, r];
  g.inDirection(rearTrace, rearPlane);
  g.inDirection(rearTrace, alpha);

  const q = midpoint(b, aTop, 'M');
  const eToQ = midline(b, [a, aTop], [e, q]);
  const qAlongRear = g.compose([e, q], [a, aTop], [d, top], eToQ, equal([a, aTop], [d, top]));
  const qDisplacement = g.compose([e, q], [d, top], [k, top], qAlongRear, kScale);
  g.s.add({ kind: 'section.parallelogram', cycle: [e, q, top, k] }, [qDisplacement]);
  membership(q, top, [k, e]);

  const across: LineRef = [cTop, top];
  const vertical: LineRef = [cTop, c];
  const frontSide: LineRef = [bTop, b];
  const otherSide: LineRef = [aTop, a];
  const horizontal: LineRef = [bTop, aTop];
  const facts = nativeParallelFacts(g);
  if (
    !sourceParallel(g, across, horizontal, facts) ||
    !sourceParallel(g, vertical, frontSide, facts) ||
    !sourceParallel(g, vertical, otherSide, facts)
  )
    throw Error('Missing corresponding face directions');
  g.parallelPlanes(rearPlane, frontPlane, [across, vertical], [horizontal, frontSide]);
  g.planeDirection(rearTrace, rearPlane, frontPlane);
  const rearRise: LineRef = [cTop, r];
  g.nonparallel(rearTrace, rearRise, [top, r, cTop]);
  g.subparallel(rearTrace, rearTrace);
  g.subparallel(rearRise, vertical);
  for (const edge of [frontSide, otherSide]) {
    g.transitive(edge, vertical, rearRise);
    g.transferNonparallel(edge, rearTrace, rearRise, rearTrace);
  }
  const t = g.parallelMeet(q, rearTrace, frontSide, frontPlane, 'T');
  const p = g.parallelMeet(q, rearTrace, otherSide, frontPlane, 'P');
  // Corresponding diagonals of the opposite faces are opposite sides of this parallelogram.
  const frontDiagonal: LineRef = [aTop, b],
    rearDiagonal: LineRef = [top, c];
  const diagonalEquality = equal(frontDiagonal, rearDiagonal);
  g.s.add({ kind: 'section.parallelogram', cycle: [aTop, top, c, b] }, [equal([aTop, top], [b, c])]);
  g.divisionScale(q, aTop, b);
  g.subparallel([c, r], vertical);
  for (const [end, corner, edge] of [
    [b, t, frontSide],
    [aTop, p, otherSide],
  ] as const) {
    const diagonalPart: LineRef = [q, end];
    const halfDiagonal = g.compose(diagonalPart, frontDiagonal, rearDiagonal, g.relation(diagonalPart, frontDiagonal), diagonalEquality);
    g.subparallel(diagonalPart, frontDiagonal);
    g.transitive(diagonalPart, frontDiagonal, rearDiagonal);
    const sidePart: LineRef = [end, corner];
    g.subparallel(sidePart, edge);
    g.transitive(sidePart, edge, vertical);
    g.transitive(sidePart, vertical, [c, r]);
    g.triangleScale([q, end, corner], [top, c, r], diagonalPart, rearDiagonal, [
      halfDiagonal,
      parallel(diagonalPart, rearDiagonal),
      parallel([q, corner], rearTrace),
      parallel(sidePart, [c, r]),
    ]);
    const rise = g.compose(sidePart, [c, r], [c, cTop], g.relation(sidePart, [c, r]), rScale);
    const other = edge.find((point) => point !== end)!;
    const fullSide: LineRef = [end, other];
    const share = g.compose(sidePart, [c, cTop], fullSide, rise, equal([c, cTop], [a, aTop].includes(end) ? [a, aTop] : [b, bTop]));
    g.asDivision(corner, end, other, QUARTER, share);
  }
  g.register({ kind: 'division', point: p, a, b: aTop, t: THREE_QUARTERS });

  const cycle = [p, t, r, top] as const;
  const trace = (first: LineRef, second: LineRef, firstPlane: string, secondPlane: string) => {
    first = g.contain(first, firstPlane);
    second = g.contain(second, secondPlane);
    g.contain(first, alpha);
    g.contain(second, alpha);
    g.s.add({ kind: 'position.parallel-plane-traces', first, second, firstPlane, secondPlane, cutting: alpha }, [
      contained(first, firstPlane),
      contained(second, secondPlane),
      contained(first, alpha),
      contained(second, alpha),
    ]);
  };
  trace([p, t], [r, top], frontPlane, rearPlane);
  trace([p, top], [t, r], g.facePlane(sideA), g.facePlane(sideB));
  const tracePairs = [{ kind: 'convex-polygon' as const, cycle }, parallel([p, t], [r, top]), parallel([p, top], [t, r])];
  if (g.question.kind === 'section') {
    g.s.add({ kind: 'section.parallelogram', cycle }, tracePairs);
    measureInteriorTrace(g, [top, r, t, p], [a, b, c, d], [aTop, bTop, cTop, top]);
    return g.finish(cycle);
  }
  g.s.add({ kind: 'section.shape', cycle, property: 'parallelogram' }, tracePairs);
  g.s.add({ kind: 'section.kind-goal', plane: alpha, cycle, value: 'parallelogram' }, [
    { kind: 'section-boundary', plane: alpha, cycle },
    { kind: 'convex-polygon', cycle },
    { kind: 'shape', property: 'parallelogram', cycle },
  ]);
  return g.finish(cycle);
}

/** The two sides and a diagonal are hypotenuses of right triangles using the checked placements. */
function measureInteriorTrace(g: TraceBoundaryBuilder, cycle: Square, base: Square, roof: Square): void {
  const [top, r, t, p] = cycle;
  const [a, b, c] = base;
  const [aTop, bTop, cTop] = roof;
  const roofPlane = g.facePlane(roof);
  const pythagoras = (at: string, a: string, b: string) =>
    g.s.add({ kind: 'metric.pythagoras', at, a, b }, [lengthDemand(at, a), lengthDemand(at, b), orthogonalDemand([at, a], [at, b])]);

  const roofDiagonal = g.contain([top, bTop], roofPlane);
  const bEdge: LineRef = [b, bTop];
  g.s.add({ kind: 'perpendicular.plane-direction', normal: bEdge, line: roofDiagonal, plane: roofPlane }, [
    { kind: 'line-perp-plane', line: bEdge, plane: roofPlane },
    contained(roofDiagonal, roofPlane),
  ]);
  pythagoras(cTop, top, bTop);

  for (const [edge, point] of [
    [[a, aTop], p],
    [[c, cTop], r],
    [bEdge, t],
  ] as const) {
    const [from, at] = edge;
    const part: LineRef = [at, point];
    const leg: LineRef = [at, top];
    g.s.add({ kind: 'metric.division-length', point, a: from, b: at }, [g.share(point, from, at), lengthDemand(from, at)]);
    g.subparallel(part, edge);
    g.s.add({ kind: 'parallel.perpendicular-transfer', first: edge, second: part, normal: leg }, [
      parallel(edge, part),
      orthogonalDemand(edge, leg),
    ]);
    pythagoras(at, top, point);
  }

  const first: LineRef = [top, p];
  const second: LineRef = [r, t];
  g.s.add({ kind: 'metric.equal-segment', first: canonicalLine(first), second: canonicalLine(second) }, [
    equal(first, second),
    lengthDemand(...first),
  ]);
  g.s.add({ kind: 'section.area-parallelogram', cycle }, [
    { kind: 'convex-polygon', cycle },
    { kind: 'shape', property: 'parallelogram', cycle },
    lengthDemand(top, r),
    lengthDemand(r, t),
    lengthDemand(top, t),
  ]);
}
