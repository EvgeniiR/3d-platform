/** Two triangular face traces parallel to one native edge supply the bases of a checked trapezoid. */
import { RAD_ONE, radCmp, radEq, radSign } from '../../math/rad';
import { parseExact } from '../../math/parse';
import { canonicalLine } from '../claim/identity';
import type { Cycle, LineRef, Square, Triple } from '../claim/types';
import { lengthDemand, orthogonalDemand } from '../planning/metricDemands';
import { figureStructure } from '../planning/structure/figureStructure';
import { sameLine } from '../rules/pilotIncidence';
import { contained, member, nc, on, type Division, type TraceBoundaryBuilder } from './traceBoundaryBuilder';

const HALF = parseExact('1/2');
const TWO_THIRDS = parseExact('2/3');

interface FaceTrace {
  readonly side: LineRef;
  readonly anchor: string;
  readonly reference: LineRef;
  readonly divisions: readonly [Division, Division];
}

function parallelFaceTrace(g: TraceBoundaryBuilder, side: LineRef): FaceTrace | null {
  const [first, second] = side.map((point) => g.shares.get(point));
  if (!first || !second || sameLine([first.a, first.b], [second.a, second.b])) return null;
  const anchor = [first.a, first.b].find((point) => [second.a, second.b].includes(point));
  if (!anchor) return null;
  const reference: LineRef = [first.a === anchor ? first.b : first.a, second.a === anchor ? second.b : second.a];
  if (!g.native.some((face) => face.length === 3 && [anchor, ...reference].every((point) => face.includes(point)))) return null;
  const p = g.share(side[0], anchor, reference[0]);
  const q = g.share(side[1], anchor, reference[1]);
  return radSign(p.t) > 0 && radCmp(p.t, RAD_ONE) < 0 && radEq(p.t, q.t) ? { side, anchor, reference, divisions: [p, q] } : null;
}

function needTraceLength(g: TraceBoundaryBuilder, { side, anchor, reference, divisions }: FaceTrace): void {
  const triangle = [anchor, ...reference] as const;
  g.noncollinearTriangle(triangle);
  g.s.add({ kind: 'section.thales-converse', apex: anchor, first: reference, second: side }, [nc(triangle), ...divisions]);
  g.s.add({ kind: 'section.scale-length', first: side, second: reference }, [
    { kind: 'directed-scale', first: side, second: reference, scale: divisions[0].t },
    lengthDemand(...reference),
  ]);
}

function needCevian(g: TraceBoundaryBuilder, division: Division, vertex: string): void {
  const { point, a, b } = division;
  g.s.add({ kind: 'metric.affine-length', point, a, b, vertex }, [
    division,
    lengthDemand(vertex, a),
    lengthDemand(vertex, b),
    lengthDemand(a, b),
  ]);
}

function needPyramidEdges(g: TraceBoundaryBuilder, ring: Triple, apex: string): void {
  const [a, b, c] = ring;
  const m = g.s.addAux({ kind: 'midpoint', a: b, b: c }, 'T');
  g.s.construct(m);
  const middle = g.register({ kind: 'division', point: m, a: b, b: c, t: HALF });
  const centre = g.s.addAux({ kind: 'division', a, b: m, t: TWO_THIRDS }, 'O');
  g.s.construct(centre);
  const median = g.register({ kind: 'division', point: centre, a, b: m, t: TWO_THIRDS });
  const regular = { kind: 'regular-polygon' as const, cycle: ring };
  const centreClaim = { kind: 'polygon-centre' as const, point: centre, cycle: ring };
  const base = g.facePlane(ring);
  const axis: LineRef = [apex, centre];
  const radius: LineRef = [centre, a];
  const normal = { kind: 'line-perp-plane' as const, line: axis, plane: base };
  g.s.add({ kind: 'regular.centre', cycle: ring, centre, medianMidpoint: m }, [regular, middle, median]);
  g.s.add({ kind: 'pyramid.height-direction', apex, centre, base }, [centreClaim]);
  g.s.add({ kind: 'pyramid.stated-height', apex, centre, base }, [centreClaim]);
  g.s.add({ kind: 'pyramid.apothem-height', apex, centre, base }, [regular, centreClaim, normal, lengthDemand(a, b)]);
  g.s.add({ kind: 'regular.radius', cycle: ring, centre, vertex: a }, [regular, centreClaim, lengthDemand(a, b)]);
  g.contain(radius, base);
  g.s.add({ kind: 'perpendicular.plane-direction', normal: axis, line: radius, plane: base }, [normal, contained(radius, base)]);
  g.s.add({ kind: 'metric.pythagoras', at: centre, a, b: apex }, [
    orthogonalDemand(radius, axis),
    lengthDemand(...radius),
    lengthDemand(...axis),
  ]);
  g.s.add({ kind: 'position.native-outside', point: apex, plane: base, face: ring });
  g.s.add({ kind: 'section.pyramid-lateral-congruence', cycle: ring, apex, centre }, [
    ...ring.map((point) => member(point, base)),
    { kind: 'not-in-plane', point: apex, plane: base },
    regular,
    centreClaim,
    normal,
  ]);
  const first = canonicalLine([a, apex]);
  for (const point of [b, c]) {
    const second = canonicalLine([point, apex]);
    g.s.add({ kind: 'metric.equal-segment', first, second }, [{ kind: 'equal-length', first, second }, lengthDemand(...first)]);
  }
}

export function extendTetrahedronParallelSectionArea(g: TraceBoundaryBuilder, cycle: Cycle, room: number): void {
  if (room < 1 || cycle.length !== 4 || g.native.length !== 4 || g.native.some((face) => face.length !== 3)) return;
  for (const at of [0, 1]) {
    const first = parallelFaceTrace(g, [cycle[at], cycle[(at + 1) % 4]]);
    const second = parallelFaceTrace(g, [cycle[at + 2], cycle[(at + 3) % 4]]);
    if (!first || !second || first.anchor === second.anchor || !sameLine(first.reference, second.reference)) continue;
    const longer = radCmp(first.divisions[0].t, second.divisions[0].t);
    if (!longer) continue;
    const [lower, upper] = longer > 0 ? [first, second] : [second, first];
    const { anchor: a } = lower;
    const { anchor: b } = upper;
    const [r, s] = lower.reference;
    const native: LineRef[] = [
      [a, b],
      [a, r],
      [a, s],
      [b, r],
      [b, s],
      [r, s],
    ];
    const stated = Object.entries(g.base.sources).flatMap(([source, { claim }]) =>
      claim.kind === 'length-sq' && native.some((side) => sameLine(side, claim.segment)) ? [{ source, segment: claim.segment }] : [],
    );
    const measured = (side: LineRef) => stated.some(({ segment }) => sameLine(segment, side));
    const allStated = native.every(measured);
    const axis = figureStructure(g.base.figure).normals.find(
      ({ source, ring }) =>
        source === 'pyramid-axis' && ring.length === 3 && ring.includes(a) && ring.includes(b) && [r, s].some((p) => ring.includes(p)),
    );
    const ground = axis?.ring.find((point) => [r, s].includes(point));
    if (
      !allStated &&
      (!axis ||
        !ground ||
        room < 3 ||
        !(
          [
            [a, b],
            [a, ground],
            [b, ground],
          ] as LineRef[]
        ).every(measured))
    )
      continue;

    for (const { source } of stated) g.s.add({ kind: 'source.admit', source });
    if (!allStated && axis && ground) needPyramidEdges(g, axis.ring as Triple, ground === r ? s : r);

    needTraceLength(g, lower);
    needTraceLength(g, upper);
    const parallel = g.transitive(lower.side, lower.reference, upper.side);
    const division = upper.divisions.find(({ b: end }) => end === ground) ?? upper.divisions[0];
    const { point: vertex, a: from, b: to } = division;
    const far = upper.reference.find((point) => point !== to)!;
    g.s.add({ kind: 'metric.division-length', point: vertex, a: from, b: to }, [division, lengthDemand(from, to)]);
    needCevian(g, division, a);
    needCevian(g, division, far);
    for (const side of lower.divisions) needCevian(g, side, vertex);

    const [x, y] = lower.side;
    const foot = g.s.addAux({ kind: 'foot-line', point: vertex, line: lower.side }, 'H');
    const altitude = { kind: 'foot-line' as const, point: vertex, line: lower.side, foot };
    g.s.add({ kind: 'construction.foot-line', point: vertex, line: lower.side, foot }, g.evidence([vertex, x, y]));
    g.s.add({ kind: 'metric.foot-line-lengths', point: vertex, a: x, b: y, foot }, [
      altitude,
      lengthDemand(x, y),
      lengthDemand(vertex, x),
      lengthDemand(vertex, y),
    ]);
    g.s.add({ kind: 'section.area-parallel-bases', cycle: cycle as Square, bases: [lower.side, upper.side], vertex, foot }, [
      { kind: 'convex-polygon', cycle },
      parallel,
      on(foot, lower.side),
      orthogonalDemand([vertex, foot], lower.side),
      lengthDemand(...lower.side),
      lengthDemand(...upper.side),
      lengthDemand(vertex, foot),
    ]);
    return;
  }
}
