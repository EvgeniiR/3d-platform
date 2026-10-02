/** A displayed segment's numeric location, before the shared exact placement policy. */
import type { StatementReference } from '../app/document';
import type { OperandKind } from '../app/selection';
import type { Pt2, Vec } from '../geometry/vec';

export function segmentScreenHit(pointer: Pt2, from: Pt2, to: Pt2, a: Vec, b: Vec): { at: Vec; distance: number } {
  const dx = to[0] - from[0];
  const dy = to[1] - from[1];
  const lengthSq = dx * dx + dy * dy;
  const share = lengthSq > 1e-12 ? Math.max(0, Math.min(1, ((pointer[0] - from[0]) * dx + (pointer[1] - from[1]) * dy) / lengthSq)) : 0;
  return {
    at: a.map((value, axis) => value + (b[axis] - value) * share) as unknown as Vec,
    distance: Math.hypot(from[0] + share * dx - pointer[0], from[1] + share * dy - pointer[1]),
  };
}

/**
 * Which drawn object a press on a flat drawing names.
 *
 * The net and the orthographic drawing hit-test the same way and used to keep two copies
 * of this rule; it lives here once, and with it the one thing that varies — what a press
 * is *allowed* to name. While an action over several objects is waiting for an operand,
 * the platform has asked for a definite kind, and the objects that cannot answer stop
 * taking the press: otherwise a circle whose contour runs close to the side it touches
 * wins a press aimed at that side, and the teacher is refused for pointing exactly where
 * they were asked to. It is the rule `setPickOrder` already applies in the spatial scene
 * for every other capture (D-042), said once for the flat drawings too.
 *
 * `wanted` is null in ordinary work: then nothing is filtered and the nearest drawn thing
 * wins, as before (D-073).
 */
export type FlatPick =
  | { kind: 'circle'; id: string }
  | { kind: 'section'; id: string }
  | { kind: 'point'; id: string }
  | { kind: 'body'; id: string }
  | { kind: 'face'; refs: readonly string[] }
  | { kind: 'line'; a: string; b: string };

/** Is this screen point inside the polygon? A ray cast along +x, crossings counted. */
export function pointInPolygon(point: Pt2, corners: readonly Pt2[]): boolean {
  let inside = false;
  for (let i = 0, j = corners.length - 1; i < corners.length; j = i, i += 1) {
    const [xi, yi] = corners[i];
    const [xj, yj] = corners[j];
    if ((yi > point[1]) === (yj > point[1])) continue;
    if (point[0] < ((xj - xi) * (point[1] - yi)) / (yj - yi) + xi) inside = !inside;
  }
  return inside;
}

export function chooseFlatObject(
  reference: StatementReference | null,
  circle: { id: string; distance: number } | null,
  section: { id: string; distance: number } | null,
  line: { distance: number } | null,
  wanted: readonly OperandKind[] | null,
  /**
   * The section the pointer stands *inside*, when it stands inside one.
   *
   * An area, not a thin target: every line and point over the cut is reached first, and
   * only a press that lands on nothing thinner asks what region it fell in. There the cut
   * comes before the face it is drawn over, because that is what the teacher is looking
   * at — the rule the spatial scene applies among its fills (D-092).
   */
  sectionArea: { id: string } | null = null,
): FlatPick | null {
  const wants = (kind: OperandKind): boolean => wanted === null || wanted.includes(kind);
  // A round solid answers no request over several objects, so while one is waiting it is
  // not a target at all; a section is one only for a request that names it.
  const free = wanted === null;
  /*
   * A point takes the press whether or not it is what was asked for. It is a distinct,
   * visible object: hitting it and being told “a line is required” is honest, while letting the
   * press fall through would either say nothing or, in the spatial scene, hand it to one
   * of the edges meeting at that vertex — chosen by nothing the teacher can see.
   */
  const point = reference?.kind === 'point' ? reference : null;
  const circleHit = wants('circle') ? circle : null;
  const sectionHit = wants('section') ? section : null;
  const lineRef = reference?.kind === 'line' && wants('line') ? reference : null;
  const lineHit = lineRef ? line : null;

  if (circleHit && !point && (!lineHit || circleHit.distance + 0.01 < lineHit.distance)) {
    return { kind: 'circle', id: circleHit.id };
  }
  if (sectionHit && !point
    && (!lineHit || sectionHit.distance + 0.01 < lineHit.distance)
    && (!circleHit || sectionHit.distance + 0.01 < circleHit.distance)) {
    return { kind: 'section', id: sectionHit.id };
  }
  if (point) return { kind: 'point', id: point.pointId };
  if (lineRef) return { kind: 'line', a: lineRef.a, b: lineRef.b };
  // Nothing thin was hit: the press names the region it landed in, and the cut drawn over
  // the surface comes before the surface.
  if (sectionArea && wants('section')) return { kind: 'section', id: sectionArea.id };
  if (!reference) return null;
  if (reference.kind === 'body') return free ? { kind: 'body', id: reference.bodyId } : null;
  if (reference.kind === 'face') return wants('face') ? { kind: 'face', refs: reference.refs } : null;
  return null;
}
