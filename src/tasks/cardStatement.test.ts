import { describe, expect, it } from 'vitest';
import { createInitialState, reducer } from '../app/store';
import { LIBRARY, libraryStatementText } from './library';
import { statementText } from './statement';

/**
 * A task-book card previews the statement without a document, and the opened statement is
 * written from one. The two must read the same: a card saying «CK : KD» over a statement saying
 * «CK : DK» makes the teacher look for a different problem.
 */
describe('the task-book card and the opened statement', () => {
  it('name every line and face of a library statement the same way', () => {
    const differing: string[] = [];
    for (const task of LIBRARY) {
      const opened = reducer(createInitialState(), { type: 'load-library-task', task });
      const card = libraryStatementText(task);
      const open = statementText(opened);
      if (card !== open) differing.push(`${task.id}\n  card:   ${card}\n  opened: ${open}`);
    }
    expect(differing).toEqual([]);
  });
});
