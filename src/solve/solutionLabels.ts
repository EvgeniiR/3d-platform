import { plainName } from '../math/format';
import type { Cue, Solution } from './types';

/**
 * The labels of the points a solution writes, in the form a scene names a point.
 *
 * A step that builds a point — a section's corner, a meeting point, a foot — gives it a letter
 * the scene does not hold, and says it in its cues and in the point it `defines`. A point the
 * teacher draws while the solution is shown must not take one of those letters, or the class
 * could not tell the point on the drawing from the point in the step (D-024).
 */
export function solutionPointLabels(solution: Solution | null | undefined): ReadonlySet<string> {
  const labels = new Set<string>();
  if (!solution) return labels;
  const add = (name: string | undefined): void => {
    if (name) labels.add(plainName(name));
  };
  const fromCues = (cues: readonly Cue[]): void => {
    for (const cue of cues) if (cue.kind === 'point') add(cue.label);
  };
  fromCues(solution.cues);
  for (const step of solution.steps) {
    fromCues(step.cues);
    add(step.defines);
  }
  return labels;
}
