/** Measure the perpendicular diagonals of a cut through one base vertex and a parallel to the other base diagonal. */
import { RAD_ONE, radEq, radMul, radSign, radSub } from '../../math/rad';
import { parseExact } from '../../math/parse';
import type { Cycle, LineRef, Square } from '../claim/types';
import { lengthDemand } from '../planning/metricDemands';
import { figureStructure } from '../planning/structure/figureStructure';
import { orthogonal, sameLine } from '../rules/pilotIncidence';
import { contained, nc, on, parallel, type Division, type TraceBoundaryBuilder } from './traceBoundaryBuilder';

const HALF = parseExact('1/2');
const directed = (first: LineRef, second: LineRef, scale: Division['t']) => ({ kind: 'directed-scale' as const, first, second, scale });
const normal = (line: LineRef, plane: string) => ({ kind: 'line-perp-plane' as const, line, plane });

function axialRoles(g: TraceBoundaryBuilder, cycle: Square, ring: Square, apex: string) {
  const nativeCorners = cycle.filter((point) => ring.includes(point));
  if (nativeCorners.length !== 1) return null;
  const [c] = nativeCorners;
  const a = ring[(ring.indexOf(c) + 2) % 4];
  const at = cycle.indexOf(c);
  const [m, p, n] = [1, 2, 3].map((offset) => cycle[(at + offset) % 4]);
  const lateralEnd = (point: string) => {
    const share = g.shares.get(point);
    return share?.a === apex ? share.b : share?.b === apex ? share.a : undefined;
  };
  const b = lateralEnd(m);
  const d = lateralEnd(n);
  if (!b || !d || new Set([a, b, c, d]).size !== 4 || !ring.includes(b) || !ring.includes(d) || lateralEnd(p) !== a) return null;

  const corner = g.s.snapshot.points[p]?.definition;
  if (corner?.kind !== 'line-intersection') return null;
  const crossing = [corner.first, corner.second].find((line) => line.includes(c));
  if (!crossing || ![corner.first, corner.second].some((line) => sameLine(line, [apex, a]))) return null;
  const t = crossing.find((point) => point !== c)!;
  const middle = g.s.snapshot.points[t]?.definition;
  const o = lateralEnd(t);
  const centre = o && g.shares.get(o);
  if (!o || middle?.kind !== 'midpoint' || !sameLine([middle.a, middle.b], [m, n]) || !centre || !sameLine([centre.a, centre.b], [a, c]))
    return null;
  const alongAxis = g.share(t, apex, o);
  const alongLateral = g.share(m, apex, b);
  if (radSign(alongAxis.t) <= 0 || radSign(radSub(RAD_ONE, alongAxis.t)) <= 0 || !radEq(alongAxis.t, alongLateral.t)) return null;
  if (!radEq(alongAxis.t, g.share(n, apex, d).t) || !radEq(centre.t, HALF)) return null;
  return { a, b, c, d, m, n, o, p, t, alongAxis, alongLateral };
}

function collinear(g: TraceBoundaryBuilder, first: LineRef, second: LineRef, carrier: LineRef) {
  const points = [...new Set([...first, ...second])];
  for (const point of points) g.online(point, carrier);
  g.s.add(
    { kind: 'section.collinear-directions', first, second, carrier },
    points.map((point) => on(point, carrier)),
  );
  return parallel(first, second);
}

function pythagoras(g: TraceBoundaryBuilder, at: string, a: string, b: string) {
  g.s.add({ kind: 'metric.pythagoras', at, a, b }, [orthogonal([at, a], [at, b]), lengthDemand(at, a), lengthDemand(at, b)]);
}

export function extendPyramidAxialArea(g: TraceBoundaryBuilder, cycle: Cycle, room: number): void {
  if (cycle.length !== 4 || room < 1) return;
  for (const { line, ring, foot, source } of figureStructure(g.base.figure).normals) {
    if (foot !== 'centre' || ring.length !== 4 || source !== 'pyramid-axis') continue;
    const apex = line.find((point) => g.native.some((face) => face.includes(point)) && !ring.includes(point));
    if (!apex) continue;
    const square = ring as Square;
    const roles = axialRoles(g, cycle as Square, square, apex);
    if (!roles) continue;
    const { a, b, c, d, m, n, o, p, t, alongAxis, alongLateral } = roles;

    const share = alongAxis.t;
    const definition = radEq(share, HALF)
      ? { kind: 'midpoint' as const, a: apex, b: a }
      : { kind: 'division' as const, a: apex, b: a, t: share };
    const e = g.s.addAux(definition, 'E');
    if (!g.s.construct(e)) return;
    const alongEdge = g.register({ kind: 'division', point: e, a: apex, b: a, t: share });
    const halfDiagonal = g.share(o, a, c);
    const base = g.facePlane(square);
    const axial = g.carry([apex, a, c]);
    const axis: LineRef = [apex, o];
    const ac: LineRef = [a, c];
    const bd: LineRef = [b, d];
    const mn: LineRef = [m, n];
    const pc: LineRef = [p, c];
    const tc: LineRef = [t, c];
    const centre = { kind: 'centre' as const, point: o, square };

    g.s.add({ kind: 'square.centre', square, centre: o }, [{ kind: 'square', cycle: square }, halfDiagonal]);
    g.s.add({ kind: 'square.diagonal-directions', square }, [{ kind: 'square', cycle: square }]);
    g.s.add({ kind: 'pyramid.height-direction', apex, centre: o, base }, [centre]);
    g.s.add({ kind: 'pyramid.stated-height', apex, centre: o, base }, [centre]);

    // The native diagonal and pyramid axis span the plane of the other section diagonal.
    g.contain(ac, axial);
    g.contain(axis, axial);
    g.contain(bd, base);
    g.contain(pc, axial);
    g.online(o, ac);
    g.online(o, axis);
    g.s.add({ kind: 'perpendicular.plane-direction', normal: axis, line: bd, plane: base }, [normal(axis, base), contained(bd, base)]);
    g.s.add({ kind: 'perpendicular.two-directions', line: bd, first: ac, second: axis, plane: axial, intersection: o }, [
      orthogonal(bd, ac),
      orthogonal(bd, axis),
      contained(ac, axial),
      contained(axis, axial),
      on(o, ac),
      on(o, axis),
    ]);
    g.s.add({ kind: 'perpendicular.plane-direction', normal: bd, line: pc, plane: axial }, [normal(bd, axial), contained(pc, axial)]);
    g.s.add({ kind: 'parallel.perpendicular-transfer', first: bd, second: mn, normal: pc }, [parallel(bd, mn), orthogonal(bd, pc)]);

    pythagoras(g, b, a, c);
    pythagoras(g, a, b, d);
    g.s.add({ kind: 'metric.division-length', point: o, a, b: c }, [halfDiagonal, lengthDemand(a, c)]);
    g.s.add({ kind: 'metric.division-length', point: t, a: apex, b: o }, [alongAxis, lengthDemand(apex, o)]);
    g.s.add({ kind: 'section.scale-length', first: mn, second: bd }, [directed(mn, bd, alongLateral.t), lengthDemand(b, d)]);

    const oc: LineRef = [o, c];
    const ot: LineRef = [o, t];
    g.contain(oc, base);
    g.s.add({ kind: 'perpendicular.plane-direction', normal: axis, line: oc, plane: base }, [normal(axis, base), contained(oc, base)]);
    g.s.add({ kind: 'parallel.perpendicular-transfer', first: axis, second: ot, normal: oc }, [
      g.subparallel(ot, axis),
      orthogonal(axis, oc),
    ]);
    pythagoras(g, o, t, c);

    // An equal share on the second side of the axial triangle gives ET parallel to AC.
    // The smaller similar triangle through P then supplies both shares on its intersecting sides.
    const ao: LineRef = [a, o];
    const et: LineRef = [e, t];
    g.noncollinearTriangle([apex, a, o]);
    g.s.add({ kind: 'section.thales-converse', apex, first: ao, second: et }, [nc([apex, a, o]), alongEdge, alongAxis]);
    const ratio = g.compose(et, ao, ac, directed(et, ao, share), g.divisionScale(o, a, c));
    g.triangleScale([e, t, p], [a, c, p], et, ac, [ratio, collinear(g, [e, p], [a, p], [apex, a]), collinear(g, [t, p], [c, p], [c, t])]);
    const smallShare = radMul(share, HALF);
    const interiorPoint = { kind: 'division' as const, point: t, a: p, b: c, t: smallShare };
    const edgePoint = { kind: 'division' as const, point: e, a: p, b: a, t: smallShare };
    g.s.add({ kind: 'section.scale-as-division', point: t, a: p, b: c }, [directed([t, p], [c, p], smallShare)]);
    g.s.add({ kind: 'section.scale-as-division', point: e, a: p, b: a }, [directed([e, p], [a, p], smallShare)]);
    g.s.add(
      {
        kind: 'section.division-solve',
        target: { point: p, a: apex, b: a },
        equations: [
          { point: e, a: apex, b: a },
          { point: e, a: p, b: a },
        ],
      },
      [alongEdge, edgePoint],
    );
    g.s.add({ kind: 'section.division-scale', division: { point: t, a: p, b: c } }, [interiorPoint]);
    g.s.add({ kind: 'section.scale-length', first: pc, second: tc }, [directed(tc, pc, radSub(RAD_ONE, smallShare)), lengthDemand(t, c)]);
    g.s.add({ kind: 'section.area-perpendicular-diagonals', cycle: cycle as Square }, [
      { kind: 'convex-polygon', cycle },
      orthogonal(mn, pc),
      lengthDemand(m, n),
      lengthDemand(p, c),
    ]);
    return;
  }
}
