import { radToNumber } from '../math/rad';
import { vApprox } from '../math/vec3';
import type { Cue } from '../solve/types';

type Point = readonly [number, number, number];

/** Finite mathematical objects reserve room without rendering or revealing them.
 * Infinite line/plane backgrounds deliberately do not define a finite camera extent.
 */
export function cueFramePoints(cues: readonly Cue[]): Point[] {
  return cues.flatMap((cue): Point[] => {
    switch (cue.kind) {
      case 'point': return [vApprox(cue.at)];
      case 'segment': case 'vector': return [vApprox(cue.from), vApprox(cue.to)];
      case 'polygon': return cue.points.map(vApprox);
      case 'angle': return [vApprox(cue.at), vApprox(cue.toward1), vApprox(cue.toward2)];
      case 'circle': {
        const centre = vApprox(cue.center), radius = Math.sqrt(Math.max(0, radToNumber(cue.radiusSq)));
        // Cube corners bound the complete circle for every normal and displaced centre.
        return [-1, 1].flatMap(x => [-1, 1].flatMap(y => [-1, 1].map(z =>
          [centre[0] + x * radius, centre[1] + y * radius, centre[2] + z * radius] as Point)));
      }
      default: return [];
    }
  }).filter(point => point.every(Number.isFinite));
}

/** Keep the existing orbit centre and drawing scale; only camera reach can grow. */
export function cueFrameRadius(centre: Point, figureRadius: number, points: readonly Point[]): number {
  return points.reduce((radius, point) => Math.max(radius, Math.hypot(...point.map((x, i) => x - centre[i]))), figureRadius);
}

/** One preparation per figure; explicit teacher camera intent always wins. */
export class CueFramePreparation {
  private prepared = false;
  private teacherView = false;
  reset(): void { this.prepared = false; this.teacherView = false; }
  chooseView(): void { this.teacherView = true; }
  prepare(hasGeometry: boolean): boolean {
    if (!hasGeometry || this.prepared) return false;
    this.prepared = true;
    return !this.teacherView;
  }
}
