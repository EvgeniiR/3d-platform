import { describe, expect, it } from 'vitest';
import type { SolutionMethod } from '../solve/types';
import { LIBRARY, loadLibraryTask, type LibraryTask } from './library';
import { retiredLibraryMethod } from './libraryCorpus.testSupport';

/**
 * A teacher opens a task-book entry on the method the entry names. That method must answer the
 * task: an entry that opens on a refused method shows «choose an available method» instead of a
 * solution. Explicit engine-retirement declarations retain historical support-loss coverage even
 * when a pair is no longer advertised; none may be the opening method.
 */
const opening = (task: LibraryTask): SolutionMethod => task.method ?? 'coordinate';

describe('the opening method of every task-book entry', () => {
  it.each(LIBRARY)('$id loads its declared opening method', (task) => {
    const loaded = loadLibraryTask(task);
    expect(loaded.ok, task.id).toBe(true);
    if (!loaded.ok) throw Error(loaded.error);
    expect(loaded.loaded.method, task.id).toBe(opening(task));
  });

  it('is advertised by the entry and is not a retired pair', () => {
    const wrong = LIBRARY.filter(
      (task) => !(task.methods ?? ['coordinate']).includes(opening(task)) || retiredLibraryMethod(task, opening(task)),
    ).map((task) => `${task.id}/${opening(task)}`);
    expect(wrong).toEqual([]);
  });
});
