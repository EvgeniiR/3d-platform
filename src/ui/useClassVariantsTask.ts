import { useMemo } from 'react';
import type { AppState } from '../app/store';
import type { ClassVariantsTask } from '../tasks/classVariants';

/**
 * What «Варианты для класса» reads of the document: the task alone, rebuilt only when one of those
 * fields changes, so a change of the document object that means nothing (a title saved) does not
 * restart the dialog. The button lives in the task panel and the dialog above the columns, so both
 * read it through this one place.
 */
export function useClassVariantsTask(state: AppState): ClassVariantsTask {
  const { scene, statement, scale, taskKind, slots, solutionMethod, solutionRoute } = state;
  return useMemo<ClassVariantsTask>(
    () => ({ scene, statement, scale, taskKind, slots, solutionMethod, solutionRoute }),
    [scene, statement, scale, taskKind, slots, solutionMethod, solutionRoute],
  );
}
