/**
 * Geometry of the «Набросок» plane cloud — the freehand blob a textbook draws for an
 * unspecified plane.
 *
 * It lives apart from `SketchPanel.tsx` because it is arithmetic, not markup: two visual
 * defects in this shape reached a manual look-over while every assertion stayed green
 * (see `docs/architecture.md`, «Набросок»), and a `.tsx` module cannot be reached by the
 * node-environment unit suite at all. Here the rules below are testable directly.
 */

/**
 * A point of the outline. Mutable on purpose, unlike `geometry/vec`'s readonly `Pt2`:
 * this is exactly the element type of `SketchBlob['path']` in the document model, and
 * the path travels straight into it.
 */
type Pt2 = [number, number];

/**
 * The freehand unevenness of the outline — deterministic, never `Math.random`, so the
 * same drag always yields the same cloud and a saved lesson reopens unchanged.
 *
 * The amplitude sits between two failed extremes, both found only by rendering the shape
 * and looking, not by an assertion (`docs/architecture.md`, «Набросок»). The original
 * ~44% radial excursion cut hollows into the outline and threw out spikes: the cloud read
 * as a blot, not a plane. An over-correction down to ~7% went too far the other way: at
 * that amplitude the curve reads as a clean ellipse with a barely-visible tremor, which
 * contradicts the very thing this module's own name and doc comment promise — «неровная
 * рукописная кривая вместо эллипса». The three harmonics below sum to a 27% peak
 * excursion, and — since the three rarely all peak together — the curve's actual radius
 * ranges roughly from 76% to 124% of the mean around a full turn: enough that every
 * rendered preset visibly wobbles, flatter and rounder in places rather than a uniform
 * circle, while the lowest-frequency term (0.13, three lobes per turn) still sets the
 * outline's overall shape and the two higher-frequency terms only add texture on top of
 * it, so the result stays one gently wavy oval — never a hollow cut into it or a spike
 * thrown out of it — rather than fracturing into a star.
 */
export function wobble(t: number): number {
  return 1 + 0.13 * Math.sin(t * 3 + 1.3) + 0.09 * Math.sin(t * 5 + 0.4) + 0.05 * Math.sin(t * 9 + 2.1);
}

/** The largest value `wobble` takes; the outline is normalised by it so it fits the drag. */
export const WOBBLE_MAX = 1 + 0.13 + 0.09 + 0.05;

/** The smallest half-extent a cloud gets, so a degenerate drag still leaves something visible. */
const MIN_HALF_EXTENT = 1;

/** How many points the outline is sampled at before it is smoothed into a curve. */
const STEPS = 14;

/**
 * The closed outline of a plane cloud, fitted into the rectangle of one drag — from where
 * the gesture started to where it ended, like any «drag out to the size you want» tool.
 *
 * Width and height come from the drag separately rather than one from the other: a plane
 * in a textbook is drawn wide and flat, and a height derived from the length of a
 * diagonal drag produced a cloud the full height of the canvas. For the same reason the
 * outline is not rotated to the direction of the gesture — on every diagram of the
 * reference the plane lies horizontally, and rotating a diagonal drag carried the cloud
 * far outside what the teacher had traced.
 */
export function cloudPath(start: Pt2, end: Pt2): Pt2[] {
  const cx = (start[0] + end[0]) / 2;
  const cy = (start[1] + end[1]) / 2;
  // Normalising by `WOBBLE_MAX` keeps the outermost point of the outline exactly on the
  // boundary of the drag: the cloud fills the traced place and not a pixel more.
  const a = Math.max(Math.abs(end[0] - start[0]) / 2, MIN_HALF_EXTENT) / WOBBLE_MAX;
  const b = Math.max(Math.abs(end[1] - start[1]) / 2, MIN_HALF_EXTENT) / WOBBLE_MAX;
  const path: Pt2[] = [];
  for (let i = 0; i < STEPS; i += 1) {
    const t = (i / STEPS) * Math.PI * 2;
    path.push([cx + a * wobble(t) * Math.cos(t), cy + b * wobble(t + 10) * Math.sin(t)]);
  }
  return path;
}

/** A smooth closed Catmull-Rom curve through the outline — freehand, not a polygon. */
export function smoothClosedPathD(points: readonly Pt2[]): string {
  const n = points.length;
  if (n < 3) return '';
  const at = (i: number): Pt2 => points[((i % n) + n) % n];
  let d = `M ${at(0)[0]} ${at(0)[1]}`;
  for (let i = 0; i < n; i += 1) {
    const p0 = at(i - 1);
    const p1 = at(i);
    const p2 = at(i + 1);
    const p3 = at(i + 2);
    const c1: Pt2 = [p1[0] + (p2[0] - p0[0]) / 6, p1[1] + (p2[1] - p0[1]) / 6];
    const c2: Pt2 = [p2[0] - (p3[0] - p1[0]) / 6, p2[1] - (p3[1] - p1[1]) / 6];
    d += ` C ${c1[0]} ${c1[1]}, ${c2[0]} ${c2[1]}, ${p2[0]} ${p2[1]}`;
  }
  return `${d} Z`;
}
