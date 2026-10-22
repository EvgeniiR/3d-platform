import type { SolutionStep } from './types';

/** Repeated derivations have the same formula and the same local scalar definitions. */
export function repeatedProofLines(
  steps: readonly Pick<SolutionStep, 'id' | 'lines'>[],
  summaries: ReadonlySet<string> = new Set(),
): readonly { line: string; first: number; second: number }[] {
  const at = new Map<string, number>(),
    definitions = new Map<string, string>(),
    found: { line: string; first: number; second: number }[] = [];
  const repeatable = /^\\alpha|^\\vec e|^[A-Z](?:_\{\d\})?=\(|\\subset\\alpha|\\parallel\s*\\alpha|^\\cos|^S|^p=|^h|^t=/;
  steps.forEach((step, index) => {
    if (summaries.has(step.id)) return;
    for (const line of step.lines) {
      const symbol = /^((?:\\[a-z]+|[A-Za-z])(?:_\{[^{}]+\})?)\s*=/.exec(line)?.[1];
      if (symbol) {
        const previous = definitions.get(symbol);
        if (previous !== undefined && previous !== line)
          for (const earlier of at.keys())
            if (earlier.match(/\\[a-z]+|[A-Za-z](?:_\{[^{}]+\})?/g)?.includes(symbol)) at.delete(earlier);
        definitions.set(symbol, line);
      }
      if (line.length < 14 || repeatable.test(line) || !/[=\\]/.test(line)) continue;
      const first = at.get(line);
      if (first !== undefined && first !== index) found.push({ line, first, second: index });
      else at.set(line, index);
    }
  });
  return found;
}
