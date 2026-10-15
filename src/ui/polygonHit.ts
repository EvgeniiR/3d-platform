/**
 * Is this screen point inside the polygon? An even-odd ray cast along +x, crossings counted,
 * so any simple polygon works, convex or not.
 *
 * Shared by the projection's picking and the sketch's, and kept in `ui/` on purpose: the
 * sketch stays apart from the exact model and from `src/geometry` (see «Sketch»).
 */
export function pointInPolygon(point: readonly [number, number], corners: readonly (readonly [number, number])[]): boolean {
  let inside = false;
  for (let i = 0, j = corners.length - 1; i < corners.length; j = i, i += 1) {
    const [xi, yi] = corners[i];
    const [xj, yj] = corners[j];
    if (yi > point[1] === yj > point[1]) continue;
    if (point[0] < ((xj - xi) * (point[1] - yi)) / (yj - yi) + xi) inside = !inside;
  }
  return inside;
}
