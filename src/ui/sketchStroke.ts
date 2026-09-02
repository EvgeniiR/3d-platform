/**
 * Geometry of the «Карандаш» freehand stroke: thinning the raw pointer trail down to
 * what is worth storing, and turning what is stored into a curve rather than a chain of
 * facets.
 *
 * Apart from `SketchPanel.tsx` for the same reason `sketchCloud.ts` is: this is
 * arithmetic, and the things that go wrong with it — a stroke stored as two thousand
 * points because a hand moved slowly, a curve with visible corners where the pointer
 * events happened to land — are properties of the numbers, testable directly and
 * invisible to any assertion about markup.
 */

import { tessellatedPathD, tessellateCatmullRom } from './sketchCurve';

type Pt2 = [number, number];

/**
 * How far, in sketch units *per pixel*, a point may sit from the line its neighbours
 * already describe before it earns a place in the stored stroke — multiplied by the
 * caller's current units-per-pixel, so the tolerance is a constant on screen (about a
 * pixel) whatever the zoom. Below this the point is redrawing a line that is already
 * there: a raw trail is mostly such points, and every one of them is stored in the
 * document, saved, loaded and diffed for undo forever after.
 */
export const STROKE_TOLERANCE_PX = 1;

/** Points closer together than this (again in pixels) are the pointer standing still; only the first is kept. */
const MIN_SPACING_PX = 0.6;

/**
 * How far the pointer must actually travel, in pixels, before the trail counts as a mark
 * somebody meant to draw. The spacing filter alone is not that test: a click carrying a
 * pixel of hand tremor clears it twice over and used to leave a stroke about one pixel
 * long — nothing visible on the paper, and a selectable object stored in the document
 * for good, which is exactly what a hidden object must never be.
 *
 * Measured along the trail rather than from its start to its end, because a freehand mark
 * may very well come back to where it began — a hand-drawn circle does. The default is the
 * mouse's own click slop, so no deliberate mark can fall below it; `SketchPanel` passes the
 * slop of the pointer actually in use, which is larger for a finger.
 */
export const MIN_STROKE_TRAVEL_PX = 5;

function travelled(points: readonly Pt2[]): number {
  let total = 0;
  for (let index = 1; index < points.length; index += 1) {
    total += Math.hypot(points[index][0] - points[index - 1][0], points[index][1] - points[index - 1][1]);
  }
  return total;
}

function distanceToSegment(p: Pt2, a: Pt2, b: Pt2): number {
  const dx = b[0] - a[0];
  const dy = b[1] - a[1];
  const lengthSquared = dx * dx + dy * dy;
  if (lengthSquared < 1e-18) return Math.hypot(p[0] - a[0], p[1] - a[1]);
  const t = Math.min(1, Math.max(0, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / lengthSquared));
  return Math.hypot(p[0] - (a[0] + dx * t), p[1] - (a[1] + dy * t));
}

/**
 * Ramer–Douglas–Peucker, iteratively rather than by recursion: a stroke can carry a few
 * thousand raw points, and the worst case for this algorithm — a trail that is nearly a
 * straight line with one far point at each end of every split — recurses once per point.
 */
function thin(points: readonly Pt2[], tolerance: number): Pt2[] {
  if (points.length <= 2) return points.map(([x, y]): Pt2 => [x, y]);
  const keep = new Array<boolean>(points.length).fill(false);
  keep[0] = true;
  keep[points.length - 1] = true;
  const pending: [number, number][] = [[0, points.length - 1]];
  while (pending.length > 0) {
    const [from, to] = pending.pop() as [number, number];
    let worst = -1;
    let worstAt = -1;
    for (let index = from + 1; index < to; index += 1) {
      const offset = distanceToSegment(points[index], points[from], points[to]);
      if (offset > worst) {
        worst = offset;
        worstAt = index;
      }
    }
    if (worstAt < 0 || worst <= tolerance) continue;
    keep[worstAt] = true;
    pending.push([from, worstAt], [worstAt, to]);
  }
  return points.filter((_, index) => keep[index]).map(([x, y]): Pt2 => [x, y]);
}

/**
 * The stroke as it will be stored: the raw pointer trail with everything that only
 * repeats what its neighbours already say removed.
 *
 * `unitsPerPixel` converts both thresholds from screen pixels into the sketch's own
 * coordinates, so a stroke traced while zoomed in is thinned no more aggressively than
 * the same gesture traced while zoomed out — the teacher's hand moved the same distance
 * on the glass either way.
 *
 * Never fewer than the two points a stroke needs to exist; `null` when even that is not
 * there, or when the pointer never travelled `minTravelPx` in total — the two ways a stray
 * click that merely missed something leaves nothing behind.
 */
export function simplifyStroke(
  raw: readonly Pt2[],
  unitsPerPixel: number,
  minTravelPx: number = MIN_STROKE_TRAVEL_PX,
): Pt2[] | null {
  const scale = unitsPerPixel > 0 && Number.isFinite(unitsPerPixel) ? unitsPerPixel : 1;
  const spaced: Pt2[] = [];
  for (const point of raw) {
    const last = spaced[spaced.length - 1];
    if (last && Math.hypot(point[0] - last[0], point[1] - last[1]) < MIN_SPACING_PX * scale) continue;
    spaced.push([point[0], point[1]]);
  }
  if (spaced.length < 2) return null;
  const floor = Number.isFinite(minTravelPx) && minTravelPx > 0 ? minTravelPx : MIN_STROKE_TRAVEL_PX;
  if (travelled(spaced) < floor * scale) return null;
  return thin(spaced, STROKE_TOLERANCE_PX * scale);
}

/** The shared Catmull–Rom tessellation used by rendering, picking, bounds and marquee. */
export function smoothOpenPoints(points: readonly Pt2[]): Pt2[] {
  return tessellateCatmullRom(points, false);
}

/**
 * A smooth *open* Catmull-Rom curve through the stroke. The two ends borrow their own
 * endpoint, so the curve lands on the teacher's traced ends exactly.
 */
export function smoothOpenPathD(points: readonly Pt2[]): string {
  return tessellatedPathD(points, false);
}