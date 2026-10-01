import type { V3 } from '../math/vec3';
import { readPlaneRef, type PlaneRef } from '../model/planeRef';
import type { Cue } from '../solve/types';

/**
 * What lights up on a drawing when the teacher points at a plane given by parallelism —
 * «(K, L ∥ SC)» in a chip or in the statement — and the cut it makes is not on the drawing.
 *
 * The points it goes through, the lines it is parallel to (as segments), and, for a plane
 * parallel to another, that plane's own points as an unfilled polygon. Never a polygon over
 * all of the plane's refs: they are a description, not the vertices of any figure. A
 * construction that cannot be read lights nothing.
 */
export function planeFieldCues(ref: PlaneRef, positionOf: (id: string) => V3 | undefined): Cue[] {
  const def = readPlaneRef(ref);
  if (typeof def === 'string') return [];
  const cues: Cue[] = [];
  const point = (id: string) => {
    const at = positionOf(id);
    if (at) cues.push({ kind: 'point', at, color: 'focus' });
  };
  const segment = ([a, b]: readonly [string, string]) => {
    const from = positionOf(a);
    const to = positionOf(b);
    if (from && to) cues.push({ kind: 'segment', from, to, color: 'focus' });
  };
  switch (def.form) {
    case 'points':
      return [];
    case 'parallel-line':
      def.points.forEach(point);
      segment(def.line);
      break;
    case 'parallel-lines':
      point(def.point);
      def.lines.forEach(segment);
      break;
    case 'parallel-plane': {
      point(def.point);
      const corners = def.plane.map(positionOf).filter((at): at is V3 => at !== undefined);
      if (corners.length === def.plane.length) cues.push({ kind: 'polygon', points: corners, color: 'focus' });
      break;
    }
  }
  return cues;
}
