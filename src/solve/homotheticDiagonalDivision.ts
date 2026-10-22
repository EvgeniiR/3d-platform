/**
 * A plane through equal-share points of the rays of one vertex A meets the diagonal of a native face at A
 * (the face has A, the two ends of rays u and v, and the fourth vertex P) at the midpoint of the section's chord
 * scaled onto that diagonal: the chord MN is parallel to uv, so the midpoint L of MN lies on the median A-O of
 * the triangle A u v and divides it as M divides A u; O also bisects the diagonal AP of the parallelogram.
 */
import { RAD_ONE, radDiv, radFromInt, radMul, radSign, radSub, type Rad } from '../math/rad';
import { vEq } from '../math/vec3';
import { freezeSnapshot } from './claim/identity';
import { resolvePoint } from './claim/truth';
import type { LineRef, RuleBinding, Square, Triple } from './claim/types';
import { nativeFaceShape } from './measures/crossingCentres';
import type { MeasureQuestion } from './measures/types';
import { homotheticCarrier } from './planning/planeCarrier';
import { prepareSectionSource } from './sections/prepare';
import { TraceBoundaryBuilder, member, nc } from './sections/traceBoundaryBuilder';
import { planeDivisionParagraphs } from './parallelPlaneDivision';
import { solvePreparedPlaneDivision } from './traceSchoolContinuation';
import type { MethodSolveOutcome, SolveInput } from './types';

const HALF_SHARE = radDiv(RAD_ONE, radFromInt(2))!;

export function prepareHomotheticDiagonalDivision(kind: 'segment-plane-ratio' | 'segment-plane-length', input: SolveInput) {
  if (input.route || (input.method !== 'synthetic' && input.method !== 'traces')) return null;
  const admitted = prepareSectionSource(input, 'section');
  if (admitted.status !== 'ready') return null;
  const { base, context } = admitted;
  const alpha = base.section!.plane;
  const carrier = homotheticCarrier(base, alpha);
  const [from] = input.slots.from,
    [to] = input.slots.to;
  if (!carrier || ![from, to].every((p) => base.points[p.id] && vEq(resolvePoint(base, p.id)!, p.position))) return null;
  const apex = carrier.apex,
    far = from.id === apex ? to.id : to.id === apex ? from.id : null;
  if (!far) return null;
  const g = new TraceBoundaryBuilder(base, base.section!);
  // The diagonal of a native parallelogram face from the apex, whose two sides are rays of the carrier.
  const face = g.native.find((cycle) => cycle.length === 4 && cycle.includes(apex) && cycle.indexOf(far) === (cycle.indexOf(apex) + 2) % 4);
  if (!face) return null;
  const at = face.indexOf(apex);
  const [, u, p, v] = [0, 1, 2, 3].map((step) => face[(at + step) % 4]);
  const first = carrier.rays.find((ray) => ray.image === u),
    second = carrier.rays.find((ray) => ray.image === v);
  if (!first || !second || p !== far) return null;
  const t = carrier.share,
    share: Rad = radMul(t, HALF_SHARE);
  // The meeting lies inside the diagonal only for a share of the diagonal strictly between 0 and 1.
  if (radSign(share) <= 0 || radSign(radSub(RAD_ONE, share)) <= 0) return null;
  const m = first.through,
    n = second.through;
  const triangle: Triple = [apex, u, v];
  g.noncollinearTriangle(triangle);
  const dm = g.share(m, apex, u),
    dn = g.share(n, apex, v);
  // The chord MN is parallel to uv with the shared coefficient.
  g.s.add({ kind: 'section.thales-converse', apex, first: [u, v], second: [m, n] }, [nc(triangle), dm, dn]);
  const o = g.s.addAux({ kind: 'midpoint', a: u, b: v }, 'O'),
    l = g.s.addAux({ kind: 'midpoint', a: m, b: n }, 'L');
  if (!g.s.construct(o) || !g.s.construct(l) || o === l) return null;
  const dOuter = g.register(g.s.division(o)!),
    dInner = g.register(g.s.division(l)!);
  g.s.add({ kind: 'section.midline-median', apex, outer: [u, v], inner: [m, n], outerPoint: o, innerPoint: l }, [
    { kind: 'parallel-triangles', first: [apex, m, n], second: [apex, u, v], scale: t },
    dOuter,
    dInner,
  ]);
  g.register({ kind: 'division', point: l, a: apex, b: o, t });
  // The diagonals of the native parallelogram bisect each other: O is the midpoint of AP as well.
  const shape = nativeFaceShape(g.s, face);
  if (!shape) return null;
  g.s.add({ kind: 'section.diagonal-midpoints', cycle: face as Square, point: o }, [shape, dOuter]);
  g.register({ kind: 'division', point: o, a: apex, b: p, t: HALF_SHARE });
  const viaMedian = g.divisionScale(l, apex, o),
    viaDiagonal = g.divisionScale(o, apex, p);
  const composed = g.compose([apex, l], [apex, o], [apex, p], viaMedian, viaDiagonal);
  const meeting = g.asDivision(l, apex, p, share, composed);
  // L is a point of the chord MN, so of the section plane.
  g.s.add({ kind: 'incidence.affine', point: l, carrier: { kind: 'plane', plane: alpha } }, [dInner, member(m, alpha), member(n, alpha)]);
  const question: MeasureQuestion =
    kind === 'segment-plane-ratio'
      ? { kind: 'segment-ratio', numerator: [from.id, l], denominator: [l, to.id] }
      : { kind: 'segment-length', segment: [from.id, l] };
  if (kind === 'segment-plane-length' && !g.s.ensureLength(from.id, to.id)) return null;
  const target: Extract<RuleBinding, { kind: 'measure.trace-meeting' }> = {
    kind: 'measure.trace-meeting',
    point: l,
    a: from.id,
    b: to.id,
    plane: alpha,
    measure: kind === 'segment-plane-ratio' ? 'ratio' : 'length',
  };
  g.s.add(target, [
    meeting,
    member(l, alpha),
    ...(kind === 'segment-plane-length' ? [{ kind: 'length-sq' as const, segment: [from.id, to.id] as LineRef }] : []),
  ]);
  const { id: _planningId, ...snapshotInput } = g.s.snapshot;
  const snapshot = freezeSnapshot({ ...snapshotInput, admission: base.admission, section: base.section });
  return {
    status: 'ready' as const,
    snapshot,
    context,
    question,
    demands: g.s.demands,
    names: {},
    target,
    route: { kind: 'traces' as const, sections: [] },
  };
}

export function homotheticDiagonalDivision(
  kind: 'segment-plane-ratio' | 'segment-plane-length',
  input: SolveInput,
): MethodSolveOutcome | null {
  const prepared = prepareHomotheticDiagonalDivision(kind, input);
  return prepared
    ? solvePreparedPlaneDivision(prepared, 'homothetic-plane.diagonal', {
        id: 'homothetic-plane-diagonal',
        partition: planeDivisionParagraphs,
        split: (block) => [block.applications.map((a) => a.id)],
      })
    : null;
}
