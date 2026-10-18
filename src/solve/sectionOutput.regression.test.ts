import { describe, expect, it } from 'vitest';
import { LIBRARY } from '../tasks/library';
import { solve } from './solvers';
import type { Solution } from './types';
import { libraryInput, supportedLibraryMethods } from '../tasks/libraryCorpus.testSupport';

/**
 * Area and kind-of-section tasks share construction steps. These snapshots guard the
 * library explanations for every supported advertised pair, including coordinate-frame choices and
 * the order in which coordinates and section measurements are derived. Each task and method
 * has a text file of its own under `__snapshots__/sectionOutput/`, so a change of wording
 * shows only the tasks it touches. The input is the one the board builds (`libraryInput`).
 */
function readable(solution: Solution): string {
  const steps = solution.steps.map((step, index) =>
    [
      `${index + 1}. ${step.title}  [${step.id}]`,
      ...step.lines.map((line) => `   ${line}`),
      ...(step.note ? [`   note: ${step.note}`] : []),
    ].join('\n'),
  );
  return [
    `question: ${solution.question}`,
    `answer: ${solution.answerTex}`,
    `warnings: ${solution.warnings.length === 0 ? 'none' : solution.warnings.join(' | ')}`,
    '',
    ...steps,
    '',
  ].join('\n');
}

describe('the section task output is stable', () => {
  const rows = LIBRARY.filter((task) => task.kind === 'section').flatMap((task) =>
    supportedLibraryMethods(task).map((method) => [`${task.id} / ${method}`, task, method] as const),
  );

  it('has section tasks to guard', () => expect(rows.length).toBeGreaterThan(10));

  it.each(rows)('%s', async (_id, task, method) => {
    const result = solve(task.kind, { ...libraryInput(task).input, method });
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    await expect(readable(result.solution)).toMatchFileSnapshot(`__snapshots__/sectionOutput/${task.id}.${method}.txt`);
  });
});
