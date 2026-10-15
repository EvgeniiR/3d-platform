import { describe, expect, it } from 'vitest';
import { getSolutionMethodSpec } from './methods';
import { TASK_SPECS } from './types';

describe('solution method explanations', () => {
  it('describes the measurement that follows each trace construction', () => {
    for (const task of TASK_SPECS) {
      const description = getSolutionMethodSpec('traces', task.kind).description;
      // Both sections say that the vertices on the edges are found by similarity and what measures them.
      expect(description.includes('находим подобием')).toBe(task.kind === 'section' || task.kind === 'section-kind');
      expect(description.includes('по формулам планиметрии')).toBe(task.kind === 'section');
      expect(description.includes('определяем по координатам найденных вершин')).toBe(task.kind === 'section-kind');
    }
  });
});
