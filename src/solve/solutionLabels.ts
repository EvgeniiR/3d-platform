import { plainName } from '../math/format';
import type { Cue, Solution, SolutionStep } from './types';

/** One reader for explicit plural introductions and legacy singleton declarations. */
export function stepDefinedLabels(step: Pick<SolutionStep, 'defines' | 'definedPoints'>): readonly string[] {
  return (
    step.definedPoints ??
    (step.defines === undefined
      ? []
      : step.defines
          .split(',')
          .map((name) => name.trim())
          .filter(Boolean))
  );
}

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
    stepDefinedLabels(step).forEach(add);
  }
  return labels;
}
