/** Small questions the drawings ask of the resolved scene, answered the same way for all of them. */

import type { MeasureScale } from '../../math/dimension';
import { vApprox } from '../../math/vec3';
import { segmentLength } from '../../model/measures';
import type { ResolvedScene, Scene, Segment } from '../../model/types';

/** The vertices of a face by their identifiers — which is what the `pick-face` action expects. */
export function faceCorners(resolved: ResolvedScene, ids: readonly string[]): [number, number, number][] | null {
  const corners: [number, number, number][] = [];
  for (const id of ids) {
    const position = resolved.byId.get(id)?.position;
    if (!position) return null;
    corners.push(vApprox(position));
  }
  return corners;
}

/**
 * The length written beside an edge of the net and of the orthographic drawing.
 *
 * It is the very same `segmentLength` the inspector and the scene label ask, so one
 * edge cannot be written «4√2 см» on one sheet and «4√2 см ≈ 5,6569 см» on another by
 * accident. The short form is chosen here on purpose: these two drawings label every
 * edge at once, and an approximation repeated at each of them would drown the drawing.
 */
export function edgeLengthLabel(resolved: ResolvedScene, scale: MeasureScale, a: string, b: string): string | null {
  const from = resolved.byId.get(a)?.position;
  const to = resolved.byId.get(b)?.position;
  if (!from || !to) return null;
  return segmentLength(from, to, scale, 'exact');
}

/** A scene segment by its pair of ends — needed by both the click and the highlight. */
export function segmentBetween(segments: Scene['segments'], ids: readonly string[]): Segment | undefined {
  return segments.find((s) => (s.a === ids[0] && s.b === ids[1]) || (s.a === ids[1] && s.b === ids[0]));
}
