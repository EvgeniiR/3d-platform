import { RAD_ONE, radCmp, radSign } from '../../math/rad';
import { canonicalLine, factKey } from '../claim/identity';
import { holds } from '../claim/truth';
import type { Cycle, LineRef, Triple } from '../claim/types';
import { lengthDemand } from '../planning/metricDemands';
import { figureStructure } from '../planning/structure/figureStructure';
import { sameLine } from '../rules/pilotIncidence';
import { nativeParallelFacts } from './sourceNativeDirectionClosure';
import { contained, member, on, parallel, type Division, type TraceBoundaryBuilder } from './traceBoundaryBuilder';

const orthogonal = (first: LineRef, second: LineRef) => ({ kind: 'orthogonal-directions' as const, first, second });
const perpendicular = (line: LineRef, plane: string) => ({ kind: 'line-perp-plane' as const, line, plane });

function cornerDivision(g: TraceBoundaryBuilder, point: string, edge: LineRef) {
  const division = g.shares.get(point);
  if (!division || !sameLine([division.a, division.b], edge)) return;
  const share = g.share(point, ...edge);
  if (radSign(share.t) > 0 && radCmp(share.t, RAD_ONE) < 0) return share;
}

/** An orthogonal corner projects the spatial altitude onto the altitude of the face triangle. */
export function extendCornerCutAltitude(g: TraceBoundaryBuilder, cycle: Cycle, available: number): void {
  if (available < 1 || cycle.length !== 3 || cycle.some((point) => !g.shares.has(point))) return;
  const triangle: Triple = [cycle[0], cycle[1], cycle[2]];
  const normals = figureStructure(g.base.figure).normals;
  let native: Set<string> | undefined;
  let best: Parameters<typeof proveAltitude> | undefined;
  let bestRank = -1;
  for (const { line: axis, ring, foot: corner } of normals) {
    if (corner === 'centre' || ring.length < 3) continue;
    const apex = triangle.find((point) => cornerDivision(g, point, axis));
    if (!apex) continue;
    const at = ring.indexOf(corner);
    if (at < 0) continue;
    const legs: [LineRef, LineRef] = [
      [corner, ring[(at + 1) % ring.length]],
      [corner, ring[(at + ring.length - 1) % ring.length]],
    ];
    const plane = g.facePlane(ring);
    const crossAngle = orthogonal(...legs),
      nativeNormal = perpendicular(axis, plane);
    native ??= new Set(nativeParallelFacts(g).map(factKey));
    if (!native.has(factKey(crossAngle)) || !native.has(factKey(nativeNormal))) continue;
    const base = canonicalLine(triangle.filter((point) => point !== apex) as [string, string]);
    const cuts = legs.map((line) => base.flatMap((point) => cornerDivision(g, point, line) ?? [])[0]);
    if (!cuts[0] || !cuts[1] || cuts[0].point === cuts[1].point) continue;
    const equalLegs = holds(g.s.snapshot, { kind: 'equal-length', first: [corner, cuts[0].point], second: [corner, cuts[1].point] });
    // This is only a proposal ordering. The proof still has to derive the lengths of the projected triangle.
    const authoredTip = g.base.points[apex]?.origin === 'given';
    const rank = 2 * Number(equalLegs) + Number(authoredTip);
    if (rank > bestRank) {
      best = [g, triangle, apex, corner, plane, axis, legs, [cuts[0], cuts[1]]];
      bestRank = rank;
    }
  }
  if (best) proveAltitude(...best);
}

function proveAltitude(
  g: TraceBoundaryBuilder,
  triangle: Triple,
  apex: string,
  corner: string,
  plane: string,
  axis: LineRef,
  legs: [LineRef, LineRef],
  cuts: [Division, Division],
): void {
  const [a, b] = cuts.map(({ point }) => point);
  const base = g.contain([a, b], plane);
  const rise: LineRef = [apex, corner];
  const planar: [LineRef, LineRef] = [
    [corner, a],
    [corner, b],
  ];
  const baseRight = orthogonal(...planar),
    lengths = planar.map((leg) => lengthDemand(...leg));
  for (const cut of [...cuts, g.share(apex, ...axis)])
    g.s.add({ kind: 'metric.division-length', a: cut.a, b: cut.b, point: cut.point }, [cut, lengthDemand(cut.a, cut.b)]);
  g.subparallel(planar[0], legs[0]);
  g.subparallel(planar[1], legs[1]);
  const firstRight = orthogonal(planar[0], legs[1]);
  g.s.add({ kind: 'parallel.perpendicular-transfer', first: legs[0], second: planar[0], normal: legs[1] }, [
    parallel(legs[0], planar[0]),
    orthogonal(...legs),
  ]);
  g.s.add({ kind: 'parallel.perpendicular-transfer', first: legs[1], second: planar[1], normal: planar[0] }, [
    parallel(legs[1], planar[1]),
    firstRight,
  ]);
  const baseLength = lengthDemand(...base);
  g.s.add({ kind: 'metric.pythagoras', at: corner, a, b }, [...lengths, baseRight]);

  const foot = g.s.addAux({ kind: 'foot-line', point: corner, line: base }, 'H');
  if (!g.s.construct(foot)) throw Error('The corner altitude requires a foot construction');
  const planarFoot = { kind: 'foot-line' as const, point: corner, line: base, foot };
  const projection = { kind: 'foot-plane' as const, point: apex, foot: corner, plane };
  const normal = perpendicular(rise, plane);
  g.subparallel(rise, axis);
  g.s.add({ kind: 'perpendicular.parallel-normal', line: rise, normal: axis, plane }, [parallel(rise, axis), perpendicular(axis, plane)]);
  g.s.add({ kind: 'projection.foot-plane', point: apex, foot: corner, plane }, [member(corner, plane), normal]);
  g.s.add({ kind: 'perpendicular.three', point: apex, projection: corner, foot, plane, line: base }, [
    projection,
    member(corner, plane),
    contained(base, plane),
    planarFoot,
  ]);
  g.s.add({ kind: 'metric.right-triangle-altitude', at: corner, a, b, foot }, [baseRight, ...lengths, baseLength, planarFoot]);
  g.s.add({ kind: 'incidence.point-on-contained-line', point: foot, line: base, plane }, [on(foot, base), contained(base, plane)]);
  const offset: LineRef = [corner, foot],
    spatialRight = orthogonal(rise, offset);
  g.s.add({ kind: 'incidence.line-in-plane', line: offset, plane }, [member(corner, plane), member(foot, plane)]);
  g.s.add({ kind: 'perpendicular.plane-direction', normal: rise, line: offset, plane }, [normal, contained(offset, plane)]);
  const height = lengthDemand(apex, foot);
  g.s.add({ kind: 'metric.pythagoras', at: corner, a: apex, b: foot }, [lengthDemand(...rise), lengthDemand(...offset), spatialRight]);
  g.s.add({ kind: 'area.base-altitude', triangle, vertex: apex, foot }, [
    on(foot, base),
    orthogonal([apex, foot], base),
    baseLength,
    height,
  ]);
}
