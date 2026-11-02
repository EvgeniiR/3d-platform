import { describe, expect, it } from 'vitest';
import { LIBRARY } from '../../tasks/library';
import { librarySolve } from '../../tasks/libraryCorpus.testSupport';
// Compare an explicitly named angle up to the order of its rays.
const POINT = /[^\\=\s_](?:_\{[^}]*\})?(?:\^\{\\prime\})?/g;
function angleKey(written: string): string {
  const points = written.match(POINT) ?? [];
  return points.length === 3 ? `${points[1]}|${[points[0], points[2]].sort().join('|')}` : written;
}

describe('one symbol names one angle in a published proof', () => {
  const kinds = ['angle-lines', 'angle-planes', 'angle-line-plane', 'dihedral-edge'];
  const tasks = LIBRARY.filter((task) => kinds.includes(task.kind));
  it.each(tasks.map((task) => task.id))('binds no auxiliary angle symbol to two angles in %s', (id) => {
    const task = tasks.find((candidate) => candidate.id === id)!;
    for (const method of ['synthetic', 'coordinate'] as const) {
      const result = librarySolve(task, method, { scale: null });
      if (!result.ok) continue;
      const bound = new Map<string, Set<string>>();
      for (const line of result.solution.steps.flatMap((s) => s.lines)) {
        const binding = /^(\\[a-z]+)=\\angle ((?:[^\\=\s_]|_\{[^}]*\})+)/.exec(line);
        if (binding) bound.set(binding[1], (bound.get(binding[1]) ?? new Set()).add(angleKey(binding[2])));
      }
      for (const [symbol, angles] of bound) expect(angles.size, `${id} (${method}): ${symbol} names ${[...angles].join(' and ')}`).toBe(1);
    }
  });
});
