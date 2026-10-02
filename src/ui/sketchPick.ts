/**
 * Point-in-polygon picking for the “Sketch” plane clouds.
 *
 * Lives apart from `SketchPanel.tsx` for the same reason `sketchCloud.ts` does: it is
 * arithmetic, not markup, and a `.tsx` module cannot be reached by the node-environment
 * unit suite at all (see `sketchCloud.ts`'s own doc comment). A nested cloud that could
 * never be selected reached manual review the same way the wobble amplitude did — every
 * assertion about clouds passed while the smaller one sat dead beneath a bigger one.
 */

import { smoothClosedPoints } from './sketchCloud';

type Pt2 = [number, number];

/** True when `point` sits inside the closed `polygon` (even-odd ray-crossing rule). */
export function insidePolygon(point: Pt2, polygon: readonly Pt2[]): boolean {
  let inside = false;
  for (let i = 0, j = polygon.length - 1; i < polygon.length; j = i, i += 1) {
    const [xi, yi] = polygon[i];
    const [xj, yj] = polygon[j];
    const crosses = (yi > point[1]) !== (yj > point[1])
      && point[0] < ((xj - xi) * (point[1] - yi)) / (yj - yi) + xi;
    if (crosses) inside = !inside;
  }
  return inside;
}

/**
 * The area enclosed by `polygon`, by the shoelace formula — exact for any simple polygon,
 * convex or not, unlike a bounding-box approximation (a long, thin cloud can have a large
 * box and a small true area, and the reverse for a nearly-round one).
 */
export function polygonArea(polygon: readonly Pt2[]): number {
  let twice = 0;
  for (let i = 0, j = polygon.length - 1; i < polygon.length; j = i, i += 1) {
    twice += polygon[j][0] * polygon[i][1] - polygon[i][0] * polygon[j][1];
  }
  return Math.abs(twice) / 2;
}

/**
 * Which plane cloud a tap at `point` hits, among `blobs` — the SMALLEST of the clouds that
 * contain the point, by true area (`polygonArea`), not the last one drawn.
 *
 * A textbook page nests clouds routinely — a small plane cut out of a larger one — and the
 * larger cloud is drawn first so the smaller sits visibly on top of it. Picking "the last
 * one whose outline contains the point" (`SketchPanel`'s original `blobAt`) silently
 * inverts that: a big cloud drawn after a small one swallows every point the small one
 * ever occupied, and the small one becomes permanently unreachable. Picking the smallest
 * containing cloud instead keeps every cloud reachable everywhere it is the topmost shape
 * on screen — which, for one cloud properly nested inside another, is exactly its whole
 * area, and for the big one, everywhere outside the small one.
 *
 * Ties (equal area) keep whichever was drawn last, matching how a plain click without
 * nesting already behaved: the last-drawn cloud renders on top, so it is the reasonable
 * default when area alone cannot decide.
 */
export function pickBlob<B extends { path: readonly Pt2[] }>(point: Pt2, blobs: readonly B[]): B | null {
  let best: { blob: B; area: number } | null = null;
  for (let i = blobs.length - 1; i >= 0; i -= 1) {
    const blob = blobs[i];
    const outline = smoothClosedPoints(blob.path);
    if (!insidePolygon(point, outline)) continue;
    const area = polygonArea(outline);
    if (!best || area < best.area) best = { blob, area };
  }
  return best?.blob ?? null;
}

export interface BlobLabelTarget<B> {
  blob: B;
  bounds: { minX: number; minY: number; maxX: number; maxY: number };
  /**
   * Whether the label's own anchor sits outside the cloud it belongs to — the teacher
   * carried its letter out onto open paper (`X offset`/`Y offset`), so it is ink in its own
   * right rather than decoration lying inside its owner.
   *
   * A property of the *label*, deliberately, not of the pointer. Asking instead whether
   * the click landed outside the cloud made every label foreground the moment its box
   * poked past the outline it sits in, and the cloud underneath then lost clicks nobody
   * aimed at its letter. `objectsInRect` in `SketchPanel` asks the same question of the
   * marquee, so both must be handed the same answer rather than each deriving one.
   */
  exterior: boolean;
}

/**
 * A label carried outside its own cloud is explicit foreground ink, even when it overlaps
 * another cloud. Otherwise geometry owns the point and preserves smallest-containing
 * selection; labels that remain inside their owner are only the final fallback.
 */
export function pickBlobWithLabelTargets<B extends { path: readonly Pt2[] }>(
  point: Pt2,
  blobs: readonly B[],
  labels: readonly BlobLabelTarget<B>[],
  radius: number,
): B | null {
  const hitsLabel = ({ bounds }: BlobLabelTarget<B>): boolean => (
    point[0] >= bounds.minX - radius && point[0] <= bounds.maxX + radius
    && point[1] >= bounds.minY - radius && point[1] <= bounds.maxY + radius
  );
  for (let index = labels.length - 1; index >= 0; index -= 1) {
    const target = labels[index];
    if (target.exterior && hitsLabel(target)) return target.blob;
  }
  const containing = pickBlob(point, blobs);
  if (containing) return containing;
  for (let index = labels.length - 1; index >= 0; index -= 1) {
    if (hitsLabel(labels[index])) return labels[index].blob;
  }
  return null;
}

/** The point of segment `from`–`to` nearest to `point`, and the distance to it. */
function nearestOnSegment(point: Pt2, from: Pt2, to: Pt2): { point: Pt2; distance: number } {
  const dx = to[0] - from[0];
  const dy = to[1] - from[1];
  const lengthSq = dx * dx + dy * dy;
  if (lengthSq < 1e-12) return { point: from, distance: Math.hypot(point[0] - from[0], point[1] - from[1]) };
  const t = Math.max(0, Math.min(1, ((point[0] - from[0]) * dx + (point[1] - from[1]) * dy) / lengthSq));
  const spot: Pt2 = [from[0] + dx * t, from[1] + dy * t];
  return { point: spot, distance: Math.hypot(point[0] - spot[0], point[1] - spot[1]) };
}

/**
 * Where a plane cloud's Greek letter is written: the outline's own centroid, nudged away
 * from any line that would otherwise pass directly under it.
 *
 * A textbook plane's label sits at the middle of the cloud by default — but a trace lying
 * *in* the plane is drawn solid, exactly like every other segment (`sketchPresets.ts`'s
 * own doc comment), and a wide, flat cloud's trace naturally runs close to that same
 * middle. `plane-perpendiculars`' own `A₁B₁` came out directly under the centroid this way,
 * the label sitting on top of the line — found only by rendering the preset and looking,
 * not by an assertion (see `docs/architecture.md`, “Sketch”). The general rule fixes it
 * for every configuration at once rather than hand-placing one preset's label: when the
 * plain centroid sits closer than `clearance` to some line, the label steps away from the
 * nearest one along the direction already carried by "how far off-centre it already is"
 * (the vector from the line to the centroid) — falling back to that line's own
 * perpendicular only for the degenerate case of a line passing exactly through the
 * centroid (a fixed fallback direction, "straight up" say, would fail exactly when the
 * offending line already runs straight up: nudging along a line the anchor sits on top of
 * never gains any distance from it). A handful of iterations (never more than the loop's
 * own bound) chases a second offending line the same way, so a cloud crossed by more than
 * one trace still clears all of them.
 */
export function blobLabelAnchor(path: readonly Pt2[], lines: readonly { a: Pt2; b: Pt2 }[], clearance: number): Pt2 {
  let anchor: Pt2 = path.reduce<Pt2>(
    (acc, point) => [acc[0] + point[0] / path.length, acc[1] + point[1] / path.length],
    [0, 0],
  );
  for (let iteration = 0; iteration < 4; iteration += 1) {
    let nearest: { point: Pt2; distance: number; line: { a: Pt2; b: Pt2 } } | null = null;
    for (const line of lines) {
      const hit = nearestOnSegment(anchor, line.a, line.b);
      if (!nearest || hit.distance < nearest.distance) nearest = { ...hit, line };
    }
    if (!nearest || nearest.distance >= clearance) break;
    let dx = anchor[0] - nearest.point[0];
    let dy = anchor[1] - nearest.point[1];
    const length = Math.hypot(dx, dy);
    if (length < 1e-9) {
      const ldx = nearest.line.b[0] - nearest.line.a[0];
      const ldy = nearest.line.b[1] - nearest.line.a[1];
      const llen = Math.hypot(ldx, ldy);
      [dx, dy] = llen < 1e-9 ? [0, 1] : [-ldy / llen, ldx / llen];
    } else {
      dx /= length;
      dy /= length;
    }
    const move = clearance - nearest.distance + clearance * 0.15;
    anchor = [anchor[0] + dx * move, anchor[1] + dy * move];
  }
  return anchor;
}
