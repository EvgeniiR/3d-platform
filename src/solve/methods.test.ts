import { describe, expect, it } from 'vitest';
import { getSolutionMethodSpec } from './methods';
import { TASK_SPECS } from './types';

describe('solution method explanations', () => {
  it('describes the coordinate measurement that follows each trace construction', () => {
    for (const task of TASK_SPECS) {
      const description = getSolutionMethodSpec('traces', task.kind).description;
      expect(description.includes('векторного произведения')).toBe(task.kind === 'section');
      expect(description.includes('«Геометрический»')).toBe(task.kind === 'section' || task.kind === 'section-kind');
      expect(description.includes('определяем его вид по координатам')).toBe(task.kind === 'section-kind');
    }
  });
});
