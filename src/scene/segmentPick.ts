/**
 * Picking a line by screen position, not by the volume of an invisible tube around it.
 *
 * A line has no extent for a ray to hit. A tube of a fixed world radius was wide on a large
 * figure and thin on a small one: a press 11 px beside a dashed hidden segment went to the solid
 * edge next to it because the edge's tube was the nearer one along the ray, while a press 13 px
 * from a hidden edge hit nothing at all. A point and the outline of a round body are searched on
 * screen with the radius of the pointer kind (`pickRadiusPx`); a line is searched the same way, so
 * that "how far may I miss" is one number for everything on the drawing (D-073).
 *
 * Every line that is drawn is a candidate, solid or dashed: a dashed line is on the drawing and
 * is clicked there. Among the candidates the one under the pointer wins, then the one nearest to
 * it; only where two lines are equally under the pointer — they cross on screen, or meet at a
 * vertex — the nearer to the viewer wins, which is the one that is not hidden by the body.
 */

import type { Vec } from '../geometry/vec';

/** A line, in the scene's coordinates: a segment, or the stretch a continued line is drawn over. */
export interface PickSpan {
  id: string;
  a: Vec;
  b: Vec;
  route?: true;
}

/** Where a scene point lands on screen (CSS pixels of the canvas) and how far it is from the viewer. */
interface Projected {
  x: number;
  y: number;
  depth: number;
}

/** The drawing's camera; `null` for a point that has no place on the screen. */
export type Project = (point: Vec) => Projected | null;

export interface SegmentChoice {
  id: string;
  /** Screen distance from the pointer to the line, in pixels. */
  distance: number;
}

/**
 * Half the thickness of a drawn line. A pointer within it is on the line: to whatever else
 * is near, the pointer is no closer than that, so the choice among lines that are all under
 * the pointer falls to depth and not to a sub-pixel difference in distance.
 */
export const ON_LINE_PX = 3;

/**
 * Whether a mark takes a press that is `lineDistance` pixels from the nearest line, or `null` when no line is near.
 * A tick stands across the very line it speaks of, so the middle of that line is on the line first: the mark
 * takes the press only where it is clear of the line's stroke, at the ends of its strokes.
 */
export function markTakesPress(lineDistance: number | null): boolean {
  return lineDistance === null || lineDistance > ON_LINE_PX;
}

/** Depths are considered equal within this fraction: otherwise the choice jitters for no reason. */
const DEPTH_EPSILON = 1e-3;

export function chooseSegment(
  spans: readonly PickSpan[],
  project: Project,
  at: readonly [number, number],
  radius: number,
): SegmentChoice | null {
  let best: { span: PickSpan; reach: number; depth: number; choice: SegmentChoice } | null = null;

  for (const span of spans) {
    const from = project(span.a);
    const to = project(span.b);
    if (!from || !to) continue;
    const dx = to.x - from.x;
    const dy = to.y - from.y;
    const lengthSq = dx * dx + dy * dy;
    const share = lengthSq > 1e-12 ? Math.min(1, Math.max(0, ((at[0] - from.x) * dx + (at[1] - from.y) * dy) / lengthSq)) : 0;
    const distance = Math.hypot(from.x + share * dx - at[0], from.y + share * dy - at[1]);
    if (distance > radius) continue;
    const reach = Math.max(0, distance - ON_LINE_PX);
    const depth = from.depth + (to.depth - from.depth) * share;
    if (best && !better(reach, depth, span.id, best)) continue;
    best = { span, reach, depth, choice: { id: span.id, distance } };
  }

  return best?.choice ?? null;
}

function better(reach: number, depth: number, id: string, current: { span: PickSpan; reach: number; depth: number }): boolean {
  if (Math.abs(reach - current.reach) > 1e-9) return reach < current.reach;
  const scale = Math.max(Math.abs(depth), Math.abs(current.depth), 1);
  if (Math.abs(depth - current.depth) > scale * DEPTH_EPSILON) return depth < current.depth;
  return id < current.span.id;
}
