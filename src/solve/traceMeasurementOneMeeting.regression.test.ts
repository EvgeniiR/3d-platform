/** A segment cut by a plane through one parallel trace is presented as a single retained meeting, not refused as unrenderable. */
import { describe, expect, it } from 'vitest';
import { LIBRARY } from '../tasks/library';
import { libraryInput } from '../tasks/libraryCorpus.testSupport';
import { solve } from './solvers';

describe('the plane division by one retained trace meeting', () => {
  it('is solved by the synthetic method in three steps: the meeting, the similarity, the ratio', () => {
    const task = LIBRARY.find((entry) => entry.id === 'supplement1-pyramid-plane-bn-ac')!;
    const outcome = solve(task.kind, { ...libraryInput(task).input, method: 'synthetic' });
    expect(outcome.ok, outcome.ok ? '' : outcome.error).toBe(true);
    if (!outcome.ok) return;
    expect(outcome.solution.argument).toBe('school');
    expect(outcome.solution.answerTex).toBe('SK:KA = 2:1');
    expect(outcome.solution.steps).toHaveLength(3);
    expect(outcome.solution.steps[0].lines[0]).toContain('\\parallel\\alpha');
  });
});
