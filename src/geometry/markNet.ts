/**
 * The teacher's marks on a net.
 *
 * A net lays the faces out in a plane, each by an isometry, so a piece of a mark that stands on points lying in one
 * face is drawn on that face as it is: the face carries the points over, and the piece is shaped again in the sheet's
 * plane. A piece whose points are not in one face (an angle across an edge, a diagonal through the body) has no place on
 * the sheet and is left out; the face shows what lies on it, as it does for a segment (`surfaceSegments`).
 */

import { partStrokes, type MarkPart } from '../scene/markShapes';
import { insideConvex } from './polygon2';
import { dot, type Pt2, type Vec } from './vec';
import { spaceToFlat, type Unfolding } from './unfold';

export interface SurfaceMarkStroke {
  /** The mark this stroke belongs to; one mark has strokes on as many faces as it has pieces. */
  markId: string;
  face: number;
  stroke: Pt2[];
}

/** The strokes of the marks on the sheet: every piece on every face that holds all its points. */
export function surfaceMarkStrokes(
  unfolding: Unfolding,
  marks: readonly { id: string; parts: readonly MarkPart[]; size: number }[],
): SurfaceMarkStroke[] {
  const result: SurfaceMarkStroke[] = [];
  for (const mark of marks) {
    for (const part of mark.parts) {
      for (const [index, face] of unfolding.faces.entries()) {
        const flat = part.points.map((point) => spaceToFlat(face, point));
        if (flat.some((point) => point === null || !insideConvex(face.flat, point))) continue;
        // The piece is shaped again on the sheet, in its plane: a heading is carried over by the face's axes.
        const lifted = flat.map((point) => [(point as Pt2)[0], (point as Pt2)[1], 0] as Vec);
        const carried =
          part.kind === 'chevrons'
            ? {
                ...part,
                points: lifted as [Vec, Vec],
                heading: [dot(part.heading, face.frame.ex), dot(part.heading, face.frame.ey), 0] as Vec,
              }
            : { ...part, points: lifted as never };
        for (const stroke of partStrokes(carried as MarkPart, mark.size)) {
          result.push({ markId: mark.id, face: index, stroke: stroke.map((point): Pt2 => [point[0], point[1]]) });
        }
      }
    }
  }
  return result;
}
