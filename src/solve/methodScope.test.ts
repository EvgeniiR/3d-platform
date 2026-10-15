import { describe, expect, it } from 'vitest';
import { LIBRARY } from '../tasks/library';
import { libraryInput } from '../tasks/libraryCorpus.testSupport';
import { KIND_METHODS } from './methodSupport';
import { solve } from './solvers';
import type { SolutionMethod, TaskKind } from './types';

const METHODS: readonly SolutionMethod[] = ['coordinate', 'synthetic', 'volume', 'traces'];

describe('a method outside the scope of the kind is refused once, in words', () => {
  const kinds = [...new Set(LIBRARY.map((task) => task.kind))] as TaskKind[];

  it('has a task of every kind to ask', () => {
    expect(kinds.length).toBe(Object.keys(KIND_METHODS).length);
  });

  it.each(kinds)('%s', (kind) => {
    const task = LIBRARY.find((candidate) => candidate.kind === kind)!;
    for (const method of METHODS.filter((candidate) => !KIND_METHODS[kind].includes(candidate))) {
      const outcome = solve(kind, { ...libraryInput(task).input, method });
      expect(outcome.ok, `${kind} / ${method}`).toBe(false);
      if (!outcome.ok) expect(outcome.error.length, `${kind} / ${method}`).toBeGreaterThan(20);
    }
  });
});
