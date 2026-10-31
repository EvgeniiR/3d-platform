import { describe, expect, it } from 'vitest';
import { findLibraryTask } from '../../tasks/library';
import { measureTask } from '../bench/optimality';

/**
 * Sections whose boundary the boundary producer finds and whose kind or area the measure producer certifies from the
 * classified polygon and the direction relations of the figure. Each is proved without a general-purpose tool.
 */
const CERTIFIED = [
  'supplement1-prism-parallel-bcc1',
  'supplement1-prism-kind-parallel-bcc1',
  'supplement1-cube-parallel-aa1c1c',
  'school-pyramid4-parallel-midsection',
  'supplement1-box-a1d1k',
  'supplement1-prism-kb1c1',
];

describe('section measure producer', () => {
  it.each(CERTIFIED)(
    '%s is proved with no extra tool',
    (id) => {
      const task = findLibraryTask(id);
      expect(task, id).toBeDefined();
      const row = measureTask(task!);
      expect(['optimal', 'too-long'], id).toContain(row.verdict);
      expect(row.extraTools, id).toEqual([]);
    },
    60_000,
  );
});
