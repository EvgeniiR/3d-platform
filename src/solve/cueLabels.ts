import { vEq, type V3 } from '../math/vec3';
import type { Cue, Solution, SolutionStep } from './types';

/**
 * The letters of the points a solution builds, on every step that draws through them.
 *
 * A step is a picture of its own (D-060): it shows what it names and nothing it does not draw. A
 * point the solution builds — a trace, an image, a vertex of the section — is lettered by the step
 * that builds it, and a later step that draws a triangle through it, as «Подобие треугольников FBG
 * и FCT» does through G and T, is read against a drawing on which only F stood. The class cannot
 * find a letter that the picture does not carry. So the letter is added wherever a step draws a
 * corner or an end at a built point and does not letter it itself — after the step that first
 * letters it: a step that comes before the point is built has nothing to name yet.
 *
 * A point of the scene (`stored`) is lettered on the figure and is never the solution's to letter.
 */
export function letterBuiltPoints(solution: Solution, stored: readonly V3[]): Solution {
  const built: { at: V3; label: string; from: number }[] = [];
  solution.steps.forEach((step, index) => {
    for (const cue of step.cues) {
      if (cue.kind !== 'point' || !cue.label || stored.some((place) => vEq(place, cue.at))) continue;
      if (!built.some((known) => known.label === cue.label && vEq(known.at, cue.at)))
        built.push({ at: cue.at, label: cue.label, from: index });
    }
  });
  if (built.length === 0) return solution;
  const steps = solution.steps.map((step, index): SolutionStep => {
    const drawn = step.cues.flatMap(cornersOf);
    const missing = built.filter(
      ({ at, from }) =>
        index > from && drawn.some((corner) => vEq(corner, at)) && !step.cues.some((cue) => cue.kind === 'point' && vEq(cue.at, at)),
    );
    if (missing.length === 0) return step;
    return { ...step, cues: [...step.cues, ...missing.map(({ at, label }): Cue => ({ kind: 'point', at, label, color: 'aux' }))] };
  });
  return { ...solution, steps };
}

/** The corners and ends a cue draws through. */
function cornersOf(cue: Cue): readonly V3[] {
  return cue.kind === 'segment' ? [cue.from, cue.to] : cue.kind === 'polygon' ? cue.points : [];
}
