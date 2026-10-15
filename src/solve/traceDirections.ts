import { displayName, plainName } from '../math/format';
import { radIsZero } from '../math/rad';
import { type V3, vDot, vEq, vSub } from '../math/vec3';
import { parallelSegmentsReason } from './figureParallels';
import { nameLabel, type PolygonLabel } from './helpers';
import { Direction, Face, NAME_ORDER, PremiseDirection, Segment, TraceContext } from './traceTypes';
import { inPlane, joinNames } from './traceFaces';

/**
 * What can fix the direction of a trace on a face: a premise line of the definition, a segment of the
 * cutting plane between vertices, or a face parallel to it — each with the reason the figure gives.
 */

function templateIndex(ctx: TraceContext, at: V3): number {
  return ctx.figure?.vertices.findIndex((v) => vEq(v, at)) ?? -1;
}

function vertexName(ctx: TraceContext, index: number): string {
  const at = ctx.figure?.vertices[index];
  const point = at && ctx.known.find((candidate) => vEq(candidate.position, at));
  return point ? displayName(point.name) : '';
}

export function segmentName(ctx: TraceContext, p: V3, q: V3): PolygonLabel {
  const [first, second] = [p, q].map((at) => ctx.known.find((point) => vEq(point.position, at))!.name);
  return NAME_ORDER.compare(plainName(first), plainName(second)) <= 0
    ? joinNames([nameLabel(first), nameLabel(second)])
    : joinNames([nameLabel(second), nameLabel(first)]);
}

function segmentsParallel(ctx: TraceContext, first: Segment, second: Segment): string | null {
  return ctx.figure
    ? parallelSegmentsReason(
        ctx.figure,
        [templateIndex(ctx, first.from), templateIndex(ctx, first.to)],
        [templateIndex(ctx, second.from), templateIndex(ctx, second.to)],
        (index) => vertexName(ctx, index),
      )
    : null;
}

export function inAlpha(ctx: TraceContext, p: V3): boolean {
  return radIsZero(vDot(ctx.alpha.normal, vSub(p, ctx.alpha.point)));
}

/**
 * The directions the definition fixes on `face` by itself (D1, D2): a premise line lying
 * in the face's plane — α meets that plane in a line parallel to it — or a premise
 * between vertices that the figure makes parallel to an edge of the face. They need no
 * trace drawn before them, which is what lets one given point start the construction.
 */
export function premiseDirections(ctx: TraceContext, face: Face): PremiseDirection[] {
  const found: PremiseDirection[] = [];
  for (const premise of ctx.premises) {
    if (inPlane(face, premise.from) && inPlane(face, premise.to)) {
      found.push({ kind: 'premise', premise, along: null, parallelFace: null, reason: null });
      continue;
    }
    if (templateIndex(ctx, premise.from) >= 0 && templateIndex(ctx, premise.to) >= 0) {
      for (const along of face.edges) {
        const reason = segmentsParallel(ctx, premise, along);
        if (reason) found.push({ kind: 'premise', premise, along, parallelFace: null, reason });
      }
    }
    for (const { other, reason } of ctx.parallelFaces.get(face.index) ?? []) {
      if (inPlane(other, premise.from) && inPlane(other, premise.to))
        found.push({ kind: 'premise', premise, along: null, parallelFace: other, reason });
    }
  }
  return found;
}

/**
 * What fixes the direction of the trace on `face`: first the definition's own premises,
 * then a trace already known elsewhere — a segment of α between vertices parallel to an
 * edge of the face, or a face parallel to this one. The carrier is the face whose trace
 * supplies the line; `usable` says which carriers count.
 */
export function directionsFor(ctx: TraceContext, face: Face, usable: (carrier: Face) => boolean): Direction[] {
  const found: Direction[] = [...premiseDirections(ctx, face)];
  for (const { chord: edge, owners } of ctx.alphaChords) {
    if (inPlane(face, edge.from) && inPlane(face, edge.to)) continue;
    for (const along of face.edges) {
      const reason = segmentsParallel(ctx, edge, along);
      if (!reason) continue;
      for (const carrier of owners) if (usable(carrier)) found.push({ kind: 'line', carrier, reason, edge, along });
    }
  }
  for (const { other, reason } of ctx.parallelFaces.get(face.index) ?? [])
    if (usable(other)) found.push({ kind: 'faces', carrier: other, reason });
  return found;
}
