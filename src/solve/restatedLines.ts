import type { SolutionStep } from './types';

/**
 * A premise that a step restates after an earlier step printed it is dropped, so that a formula
 * stands on the lines of one step only. A step never loses its last line: one that only restates
 * keeps its lines, because its title and note still say something.
 */
export function withoutRestatedLines<T extends Pick<SolutionStep, 'lines'>>(steps: readonly T[]): T[] {
  const written = new Set<string>(),
    definitions = new Map<string, string>();
  return steps.map((step) => {
    const fresh = step.lines.filter((line) => {
      // Only formulas using a rebound scratch symbol change meaning; named incidences remain established.
      const symbol = /^((?:\\[a-z]+|[A-Za-z])(?:_\{[^{}]+\})?)\s*=/.exec(line)?.[1];
      if (symbol) {
        const previous = definitions.get(symbol);
        if (previous !== undefined && previous !== line)
          for (const earlier of written)
            if ((earlier.match(/\\[a-z]+|[A-Za-z](?:_\{[^{}]+\})?/g) ?? ([] as string[])).includes(symbol)) written.delete(earlier);
        definitions.set(symbol, line);
      }
      const keep = !written.has(line);
      written.add(line);
      return keep;
    });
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
