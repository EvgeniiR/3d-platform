/**
 * The pure part of pointing at a flat drawing (the net and the orthographic drawing).
 *
 * Every function here takes the drawing's targets in its own coordinates (y up) and a map to the
 * screen, and answers which target a pointer in CSS pixels reaches. Which targets there are is
 * the panel's business; how a press picks among them is the same on both drawings, so it lives here
 * once and is tested without a DOM (`flatHitTest.test.ts`). The choice among kinds of object is
 * `chooseFlatObject` in `flatPicking.ts`.
 */
import type { Pt2, Vec } from '../geometry/vec';
import type { SceneObjectSelection } from '../app/selection';
import { canonicalEdgeKey } from '../model/sceneObjects';
import type { ViewBox } from './flatFrame';
import { screenSegmentDistance } from './flat';
import { pointInPolygon } from './polygonHit';
import { segmentScreenHit } from './flatPicking';

/** The drawing's point on the screen (CSS pixels), or null while the canvas cannot say. */
export type ToScreen = (flat: Pt2) => Pt2 | null;

/** The Y axis in SVG grows downwards, in mathematics upwards. The sign is flipped in one place. */
export function toSvg(at: Pt2): Pt2 {
  return [at[0], -at[1]];
}

/** The nearest mark within reach; a tie goes to the one listed first. */
export function nearestMark(
  marks: readonly { pointId: string; at: Pt2 }[],
  pointer: Pt2,
  reach: number,
  toScreen: ToScreen,
): { id: string; distance: number } | null {
  let nearest: { id: string; distance: number } | null = null;
  for (const mark of marks) {
    const screen = toScreen(mark.at);
    if (!screen) continue;
    const distance = Math.hypot(pointer[0] - screen[0], pointer[1] - screen[1]);
    if (distance <= reach && (!nearest || distance < nearest.distance)) nearest = { id: mark.pointId, distance };
  }
  return nearest;
}

/** The nearest thin line target within reach, named by the ids of its ends. */
export function nearestLineTarget(
  targets: readonly { a: string; b: string; from: Pt2; to: Pt2 }[],
  pointer: Pt2,
  reach: number,
  toScreen: ToScreen,
): { a: string; b: string; distance: number } | null {
  let nearest: { a: string; b: string; distance: number } | null = null;
  for (const target of targets) {
    const from = toScreen(target.from);
    const to = toScreen(target.to);
    if (!from || !to) continue;
    const distance = screenSegmentDistance(pointer, from, to);
    if (distance <= reach && (!nearest || distance < nearest.distance)) nearest = { a: target.a, b: target.b, distance };
  }
  return nearest;
}

/** The nearest stroke of a labelled set (a section's sides, the pieces of its arc) within reach. */
export function nearestStroke(
  strokes: readonly { id: string; kind?: 'polygon'; a: Pt2; b: Pt2 }[],
  pointer: Pt2,
  reach: number,
  toScreen: ToScreen,
): { id: string; kind?: 'polygon'; distance: number } | null {
  let nearest: { id: string; kind?: 'polygon'; distance: number } | null = null;
  for (const stroke of strokes) {
    const from = toScreen(stroke.a);
    const to = toScreen(stroke.b);
    if (!from || !to) continue;
    const distance = screenSegmentDistance(pointer, from, to);
    if (distance <= reach && (!nearest || distance < nearest.distance))
      nearest = { id: stroke.id, ...(stroke.kind ? { kind: stroke.kind } : {}), distance };
  }
  return nearest;
}

/** The first area the pointer stands inside. An area with a corner off the screen is skipped whole. */
export function areaContaining(
  areas: readonly { id: string; kind?: 'polygon'; corners: readonly Pt2[] }[],
  pointer: Pt2,
  toScreen: ToScreen,
): { id: string; kind?: 'polygon' } | null {
  for (const area of areas) {
    if (area.corners.length < 3) continue;
    const corners = area.corners.map(toScreen).filter((point): point is Pt2 => point !== null);
    if (corners.length !== area.corners.length) continue;
    if (pointInPolygon(pointer, corners)) return { id: area.id, ...(area.kind ? { kind: area.kind } : {}) };
  }
  return null;
}

/**
 * Where along the nearest candidate the pointer falls, as a place in space.
 *
 * A candidate is a segment drawn at `a`–`b` that stands for `spaceA`–`spaceB`; the share along the
 * drawn segment is carried to space, so a point placed on it reaches the model like one placed from
 * the spatial scene. `candidate` is returned whole for whatever the panel keeps beside it (the net's
 * face). A tie goes to the one listed first.
 */
export function nearestSegmentHit<T extends { a: Pt2; b: Pt2; spaceA: Vec; spaceB: Vec }>(
  candidates: readonly T[],
  pointer: Pt2,
  toScreen: ToScreen,
): { at: Vec; distance: number; candidate: T } | null {
  let nearest: { at: Vec; distance: number; candidate: T } | null = null;
  for (const candidate of candidates) {
    const from = toScreen(candidate.a);
    const to = toScreen(candidate.b);
    if (!from || !to) continue;
    const hit = segmentScreenHit(pointer, from, to, candidate.spaceA, candidate.spaceB);
    if (!nearest || hit.distance < nearest.distance) nearest = { ...hit, candidate };
  }
  return nearest;
}

/** The segment between two points, whichever way round its ends are listed. */
export function findSegmentBetween<T extends { aId: string; bId: string }>(segments: readonly T[], a: string, b: string): T | undefined {
  return segments.find((segment) => (segment.aId === a && segment.bId === b) || (segment.aId === b && segment.bId === a));
}

/** An arc as the short strokes a pointer is measured against. */
export function arcStrokes(
  id: string,
  arc: { center: Pt2; radius: number; from: number; to: number },
  steps = 24,
): { id: string; a: Pt2; b: Pt2 }[] {
  const at = (k: number): Pt2 => {
    const angle = arc.from + (arc.to - arc.from) * (k / steps);
    return [arc.center[0] + arc.radius * Math.cos(angle), arc.center[1] + arc.radius * Math.sin(angle)];
  };
  return Array.from({ length: steps }, (_, index) => ({ id, a: at(index), b: at(index + 1) }));
}

/** The frame after dragging by `dx`, `dy` screen pixels over a canvas of the given size. */
export function panBox(held: ViewBox, dx: number, dy: number, canvas: { width: number; height: number }): ViewBox {
  return {
    ...held,
    x: held.x - (dx * held.w) / canvas.width,
    y: held.y - (dy * held.h) / canvas.height,
  };
}

/** The frame scaled by `factor` about `around` (the frame's centre by default), which stays where it was. */
export function zoomBox(current: ViewBox, factor: number, around?: Pt2): ViewBox {
  const center = around ?? [current.x + current.w / 2, current.y + current.h / 2];
  const w = current.w * factor;
  const h = current.h * factor;
  return {
    x: center[0] - ((center[0] - current.x) * w) / current.w,
    y: center[1] - ((center[1] - current.y) * h) / current.h,
    w,
    h,
  };
}

/** The edge or segment between two points as a selection, once the panel knows the line's own id. */
export function lineSelectionOf(
  segment: { kind: string; aId: string; bId: string; routePoint?: string },
  segmentId: string,
): SceneObjectSelection {
  if (segment.routePoint !== undefined) return { kind: 'point', id: segment.routePoint };
  return segment.kind === 'edge'
    ? { kind: 'edge', key: canonicalEdgeKey(segment.aId, segment.bId), pointIds: [segment.aId, segment.bId] }
    : { kind: 'segment', id: segmentId, pointIds: [segment.aId, segment.bId] };
}
