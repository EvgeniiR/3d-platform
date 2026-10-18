import {
  renderTraceView,
  renderMissingStart,
  renderCarrierWords,
  renderMembership,
  type TracePremiseEvent,
  type TraceLandingEvent,
  type TraceCarrierRole,
  type TraceMembershipEvent,
  type TraceEdgePlaceEvent,
} from './templates/traceRelations';
import { displayName } from '../math/format';
import { radIsZero, radSign } from '../math/rad';
import { type V3, vDot, vEq, vSub } from '../math/vec3';
import { type CarrierRef } from './planarRatio';
import { type GivenPlane, type StepView } from './types';
import { Face, FaceEdge, Introduced, PremiseDirection, TraceContext } from './traceTypes';
import { onLine, withinSegment } from './traceFaces';

/**
 * The sentences and the premise argument that several trace steps share: how a point is said to belong
 * to a face, a plane or the line of an edge, and the argument of a trace whose direction the
 * definition fixes (a parallel to a given line).
 */

/**
 * The argument of a trace whose direction the definition fixes (D1, D2): its lines after
 * the known point's membership, its sentence, the premise drawn beside it, and the line
 * the title calls it parallel to. When the figure's edge the premise is parallel to passes
 * through the point, the trace is that edge, and the title names the premise instead.
 */
export function premiseEvent(direction: PremiseDirection, face: Face, a: Introduced, trace: string): TracePremiseEvent {
  const { premise, along, parallelFace, reason } = direction;
  const shifted = along && !onLine(along, a.at);
  return {
    kind: 'premise-trace',
    premise,
    face: { name: face.name },
    a: { label: a.label },
    trace,
    reference: shifted ? along.name : premise.name,
    segment: shifted ? along : premise,
    support: along
      ? { kind: 'along-edge', along, reason }
      : parallelFace
        ? { kind: 'parallel-face', face: { name: parallelFace.name, vertices: parallelFace.vertices }, reason }
        : premise.plane
          ? { kind: 'plane-intersection' }
          : { kind: 'contained-line' },
  };
}
/**
 * Why a trace drawn parallel to `reference` lands where it does, when the figure's own
 * parallelograms say so.
 *
 * A section through two parallel and equal edges is a parallelogram (`standardSections`), so
 * its two diagonal sides are parallel: the reference is one of them, and the other one,
 * lying in the plane the trace is drawn in, has the trace's direction. If the trace ends at
 * a vertex it is that other diagonal, and the sentence is all the landing needs. A trace that
 * ends at a point `X` on the line of an edge says nothing more here: where `X` lies is the
 * similarity of the triangles of the trace (`traceSimilarity.ts`), argued once, where the point
 * is placed. Null when the figure offers no such section.
 */
export function parallelogramLandingEvent(
  ctx: TraceContext,
  face: Face,
  a: Introduced,
  reference: { from: V3; to: V3 },
  end: Introduced | null,
): TraceLandingEvent | null {
  const same = (p: V3, q: V3, r: V3, s: V3): boolean => (vEq(p, r) && vEq(q, s)) || (vEq(p, s) && vEq(q, r));
  const inFace = (at: V3): boolean => radIsZero(vDot(face.plane.normal, vSub(at, face.vertices[0])));
  for (const section of [...ctx.sections, ...ctx.alphaSections]) {
    if (section === face || !section.section?.parallelogram) continue;
    const diagonals = section.edges.filter((edge) => edge.diagonal);
    const given = diagonals.find((edge) => same(edge.from, edge.to, reference.from, reference.to));
    const other = diagonals.find((edge) => edge !== given);
    if (diagonals.length !== 2 || !given || !other || !inFace(other.from) || !inFace(other.to)) continue;
    if (!end) continue;
    // The trace is the diagonal itself.
    if ((vEq(other.from, a.at) && vEq(other.to, end.at)) || (vEq(other.to, a.at) && vEq(other.from, end.at)))
      return { fact: section.section.fact, section: section.name, other: other.name, given: given.name };
  }
  return null;
}

/**
 * What a plane given by parallelism lacks for a first trace, in the words of its own
 * definition: no two of its points in one face, and no premise line in the plane of a face
 * holding one of them, nor parallel by the figure to such a face's edge.
 */
export function missingStart(field: GivenPlane, onSurface: boolean): string {
  return renderMissingStart(
    field.through.map((point) => displayName(point.name)),
    onSurface,
  );
}

/**
 * Each step of the walk stands on one face plane — the trace is argued inside it — so the
 * step is read face on: the face in true shape, its trace a line of it (D-060).
 */
export function onFace(face: Face): StepView {
  return renderTraceView({ ...carrierEvent(face), normal: face.plane.normal, anchor: face.vertices[0] });
}

/** The plane in a sentence, after «в плоскости»: «грани BCC₁B₁», «сечения BDD₁B₁». */
export function carrierWords(face: Face): string {
  return renderCarrierWords(carrierEvent(face));
}

/** The plane as the planar ratio engine takes it; a diagonal section of a prism is a parallelogram by definition. */
export function carrierRef(face: Face): CarrierRef {
  return {
    kind: face.section ? 'section' : 'face',
    points: face.refs,
    ...(face.section && !face.section.auxiliary ? { diagonal: true as const } : {}),
    ...(face.section?.parallelogram ? { parallelogram: face.section.parallelogram } : {}),
  };
}

/**
 * The edge of `face` whose line carries the point, or null for a vertex and for a given
 * point lying on the face itself. A point found on the line of one edge may be offered to
 * a face through another edge of that face whose line also passes through it, so the
 * edge is looked up on the face being argued about rather than copied from the point.
 */
function edgeIn(intro: Introduced, face: Face): FaceEdge | null {
  if (intro.vertex) return null;
  const where = intro.given?.memberships.get(face.index);
  if (where) return where.kind === 'edge' || where.kind === 'edge-line' ? where.edge : null;
  const own =
    face.edges.find((candidate) => intro.onEdge?.key === candidate.key) ?? face.edges.find((candidate) => onLine(candidate, intro.at));
  if (own) return own;
  // A point a diagonal section found on a diagonal of this face.
  const diagonal = intro.onEdge?.diagonal ? intro.onEdge : null;
  return diagonal && face.vertices.some((v) => vEq(v, diagonal.from)) && face.vertices.some((v) => vEq(v, diagonal.to)) ? diagonal : null;
}

/**
 * Where a point found on the line of an edge lies outside the edge itself, the text says so: the
 * formula `X ∈ AB` is about the line, and the point is on its extension, beyond one end.
 */
export function carrierEvent(face: Face): TraceCarrierRole {
  return { name: face.name, section: !!face.section, ...(face.section?.auxiliary ? { auxiliary: true as const } : {}) };
}
export function edgePlaceEvent(intro: Introduced, face: Face): TraceEdgePlaceEvent | null {
  const edge = edgeIn(intro, face);
  return edge
    ? {
        point: intro.label,
        edge: edge.name,
        diagonal: !!edge.diagonal,
        beyond: withinSegment(edge, intro.at)
          ? null
          : radSign(vDot(vSub(intro.at, edge.from), vSub(edge.to, edge.from))) < 0
            ? edge.fromName
            : edge.toName,
      }
    : null;
}
export function membershipEvent(intro: Introduced, face: Face): TraceMembershipEvent {
  const edge = edgeIn(intro, face);
  return {
    point: intro.label,
    carrier: carrierEvent(face),
    place: intro.vertex
      ? { kind: 'vertex' }
      : edge
        ? { kind: withinSegment(edge, intro.at) ? 'edge' : 'edge-line', edge: edge.name, diagonal: !!edge.diagonal }
        : { kind: 'face' },
  };
}
export function membershipLine(intro: Introduced, face: Face): string {
  return renderMembership(membershipEvent(intro, face));
}
