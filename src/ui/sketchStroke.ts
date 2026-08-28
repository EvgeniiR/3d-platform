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
 * there, which is how a stray click that merely missed something leaves nothing behind.
 */
export function simplifyStroke(raw: readonly Pt2[], unitsPerPixel: number): Pt2[] | null {
  const scale = unitsPerPixel > 0 && Number.isFinite(unitsPerPixel) ? unitsPerPixel : 1;
  const spaced: Pt2[] = [];
  for (const point of raw) {
    const last = spaced[spaced.length - 1];
    if (last && Math.hypot(point[0] - last[0], point[1] - last[1]) < MIN_SPACING_PX * scale) continue;
    spaced.push([point[0], point[1]]);
  }
  if (spaced.length < 2) return null;
  return thin(spaced, STROKE_TOLERANCE_PX * scale);
}

/**
 * A smooth *open* Catmull-Rom curve through the stroke — the open counterpart of
 * `smoothClosedPathD` in `sketchCloud.ts`, and the same construction: each span becomes a
 * cubic whose control points come from the neighbours on either side. The two ends have no
 * outer neighbour, so each borrows its own endpoint, which lands the curve on the traced
 * ends exactly rather than easing away from them.
 */
export function smoothOpenPathD(points: readonly Pt2[]): string {
  const n = points.length;
  if (n < 2) return '';
  if (n === 2) return `M ${points[0][0]} ${points[0][1]} L ${points[1][0]} ${points[1][1]}`;
  const at = (i: number): Pt2 => points[Math.min(Math.max(i, 0), n - 1)];
  let d = `M ${at(0)[0]} ${at(0)[1]}`;
  for (let i = 0; i < n - 1; i += 1) {
    const p0 = at(i - 1);
    const p1 = at(i);
    const p2 = at(i + 1);
    const p3 = at(i + 2);
    const c1: Pt2 = [p1[0] + (p2[0] - p0[0]) / 6, p1[1] + (p2[1] - p0[1]) / 6];
    const c2: Pt2 = [p2[0] - (p3[0] - p1[0]) / 6, p2[1] - (p3[1] - p1[1]) / 6];
    d += ` C ${c1[0]} ${c1[1]}, ${c2[0]} ${c2[1]}, ${p2[0]} ${p2[1]}`;
  }
  return d;
}
