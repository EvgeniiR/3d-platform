/**
 * A plane given through a point parallel to a reference plane, traced on a carrier that holds the point: two parallel planes
 * cut a third along parallel lines, so the reference plane's trace on the carrier gives the direction of the trace through the
 * point. Positions only choose the lines; every incidence, parallel and share is a demand of the retained continuation.
 */
import { crossLines } from '../geometry/cross';
import { vEq, vIsZero, vCross, vSub, type V3 } from '../math/vec3';
import { plainName } from '../math/format';
import { routeLabels, type RouteCode } from './routes';
import { auxLetters } from './traceContext';
import { inPlane } from './traceFaces';
import { carrierRef } from './traceSentences';
import type { KnownPoint } from './planarRatio';
import type { Face, PlaneTrace, TraceContext } from './traceTypes';
import type { Pt } from './types';

type Trace = Extract<PlaneTrace, { ok: true }>;
const meet = (first: readonly [V3, V3], second: readonly [V3, V3]): V3 | null => {
  const crossing = crossLines(first[0], vSub(first[1], first[0]), second[0], vSub(second[1], second[0]));
  return crossing.ok ? crossing.at : null;
};
const collinear = (a: V3, b: V3, c: V3) => vIsZero(vCross(vSub(b, a), vSub(c, a)));

/** The points of the reference plane in the carrier: its own points there, then its lines cut on the carrier's lines in a common face. */
function referencePoints(ctx: TraceContext, carrier: Face, fresh: () => string): KnownPoint[] {
  const reference = ctx.field.parallelTo ?? [];
  const found: KnownPoint[] = reference
    .filter((point) => inPlane(carrier, point.position))
    .map((point): KnownPoint => ({ point, how: { kind: 'vertex' } }));
  for (const face of ctx.read.faces) {
    if (face.plane === carrier.plane) continue;
    const onFace = reference.filter((point) => inPlane(face, point.position));
    const shared = carrier.refs.filter((point) => inPlane(face, point.position));
    for (let i = 0; i < onFace.length; i++)
      for (let j = i + 1; j < onFace.length; j++)
        for (let k = 0; k < shared.length; k++)
          for (let l = k + 1; l < shared.length; l++) {
            const through: [Pt, Pt] = [onFace[i], onFace[j]],
              on: [Pt, Pt] = [shared[k], shared[l]];
            const at = meet([through[0].position, through[1].position], [on[0].position, on[1].position]);
            if (!at || found.some((known) => vEq(known.point.position, at))) continue;
            const name = fresh();
            found.push({
              point: { id: `trace-${name}`, name, position: at },
              how: { kind: 'join', through, on, carrier: carrierRef(face) },
            });
          }
  }
  return found;
}

export function referencePlaneTraces(ctx: TraceContext, carrier: Face, ends: readonly [Pt, Pt], meeting: Pt): Trace[] {
  const point = ctx.field.through[0];
  if (ctx.field.form !== 'parallel-plane' || !inPlane(carrier, point.position)) return [];
  const allocate = auxLetters(ctx);
  const fresh = () => plainName(allocate().display);
  const known = referencePoints(ctx, carrier, fresh);
  const ref = carrierRef(carrier);
  const route: RouteCode = { kind: 'traces', sections: carrier.section ? [carrier.refs.map((corner) => corner.id)] : [] };
  const label = carrier.section ? routeLabels.tracesSections([carrier.name.display]) : routeLabels.tracesFaces();
  const traces: Trace[] = [];
  const parallelName = fresh();
  const trace = (line: [Pt, Pt], points: KnownPoint[]): Trace => ({
    ok: true,
    steps: [],
    line,
    points,
    known: points,
    shape: [],
    carrier: ref,
    route,
    label,
  });
  const offer = (first: KnownPoint, second: KnownPoint, on: [Pt, Pt]) => {
    const [u, v] = [first.point.position, second.point.position];
    const at = meet([on[0].position, on[1].position], [point.position, vSub(point.position, vSub(u, v))]);
    if (!at || vEq(at, point.position)) return;
    const far: KnownPoint = {
      point: { id: `trace-${parallelName}`, name: parallelName, position: at },
      how: {
        kind: 'parallel',
        through: point,
        along: [first.point, second.point],
        on,
        carrier: ref,
        named: [first.point, second.point],
      },
    };
    const line: [Pt, Pt] = [point, far.point];
    traces.push(
      trace(line, [...known, far, { point: meeting, how: { kind: 'join', through: line, on: [ends[0], ends[1]], carrier: ref } }]),
    );
  };
  for (const first of known)
    for (const second of known) {
      if (first === second) continue;
      // The trace through the point is cut on the line from the far end of the ray that carries the first point of the reference trace.
      for (const apex of carrier.refs) {
        const [u, v] = [first.point.position, second.point.position];
        if ([point.position, u, v].some((at) => vEq(at, apex.position)) || !collinear(apex.position, u, point.position)) continue;
        offer(first, second, [apex, second.point]);
      }
    }
  // A reference point on a side through the anchor also gives a pair of similar
  // triangles on opposite sides of the carrier, even when the new meet is outside it.
  for (const edge of carrier.edges) {
    const a = carrier.refs.find((p) => vEq(p.position, edge.from));
    const b = carrier.refs.find((p) => vEq(p.position, edge.to));
    if (!a || !b || collinear(a.position, b.position, point.position)) continue;
    const side = vSub(b.position, a.position);
    for (const first of known) {
      const arm = vSub(first.point.position, point.position);
      if (vIsZero(arm) || !vIsZero(vCross(side, arm))) continue;
      for (const second of known) if (first !== second) offer(first, second, [a, b]);
    }
  }
  return traces;
}
