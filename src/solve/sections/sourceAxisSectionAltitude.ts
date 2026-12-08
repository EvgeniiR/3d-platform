/** A section through a base edge can inherit the altitude of a right triangle in the base. */
import { parseExact } from '../../math/parse';
import { RAD_ONE, radAdd, radMul, radSign, radSub } from '../../math/rad';
import { holds } from '../claim/truth';
import type { Cycle, LineRef, Square } from '../claim/types';
import { lengthDemand } from '../planning/metricDemands';
import { figureStructure } from '../planning/structure/figureStructure';
import { sameLine } from '../rules/pilotIncidence';
import { contained, member, on, parallel, type Division, type TraceBoundaryBuilder } from './traceBoundaryBuilder';

const HALF = parseExact('1/2');
const orthogonal = (first: LineRef, second: LineRef) => ({ kind: 'orthogonal-directions' as const, first, second });
const normal = (line: LineRef, plane: string) => ({ kind: 'line-perp-plane' as const, line, plane });
const scale = (first: LineRef, second: LineRef, coefficient: Division['t']) => ({
  kind: 'directed-scale' as const,
  first,
  second,
  scale: coefficient,
});

function proveAltitude(g: TraceBoundaryBuilder, cycle: Square, ring: Square, hinge: LineRef, upper: LineRef, cut: Division): void {
  const [a, b] = hinge;
  const { a: apex, b: c, point: k, t } = cut;
  const side: LineRef = [b, c];
  const base = g.facePlane(ring);
  const triple = g.s.planes[base];
  if (!('triple' in triple)) return;

  // Reuse the two original directions of the face trace when opening the area calculation.
  const trace = g.events.find((event) => event.kind === 'parallel' && sameLine([event.through, event.target], upper));
  if (
    trace?.kind === 'parallel' &&
    !sameLine(trace.along, hinge) &&
    g.s.demands.some(
      ({ binding }) =>
        binding.kind === 'section.direction-transfer' &&
        binding.plane === g.question.plane &&
        sameLine(binding.line, trace.along) &&
        sameLine(binding.reference, hinge),
    )
  )
    g.transitive(hinge, trace.along, upper);

  const o = g.s.addAux({ kind: 'midpoint', a, b: c }, 'O');
  const projection = g.s.addAux({ kind: 'foot-plane', point: k, plane: triple.triple }, 'T');
  if (!g.s.construct(o) || !g.s.construct(projection)) return;
  const axis: LineRef = [apex, o];
  const midpoint = g.register({ kind: 'division', point: o, a, b: c, t: HALF });
  const centre = { kind: 'centre' as const, point: o, square: ring };
  const foot = { kind: 'foot-plane' as const, point: k, foot: projection, plane: base };
  g.s.add({ kind: 'square.centre', square: ring, centre: o }, [{ kind: 'square', cycle: ring }, midpoint]);
  g.s.add({ kind: 'pyramid.height-direction', apex, centre: o, base }, [centre]);
  g.s.add({ kind: 'pyramid.stated-height', apex, centre: o, base }, [centre]);
  g.inPlane(o, base);
  g.s.add({ kind: 'projection.foot-plane', point: apex, foot: o, plane: base }, [member(o, base), normal(axis, base)]);
  g.s.add({ kind: 'projection.division', point: k, a: apex, b: c, foot: projection, firstFoot: o, secondFoot: c, plane: base }, [
    cut,
    { kind: 'foot-plane', point: apex, foot: o, plane: base },
    member(c, base),
    foot,
  ]);
  const projected = g.register({ kind: 'division', point: projection, a: o, b: c, t });
  g.s.add({ kind: 'similarity.parallel-division', vertex: c, first: apex, second: o, point: k, image: projection }, [
    cut,
    projected,
    lengthDemand(...axis),
  ]);
  const fraction = radMul(radAdd(RAD_ONE, t), HALF);
  g.solveDivision({ point: projection, a, b: c }, fraction, [midpoint, projected]);
  g.inDirection(side, base);
  g.nonparallel(hinge, side, [a, b, c]);
  const h = g.parallelMeet(projection, side, hinge, base, 'H', false, false);
  const offset: LineRef = [projection, h];
  const rise: LineRef = [k, projection];
  g.thales(a, [c, b], offset);
  g.s.add({ kind: 'section.scale-length', first: offset, second: [c, b] }, [scale(offset, [c, b], fraction), lengthDemand(...side)]);
  g.s.add({ kind: 'parallel.perpendicular-transfer', first: side, second: offset, normal: hinge }, [
    parallel(side, offset),
    orthogonal(side, hinge),
  ]);
  const planarFoot = { kind: 'foot-line' as const, point: projection, line: hinge, foot: h };
  g.s.add({ kind: 'projection.foot-line', point: projection, line: hinge, foot: h }, [on(h, hinge), orthogonal(offset, hinge)]);
  g.contain(offset, base);
  g.s.add({ kind: 'perpendicular.plane-direction', normal: rise, line: offset, plane: base }, [
    normal(rise, base),
    contained(offset, base),
  ]);
  g.s.add({ kind: 'perpendicular.three', point: k, projection, foot: h, plane: base, line: hinge }, [
    foot,
    member(projection, base),
    contained(hinge, base),
    planarFoot,
  ]);
  g.s.add({ kind: 'metric.pythagoras', at: projection, a: k, b: h }, [
    orthogonal(rise, offset),
    lengthDemand(...rise),
    lengthDemand(...offset),
  ]);
  g.s.add({ kind: 'section.area-parallel-bases', cycle, bases: [hinge, upper], vertex: k, foot: h }, [
    { kind: 'convex-polygon', cycle },
    parallel(hinge, upper),
    on(h, hinge),
    orthogonal([k, h], hinge),
    lengthDemand(...hinge),
    lengthDemand(...upper),
    lengthDemand(k, h),
  ]);
}

/** Propose roles from the native axis, a section hinge and a division on a lateral edge. */
export function extendAxisSectionAltitude(g: TraceBoundaryBuilder, cycle: Cycle, available: number): void {
  if (cycle.length !== 4 || available < 3) return;
  for (const { line, ring, foot, source } of figureStructure(g.base.figure).normals) {
    if (foot !== 'centre' || ring.length !== 4 || source !== 'pyramid-axis') continue;
    const apex = line.find((point) => g.native.some((face) => face.includes(point)) && !ring.includes(point));
    if (!apex) continue;
    for (let i = 0; i < cycle.length; i++) {
      const [x, y, z, w] = [0, 1, 2, 3].map((shift) => cycle[(i + shift) % 4]);
      const upper: LineRef = [z, w];
      for (const [a, b, k] of [
        [x, y, z],
        [y, x, w],
      ]) {
        const division = g.shares.get(k);
        if (!division || (division.a !== apex && division.b !== apex)) continue;
        const c = division.a === apex ? division.b : division.a;
        if (![a, b, c].every((point) => ring.includes(point))) continue;
        const hinge: LineRef = [a, b];
        const right = orthogonal(hinge, [b, c]);
        if (!holds(g.s.snapshot, right) || !holds(g.s.snapshot, parallel(hinge, upper))) continue;
        const cut = g.share(k, apex, c);
        if (radSign(cut.t) <= 0 || radSign(radSub(RAD_ONE, cut.t)) <= 0) continue;
        proveAltitude(g, cycle as Square, ring as Square, hinge, upper, cut);
        return;
      }
    }
  }
}
