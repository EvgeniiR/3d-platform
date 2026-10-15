import { radToNumber } from '../math/rad';
import { vApprox } from '../math/vec3';
import type { Cue } from '../solve/types';

type Point = readonly [number, number, number];

/** Finite mathematical objects reserve room without rendering or revealing them.
 * Infinite line/plane backgrounds deliberately do not define a finite camera extent.
 */
export function cueFramePoints(cues: readonly Cue[]): Point[] {
  return cues
    .flatMap((cue): Point[] => {
      switch (cue.kind) {
        case 'point':
          return [vApprox(cue.at)];
        case 'segment':
        case 'vector':
          return [vApprox(cue.from), vApprox(cue.to)];
        case 'polygon':
          return cue.points.map(vApprox);
        case 'angle':
          return [vApprox(cue.at), vApprox(cue.toward1), vApprox(cue.toward2)];
        case 'circle': {
          const centre = vApprox(cue.center),
            radius = Math.sqrt(Math.max(0, radToNumber(cue.radiusSq)));
          // Cube corners bound the complete circle for every normal and displaced centre.
          return [-1, 1].flatMap((x) =>
            [-1, 1].flatMap((y) => [-1, 1].map((z) => [centre[0] + x * radius, centre[1] + y * radius, centre[2] + z * radius] as Point)),
          );
        }
        default:
          return [];
      }
    })
    .filter((point) => point.every(Number.isFinite));
}

/** Keep the existing orbit centre and drawing scale; only camera reach can grow. */
export function cueFrameRadius(centre: Point, figureRadius: number, points: readonly Point[]): number {
  return points.reduce((radius, point) => Math.max(radius, Math.hypot(...point.map((x, i) => x - centre[i]))), figureRadius);
}

/**
 * How far from the figure's centre, in radii of its bounding sphere, a step may draw and still
 * be part of the opening frame. Past it the step is a far construction — a dashed copy of the
 * solid attached by an edge, a point at the end of a prolonged trace — and fitting it from
 * the first moment would shrink the figure for every step that does not need the room: in the
 * tetrahedron task of §8, ex. 5 the figure was a third of the canvas wide. Such a step widens
 * the frame when it is revealed instead (`CueFramePreparation`, `Viewport.setCues`).
 */
export const OPENING_REACH = 1.5;

/**
 * The points the opening frame fits besides the figure: the solution's own cues, and every
 * step that stays within `OPENING_REACH` figure radii of the centre.
 */
export function openingFramePoints(
  centre: Point,
  figureRadius: number,
  own: readonly Point[],
  steps: readonly (readonly Point[])[],
): Point[] {
  const near = steps.filter((points) => cueFrameRadius(centre, figureRadius, points) <= figureRadius * OPENING_REACH);
  return [...own, ...near.flat()];
}

/**
 * One preparation per figure; explicit teacher camera intent always wins.
 *
 * A step, or a later solution of the same figure — another method, another route — may draw
 * farther out than the opening frame does (a dashed copy of the solid attached by one of its
 * edges, a point at the end of a prolonged trace). It prepares the view again when it is
 * shown, but only to reach farther: `reach` is the largest frame so far, and what fits in it
 * leaves the camera where it is.
 */
export class CueFramePreparation {
  private prepared = false;
  private teacherView = false;
  private reached = 0;
  reset(): void {
    this.prepared = false;
    this.teacherView = false;
    this.reached = 0;
  }
  chooseView(): void {
    this.teacherView = true;
  }
  prepare(hasGeometry: boolean, reach = 0): boolean {
    if (!hasGeometry) return false;
    if (this.prepared && reach <= this.reached * (1 + 1e-6)) return false;
    this.prepared = true;
    this.reached = Math.max(this.reached, reach);
    return !this.teacherView;
  }
}
