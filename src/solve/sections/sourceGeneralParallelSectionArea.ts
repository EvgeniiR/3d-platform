/** Complete a pair of retained parallel traces by the altitude of their section. */
import { RAD_ONE, radEq, radSub } from '../../math/rad';
import { factKey } from '../claim/identity';
import { holds } from '../claim/truth';
import type { Cycle, LineRef, Square } from '../claim/types';
import { lengthDemand, metricLine, orthogonalDemand } from '../planning/metricDemands';
import { figureStructure } from '../planning/structure/figureStructure';
import { sameLine } from '../rules/pilotIncidence';
import { parallelFaceSectionCycle, sectionCapability } from '../rules/sectionSources';
import { nativeParallelFacts, sourceParallel } from './sourceNativeDirectionClosure';
import { contained, equal, member, nc, on, parallel, type Division, type TraceBoundaryBuilder } from './traceBoundaryBuilder';

const convex = (cycle: Cycle) => ({ kind: 'convex-polygon' as const, cycle });
const perpendicularToPlane = (line: LineRef, plane: string) => ({ kind: 'line-perp-plane' as const, line, plane });

function requestRightTriangle(g: TraceBoundaryBuilder, plane: string, [vertex, foot]: LineRef, end: string): void {
  const vertical = metricLine(vertex, foot);
  const horizontal = g.contain([foot, end], plane);
  g.s.add({ kind: 'perpendicular.plane-direction', normal: vertical, line: horizontal, plane }, [
    perpendicularToPlane(vertical, plane),
    contained(horizontal, plane),
  ]);
  g.s.add({ kind: 'metric.pythagoras', at: foot, a: vertex, b: end }, [
    orthogonalDemand(vertical, horizontal),
    lengthDemand(...vertical),
    lengthDemand(...horizontal),
  ]);
}

function requestEqualLength(g: TraceBoundaryBuilder, first: LineRef, second: LineRef): void {
  if (sameLine(first, second)) return;
  g.s.add({ kind: 'metric.equal-segment', first: metricLine(...first), second: metricLine(...second) }, [
    equal(first, second),
    lengthDemand(...first),
  ]);
}

/** A face diagonal uses an original included angle or its proved supplement. */
function requestNativeDiagonal(g: TraceBoundaryBuilder, ring: Cycle, diagonal: LineRef): void {
  if (ring.length !== 4 || !ring.includes(diagonal[0]) || ring[(ring.indexOf(diagonal[0]) + 2) % 4] !== diagonal[1]) return;
  for (const [source, { claim }] of Object.entries(g.base.sources)) {
    if (claim.kind !== 'angle' || claim.target.kind !== 'rays') continue;
    const index = ring.indexOf(claim.target.at);
    if (index < 0) continue;
    const cycle: Square = [ring[index], ring[(index + 1) % 4], ring[(index + 2) % 4], ring[(index + 3) % 4]];
    const [a, b, c, d] = cycle;
    if (!sameLine([claim.target.first, claim.target.second], [b, d])) continue;
    const target = sameLine(diagonal, [b, d]) ? claim.target : { kind: 'rays' as const, at: b, first: a, second: c };
    g.s.add({ kind: 'source.admit', source });
    if (target !== claim.target) {
      g.s.add({ kind: 'angle.parallelogram-supplement', cycle }, [{ kind: 'shape', property: 'parallelogram', cycle }, claim]);
    }
    g.s.add({ kind: 'length.cosine', at: target.at, first: target.first, second: target.second }, [
      { kind: 'angle', target },
      lengthDemand(target.at, target.first),
      lengthDemand(target.at, target.second),
    ]);
    return;
  }
}

/** The lateral edge lengths can use the height only after the original base proves its centre. */
function requestCentralHeight(g: TraceBoundaryBuilder, apex: string, ring: Square, vertices: readonly string[]): boolean {
  const [a, b, c, d] = ring;
  const centre = g.s.addAux({ kind: 'midpoint', a, b: c }, 'O');
  const midpoint = g.s.division(centre);
  if (!midpoint || !g.s.construct(centre)) return false;
  g.register(midpoint);
  const shape = { kind: 'shape' as const, cycle: ring, property: 'parallelogram' as const };
  g.s.add({ kind: 'section.diagonal-midpoints', cycle: ring, point: centre }, [shape, midpoint]);
  const plane = g.facePlane(ring);
  g.inPlane(centre, plane);
  g.s.add({ kind: 'definition.general-height', apex, foot: centre, base: plane }, [
    shape,
    g.share(centre, a, c),
    { ...midpoint, a: b, b: d },
    member(centre, plane),
  ]);
  for (const vertex of vertices) requestRightTriangle(g, plane, [apex, centre], vertex);
  return true;
}

/** Transfer the stated height to the chosen lateral edges before measuring the trial triangle's sides. */
function requestPrismLengths(g: TraceBoundaryBuilder, cut: LineRef, side: LineRef): void {
  const { normals, laterals } = figureStructure(g.base.figure);
  const footOf = new Map(laterals.map(([a, b]) => [b, a]));
  const [third, image] = cut;
  const [first, second] = side;
  const firstFoot = footOf.get(first);
  const secondFoot = footOf.get(second);
  if (footOf.get(image) !== third || !firstFoot || !secondFoot) return;
  const normal = normals.find(
    ({ source, line, foot, ring }) =>
      source === 'general-height' &&
      foot !== 'centre' &&
      footOf.get(line.find((point) => point !== foot)!) === foot &&
      [third, firstFoot, secondFoot].every((point) => ring.includes(point)),
  );
  if (!normal || normal.foot === 'centre') return;
  const foot = normal.foot;
  const top = normal.line.find((point) => point !== foot)!;
  const vertical: LineRef = [foot, top];
  const plane = g.facePlane(normal.ring);
  requestEqualLength(g, vertical, [third, image]);
  for (const [vertex, base] of [
    [first, firstFoot],
    [second, secondFoot],
  ] as const) {
    if (base !== foot) {
      const lateral: LineRef = [base, vertex];
      g.s.add({ kind: 'perpendicular.parallel-normal', line: lateral, normal: vertical, plane }, [
        parallel(lateral, vertical),
        perpendicularToPlane(vertical, plane),
      ]);
      requestEqualLength(g, vertical, lateral);
    }
    requestNativeDiagonal(g, normal.ring, [base, third]);
    requestRightTriangle(g, plane, [vertex, base], third);
    requestEqualLength(g, [base, third], [vertex, image]);
  }
}

function requestAltitude(g: TraceBoundaryBuilder, cycle: Square, bases: readonly [LineRef, LineRef], division: Division): void {
  const lower = metricLine(...bases[0]);
  const upper = bases[1];
  const [a, b] = lower;
  const { point: vertex } = division;
  const foot = g.s.addAux({ kind: 'foot-line', point: vertex, line: lower }, 'H');
  if (!g.s.construct(foot)) return;
  for (const end of lower) {
    g.s.add({ kind: 'metric.affine-length', point: vertex, a: division.a, b: division.b, vertex: end }, [
      division,
      lengthDemand(division.a, division.b),
      lengthDemand(end, division.a),
      lengthDemand(end, division.b),
    ]);
  }
  g.s.add({ kind: 'metric.foot-line-lengths', point: vertex, a, b, foot }, [
    { kind: 'foot-line', point: vertex, line: lower, foot },
    lengthDemand(a, b),
    lengthDemand(vertex, a),
    lengthDemand(vertex, b),
  ]);
  g.s.add({ kind: 'section.area-parallel-bases', cycle, bases: [lower, upper], vertex, foot }, [
    convex(cycle),
    parallel(lower, upper),
    on(foot, lower),
    orthogonalDemand([vertex, foot], lower),
    lengthDemand(...lower),
    lengthDemand(...upper),
    lengthDemand(vertex, foot),
  ]);
}

export function extendGeneralParallelSectionArea(g: TraceBoundaryBuilder, cycle: Cycle, available: number): void {
  if (available < 1 || cycle.length !== 4 || g.goals.length !== 1) return;
  const contour: Square = [cycle[0], cycle[1], cycle[2], cycle[3]];
  const capability = sectionCapability(g.base);
  if (capability?.family !== 'parallel-face-section') return;
  const expected = parallelFaceSectionCycle(capability, g.goals);
  if (!expected || factKey(convex(expected)) !== factKey(convex(cycle))) return;
  const corner = g.goals[0].point;
  const { K: vertex } = capability.roles;
  const upper: LineRef = [vertex, corner];

  if (capability.orbit === 'pyramid-edge-level') {
    const { A, B, C, D, S } = capability.roles;
    const lower: LineRef = [A, B];
    const normal = figureStructure(g.base.figure).normals.find(
      ({ line, ring, source }) =>
        source === 'general-height' && line.includes(S) && ring.length === 4 && [A, B, C, D].every((point) => ring.includes(point)),
    );
    if (!normal || (normal.foot === 'centre' && available < 2)) return;
    const source: LineRef = [C, D];
    const first = g.share(vertex, S, C);
    const second = g.share(corner, S, D);
    if (!radEq(first.t, second.t) || !sourceParallel(g, source, lower, nativeParallelFacts(g))) return;
    if (normal.foot === 'centre' && !requestCentralHeight(g, S, normal.ring as Square, [A, B, C])) return;
    // If the walk already used Thales for this share, its original application also carries the side ratio.
    if (
      !g.s.demands.some(
        ({ binding }) => binding.kind === 'section.thales' && sameLine(binding.first, source) && sameLine(binding.second, upper),
      )
    ) {
      const triangle = [S, C, D] as const;
      g.noncollinearTriangle(triangle);
      g.s.add({ kind: 'section.thales-converse', apex: S, first: source, second: upper }, [nc(triangle), first, second]);
    }
    g.transitive(upper, source, lower);
    g.s.add({ kind: 'section.scale-length', first: upper, second: source }, [
      { kind: 'directed-scale', first: upper, second: source, scale: first.t },
      lengthDemand(...source),
    ]);
    requestAltitude(g, contour, [lower, upper], first);
    return;
  }

  if (capability.orbit !== 'box-opposite-face') return;
  const { A, A1, B, B1, C, C1, D, D1 } = capability.roles;
  const lower: LineRef = [D1, A1];
  if (holds(g.s.snapshot, { kind: 'orthogonal-directions', first: lower, second: [D1, vertex] })) return;
  const meet = g.events.find((event) => event.kind === 'parallel' && event.target === corner);
  // Use the corresponding side opposite the constructor's direction so the share proof cannot depend on itself.
  const useUpper = meet?.kind === 'parallel' && sameLine(meet.along, [C, B]);
  const [a, b, p, q] = useUpper ? [C1, C, B1, B] : [C, C1, B, B1];
  const reference: LineRef = [a, p];
  const first = g.share(vertex, a, b);
  const second = g.share(corner, p, q);
  if (!radEq(first.t, second.t)) return;
  const native = nativeParallelFacts(g);
  if (!sourceParallel(g, reference, lower, native)) {
    const opposite: LineRef = [D, A];
    if (!sourceParallel(g, reference, opposite, native) || !sourceParallel(g, opposite, lower, native)) return;
    g.transitive(reference, opposite, lower);
  }
  const kind = radEq(first.t, radSub(RAD_ONE, first.t)) ? 'parallel.midpoint-transfer' : 'section.parallel-division-transfer';
  g.s.add({ kind, a, b, p, q, h: vertex, m: corner }, [equal([a, b], [p, q]), first, second]);
  g.transitive(upper, reference, lower);
  requestEqualLength(g, [D, A], [C, B]);
  requestEqualLength(g, [C, B], reference);
  g.s.add({ kind: 'section.scale-length', first: upper, second: reference }, [equal(upper, reference), lengthDemand(...reference)]);
  requestPrismLengths(g, [C, C1], lower);
  requestAltitude(g, contour, [lower, upper], first);
}
