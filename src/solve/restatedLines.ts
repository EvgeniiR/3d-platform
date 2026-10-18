import type { SolutionStep } from './types';

/**
 * A premise that a step restates after an earlier step printed it is dropped, so that a formula
 * stands on the lines of one step only. A step never loses its last line: one that only restates
 * keeps its lines, because its title and note still say something.
 */
export function withoutRestatedLines<T extends Pick<SolutionStep, 'lines'>>(steps: readonly T[]): T[] {
  const written = new Set<string>();
  return steps.map((step) => {
    const fresh = step.lines.filter((line) => !written.has(line));
    const lines = fresh.length > 0 ? fresh : step.lines;
    lines.forEach((line) => written.add(line));
    return lines.length === step.lines.length ? step : { ...step, lines };
  });
}

/** The second step under one title reads «Title (2)», the third «Title (3)»: the walkthrough's counter is never the only difference between two steps. */
export function withDistinctTitles<T extends Pick<SolutionStep, 'title'>>(steps: readonly T[]): T[] {
  const used = new Set(steps.map((step) => step.title));
  const count = new Map<string, number>();
  return steps.map((step) => {
    const seen = (count.get(step.title) ?? 0) + 1;
    count.set(step.title, seen);
    if (seen === 1) return step;
    let ordinal = seen,
      title = `${step.title} (${ordinal})`;
    while (used.has(title)) title = `${step.title} (${++ordinal})`;
    used.add(title);
    return { ...step, title };
  });
}
