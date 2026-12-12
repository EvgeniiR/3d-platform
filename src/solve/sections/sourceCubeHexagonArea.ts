/** Project a six-sided box section onto a face cut at two opposite corners. */
import { RAD_ONE, radEq, radSign, radSub } from '../../math/rad';
import { factKey } from '../claim/identity';
import type { ClaimPattern, Cycle, LineRef, Square, Triple } from '../claim/types';
import { lengthDemand, metricLine as line, orthogonalDemand as right } from '../planning/metricDemands';
import { sameLine } from '../rules/pilotIncidence';
import { contained, equal, member, nc, on, parallel, type Division, type TraceBoundaryBuilder } from './traceBoundaryBuilder';

type Projection = { share: Division; edge: LineRef; unchanged: boolean };
type Cut = { corner: 0 | 1 | 2 | 3; incoming: Projection; outgoing: Projection };
const interior = ({ t }: Division) => radSign(t) > 0 && radSign(radSub(RAD_ONE, t)) > 0;
const isVertex = ({ edge: [a, b] }: Projection) => a === b;
const convex = (cycle: Cycle) => ({ kind: 'convex-polygon' as const, cycle });
const area = (cycle: Cycle): ClaimPattern => ({ kind: 'polygon-area-sq', cycle });
const normal = (carrier: LineRef, plane: string): ClaimPattern => ({ kind: 'line-perp-plane', line: carrier, plane });
const footPlane = (point: string, foot: string, plane: string): ClaimPattern => ({ kind: 'foot-plane', point, foot, plane });

/** Native edges between opposite faces propose corresponding vertices. Their directions are checked later. */
function faceFrame(g: TraceBoundaryBuilder, cycle: Cycle, rectangle: Square) {
  const interiorPoints = cycle.map((point) => g.shares.get(point));
  if (interiorPoints.some((entry) => !entry || !interior(entry))) return null;
  const shares = interiorPoints as Division[];
  const vertices = new Set(rectangle);
  const neighbour = new Map<string, string>();
  for (const face of g.native)
    face.forEach((a, at) => {
      const b = face[(at + 1) % face.length];
      if (vertices.has(a) !== vertices.has(b)) {
        if (vertices.has(a)) neighbour.set(b, a);
        else neighbour.set(a, b);
      }
    });
  const image = (a: string) => (vertices.has(a) ? a : neighbour.get(a));
  const points: Projection[] = [];
  for (const share of shares) {
    const a = image(share.a),
      b = image(share.b);
    if (!a || !b) return null;
    points.push({ share, edge: [a, b], unchanged: share.a === a && share.b === b });
  }
  if (points.filter((p) => !p.unchanged && !isVertex(p)).length !== 2) return null;
  const corners = new Set(points.filter(isVertex).map((p) => p.edge[0]));
  if (corners.size !== 2) return null;
  const cuts: Cut[] = [];
  for (const [at, corner] of rectangle.entries()) {
    if (corners.has(corner)) continue;
    const incoming = points.find((p) => sameLine(p.edge, [rectangle[(at + 3) % 4], corner]));
    const outgoing = points.find((p) => sameLine(p.edge, [corner, rectangle[(at + 1) % 4]]));
    if (!incoming || !outgoing) return null;
    cuts.push({ corner: at as Cut['corner'], incoming, outgoing });
  }
  if ((cuts[0].corner + 2) % 4 !== cuts[1].corner) return null;
  const trace = cuts.find(({ incoming, outgoing }) => incoming.unchanged && outgoing.unchanged);
  if (!trace) return null;
  const vertex = rectangle[trace.corner];
  const offset = points.find((p) => isVertex(p) && (trace.incoming.edge.includes(p.edge[0]) || trace.outgoing.edge.includes(p.edge[0])));
  if (!offset) return null;
  const [leg, other] = trace.incoming.edge.includes(offset.edge[0])
    ? [trace.incoming.share, trace.outgoing.share]
    : [trace.outgoing.share, trace.incoming.share];
  return { rectangle, points, cuts, slope: { vertex, base: offset.edge[0], corner: offset.share.point, leg, other, offset } };
}

/** Both projected shares remain attached to the source trace, by translation along a normal native edge. */
function project(g: TraceBoundaryBuilder, plane: string, role: Projection): { point: string; division?: Division } {
  const {
    share,
    edge: [a, b],
  } = role;
  g.inPlane(a, plane);
  if (role.unchanged) {
    g.inPlane(share.point, plane);
    return { point: share.point, division: share };
  }
  const source: LineRef = [share.a, share.b];
  const carrier: LineRef = a === b ? source : [share.a, a];
  const midpoint = radEq(share.t, radSub(RAD_ONE, share.t));
  const point = a === b ? a : g.s.addAux(midpoint ? { kind: 'midpoint', a, b } : { kind: 'division', a, b, t: share.t }, 'T');
  let division: Division | undefined;
  if (a !== b) {
    if (!g.s.construct(point)) throw Error('Missing projected edge point declaration');
    division = g.register({ kind: 'division', point, a, b, t: share.t });
    g.inPlane(point, plane);
    g.s.add(
      {
        kind: midpoint ? 'parallel.midpoint-transfer' : 'section.parallel-division-transfer',
        a: share.a,
        b: share.b,
        p: a,
        q: b,
        h: share.point,
        m: point,
      },
      [equal(source, [a, b]), share, division],
    );
  } else g.subparallel([share.point, point], carrier);
  const perpendicular = [share.point, point] as const;
  g.s.add({ kind: 'perpendicular.parallel-normal', line: perpendicular, normal: carrier, plane }, [
    parallel(perpendicular, carrier),
    normal(carrier, plane),
  ]);
  g.s.add({ kind: 'projection.foot-plane', point: share.point, plane, foot: point }, [member(point, plane), normal(perpendicular, plane)]);
  return { point, division };
}

function divisionLength(g: TraceBoundaryBuilder, division: Division): void {
  const { point, a, b } = division;
  g.s.add({ kind: 'metric.division-length', point, a, b }, [division, lengthDemand(a, b)]);
}

function perpendicularLegs(g: TraceBoundaryBuilder, a: Division, b: Division, vertex: string) {
  const first = [vertex, a.point] as const,
    second = [vertex, b.point] as const;
  const x = line(a.a, a.b),
    y = line(b.a, b.b);
  g.s.add({ kind: 'parallel.perpendicular-transfer', first: x, second: first, normal: y }, [g.subparallel(first, x), right(x, y)]);
  g.s.add({ kind: 'parallel.perpendicular-transfer', first: y, second, normal: first }, [g.subparallel(second, y), right(y, first)]);
  return right(first, second);
}

/** Read the plane angle through a trace, a native normal, and the checked altitude of a right triangle. */
function slopeAngle(g: TraceBoundaryBuilder, plane: string, slope: NonNullable<ReturnType<typeof faceFrame>>['slope']): void {
  const { vertex, base, corner, leg, other, offset } = slope;
  const alpha = g.question.plane;
  const a = leg.point,
    b = other.point,
    edge = line(a, b),
    h = g.s.addAux({ kind: 'foot-line', point: base, line: edge }, 'H');
  if (!g.s.construct(h)) throw Error('Missing dihedral foot declaration');
  const altitude: ClaimPattern = { kind: 'foot-line', point: base, line: edge, foot: h };
  const perpendicular = perpendicularLegs(g, leg, other, vertex);
  for (const d of [leg, other, offset.share]) divisionLength(g, d);
  const triangle: Triple = [vertex, a, b];
  g.noncollinearTriangle(triangle);
  g.s.add({ kind: 'metric.pythagoras', at: vertex, a, b }, [perpendicular, lengthDemand(vertex, a), lengthDemand(vertex, b)]);
  const carrier = line(leg.a, leg.b);
  g.online(base, carrier);
  g.s.add({ kind: 'metric.right-triangle-offset-altitude', point: base, a, b, right: vertex, foot: h, legCarrier: carrier }, [
    nc(triangle),
    on(base, carrier),
    on(a, carrier),
    perpendicular,
    altitude,
    lengthDemand(base, a),
    lengthDemand(vertex, b),
    lengthDemand(a, b),
  ]);
  g.contain(edge, plane);
  g.s.add({ kind: 'incidence.point-on-contained-line', point: h, line: edge, plane }, [on(h, edge), contained(edge, plane)]);
  g.s.add({ kind: 'incidence.line-in-plane', line: line(base, h), plane }, [member(base, plane), member(h, plane)]);
  g.s.add({ kind: 'perpendicular.plane-direction', normal: [corner, base], line: [base, h], plane }, [
    normal([corner, base], plane),
    contained([base, h], plane),
  ]);
  g.s.add({ kind: 'perpendicular.three', point: corner, projection: base, foot: h, plane, line: edge }, [
    footPlane(corner, base, plane),
    member(base, plane),
    contained(edge, plane),
    altitude,
  ]);
  const measured: ClaimPattern = { kind: 'angle', target: { kind: 'rays', at: h, first: corner, second: base } };
  g.s.add({ kind: 'angle.right-ratio', at: h, a: corner, b: base, right: base }, [
    right([corner, base], [base, h]),
    lengthDemand(corner, base),
    lengthDemand(base, h),
  ]);
  g.s.add({ kind: 'angle.linear-dihedral', edge, first: corner, second: base, firstFoot: h, secondFoot: h, translated: base }, [
    on(h, edge),
    right([h, corner], edge),
    right([h, base], edge),
    measured,
  ]);
  g.s.add({ kind: 'angle.planes', first: alpha, second: plane, edge, firstSide: corner, secondSide: base }, [
    ...edge.flatMap((point) => [member(point, alpha), member(point, plane)]),
    member(corner, alpha),
    member(base, plane),
    { kind: 'angle', target: { kind: 'dihedral', edge, first: corner, second: base } },
  ]);
}

export function extendCubeHexagonArea(g: TraceBoundaryBuilder, cycle: Cycle, auxiliaryAllowance: number): void {
  if (g.base.figure?.kind !== 'box' || cycle.length !== 6 || auxiliaryAllowance < 3) return;
  const frames = g.native.flatMap((face) => {
    const frame = face.length === 4 ? faceFrame(g, cycle, face as Square) : null;
    return frame ? [frame] : [];
  });
  const frame =
    frames.find(({ slope }) => [slope.leg, slope.other].every(({ point }) => g.base.points[point]?.origin === 'given')) ?? frames[0];
  if (!frame) return;
  const { rectangle, points, cuts, slope } = frame,
    plane = g.facePlane(rectangle),
    alpha = g.question.plane;
  const images = new Map(points.map((p) => [p, project(g, plane, p)]));
  const projected = points.map((p) => images.get(p)!.point);
  const placements = cuts.map(({ corner, incoming, outgoing }) => ({
    corner,
    incoming: images.get(incoming)!.point,
    outgoing: images.get(outgoing)!.point,
  }));
  const outline = rectangle.flatMap((point, at) => {
    const cut = placements.find(({ corner }) => corner === at);
    return cut ? [cut.incoming, cut.outgoing] : [point];
  });
  if (factKey(convex(outline)) !== factKey(convex(projected))) throw Error('The projected cuts do not preserve contour order');
  const divisions: Division[] = [],
    triangles: Triple[] = [];
  for (const { corner, incoming, outgoing } of cuts) {
    const a = images.get(incoming)!.division!,
      b = images.get(outgoing)!.division!,
      vertex = rectangle[corner];
    const triangle: Triple = [a.point, vertex, b.point];
    g.s.carrier(triangle);
    const perpendicular = perpendicularLegs(g, a, b, vertex);
    for (const d of [a, b]) divisionLength(g, d);
    g.s.add({ kind: 'area.right-triangle', triangle, rightVertex: vertex }, [
      perpendicular,
      lengthDemand(vertex, a.point),
      lengthDemand(vertex, b.point),
    ]);
    divisions.push(a, b);
    triangles.push(triangle);
  }
  const [a, b, c, d] = rectangle;
  g.s.add({ kind: 'section.shape', cycle: rectangle, property: 'parallelogram' }, [
    convex(rectangle),
    parallel(line(a, b), line(c, d)),
    parallel(line(b, c), line(d, a)),
  ]);
  const shape = { kind: 'shape', cycle: rectangle, property: 'rectangle' } as const;
  g.s.add({ kind: 'section.shape', cycle: rectangle, property: 'rectangle' }, [
    convex(rectangle),
    { kind: 'shape', cycle: rectangle, property: 'parallelogram' },
    right(line(a, b), line(a, d)),
  ]);
  g.s.add({ kind: 'section.area-rectangle', cycle: rectangle }, [shape, lengthDemand(a, b), lengthDemand(b, c)]);
  g.s.add({ kind: 'section.area-corner-cuts', rectangle, outline, cuts: placements }, [
    shape,
    area(rectangle),
    ...divisions,
    ...triangles.map((triangle) => ({ kind: 'triangle-area-sq' as const, triangle })),
  ]);
  slopeAngle(g, plane, slope);
  g.s.add({ kind: 'section.area-projection', cycle, projected, first: alpha, second: plane }, [
    convex(cycle),
    convex(projected),
    ...cycle.map((point) => member(point, alpha)),
    ...projected.map((point) => member(point, plane)),
    ...cycle.flatMap((point, at) => (point === projected[at] ? [] : [footPlane(point, projected[at], plane)])),
    area(projected),
    { kind: 'angle', target: { kind: 'planes', first: alpha, second: plane } },
  ]);
  g.s.add({ kind: 'section.area-goal', plane: alpha, cycle }, [{ kind: 'section-boundary', plane: alpha, cycle }, area(cycle)]);
}
