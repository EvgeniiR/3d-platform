import { plainName } from '../math/format';
import { radDiv, radIsZero, radSign } from '../math/rad';
import { type V3, vDot, vEq, vSub } from '../math/vec3';
import { nameLabel } from './helpers';
import { type PointHow } from './planarRatio';
import { type Cue, type Pt, type SolutionStep } from './types';
import { Face, FaceEdge, Introduced, Origin, WalkState } from './traceTypes';
import { pointKey, withinSegment } from './traceFaces';
import { carrierRef } from './traceSentences';

/**
 * The board a walk draws on: the letters of its points (the task's own, the figure's, then fresh
 * auxiliary ones), the cues every step repeats, and the provenance of each point in the planar ratio
 * engine's terms.
 */

/** The points introduced since the last step was pushed belong to that step: it is where the class first meets them. */
export function stamp(w: WalkState, step: SolutionStep): void {
  for (const entry of w.built) entry.point.stepId ??= step.id;
}

export function outline(face: Face): Cue {
  return { kind: 'polygon', points: face.vertices, color: 'aux' };
}

export function previousSides(w: WalkState): Cue[] {
  return w.foundSides.map(([from, to]) => ({ kind: 'segment', from, to, color: 'result' }));
}

export function pointCue(intro: Introduced, color: Cue['color']): Cue {
  return {
    kind: 'point',
    at: intro.at,
    label: intro.label.display,
    color,
  };
}

/** The farthest two of the points standing on one line — exactly, by the sign of a dot product. */
export function extremes(points: readonly Introduced[], direction: V3): [Introduced, Introduced] {
  let lo = points[0];
  let hi = points[0];
  for (const point of points) {
    if (radSign(vDot(vSub(point.at, lo.at), direction)) < 0) lo = point;
    if (radSign(vDot(vSub(point.at, hi.at), direction)) > 0) hi = point;
  }
  return [lo, hi];
}

export function introduce(w: WalkState, at: V3, onEdge: FaceEdge | undefined, origin?: Origin): Introduced {
  const key = pointKey(at);
  const existing = w.onBoard.get(key);
  if (existing) return existing;
  const vertex = w.ctx.vertexKeys.has(key);
  const scene = w.ctx.known.find((point) => vEq(point.position, at));
  // A letter the caller has given to this place (the meeting point of a segment with α) is used wherever the walk reaches it.
  const named = w.ctx.names.find((entry) => vEq(entry.at, at));
  const label = scene ? nameLabel(scene.name) : (w.ctx.labelAt.get(key) ?? (named ? nameLabel(named.name) : w.allocateAux()));
  const intro: Introduced = { at, key, label, vertex, ...(vertex ? {} : { onEdge }), ...(origin ? { origin } : {}) };
  w.onBoard.set(key, intro);
  // A point on a face diagonal is never a corner of the section: the corners lie on edges.
  if (onEdge)
    w.built.push({
      point: {
        at,
        label,
        edge: [onEdge.from, onEdge.to],
        kind: vertex ? 'vertex' : !onEdge.diagonal && withinSegment(onEdge, at) ? 'corner' : 'aux',
      },
      intro,
    });
  return intro;
}

function ptAt(w: WalkState, at: V3): Pt {
  const named = w.ctx.known.find((point) => vEq(point.position, at)) ?? w.premisePoints.find((point) => vEq(point.position, at));
  if (named) return named;
  const name = plainName(w.onBoard.get(pointKey(at))?.label.display ?? '');
  return { id: `trace-${name}`, name, position: at };
}

export function ptOf(w: WalkState, intro: Introduced): Pt {
  return intro.given?.point ?? ptAt(w, intro.at);
}

/** The trace a point was found on, as the planar engine reads it. */
export function traceHow(w: WalkState, origin: Origin): Extract<PointHow, { kind: 'join' | 'parallel' }> {
  const on: [Pt, Pt] = [ptAt(w, origin.on.from), ptAt(w, origin.on.to)];
  const carrier = carrierRef(origin.carrier);
  return origin.line.kind === 'join'
    ? { kind: 'join', through: [ptOf(w, origin.line.through[0]), ptOf(w, origin.line.through[1])], on, carrier }
    : {
        kind: 'parallel',
        through: ptOf(w, origin.line.through),
        along: [ptAt(w, origin.line.along[0]), ptAt(w, origin.line.along[1])],
        on,
        carrier,
        named: [ptAt(w, origin.line.named[0]), ptAt(w, origin.line.named[1])],
      };
}

export function howOf(w: WalkState, intro: Introduced): PointHow | null {
  if (intro.vertex) return { kind: 'vertex' };
  if (intro.given) {
    // A given point is the statement's point of an edge line; one inside a face is none.
    const where = [...intro.given.memberships.values()].find((entry) => entry.kind === 'edge' || entry.kind === 'edge-line');
    if (!where || !('edge' in where)) return null;
    const { from, to } = where.edge;
    const leg = vSub(to, from);
    const axis = (['x', 'y', 'z'] as const).find((key) => !radIsZero(leg[key]))!;
    const share = radDiv(vSub(intro.at, from)[axis], leg[axis]);
    return share === null ? null : { kind: 'given', on: [ptAt(w, from), ptAt(w, to)], share };
  }
  return intro.origin ? traceHow(w, intro.origin) : null;
}
