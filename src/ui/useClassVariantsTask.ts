import type { SelectedSolution } from '../app/useSavedSolutionProgress';
import { useMemo } from 'react';
import type { AppState } from '../app/store';
import type { ClassVariantsTask } from '../tasks/classVariants';

/**
 * What «Варианты задачи» reads of the document: the task alone, rebuilt only when one of those
 * fields changes, so a change of the document object that means nothing (a title saved) does not
 * restart the dialog. The button lives in the task panel and the dialog above the columns, so both
 * read it through this one place.
 */
export function useClassVariantsTask(
  state: AppState,
  selected: SelectedSolution | null = null,
  documentToken = state.documentId,
  sourceScene = state.scene,
): ClassVariantsTask {
  const { statement, scale, taskKind, slots, solutionMethod, solutionRoute } = state;
  const scene = sourceScene;
  const saved = state.solutionProgress?.walkthrough?.selection;
  const argument = selected?.kind === 'argument' ? selected.intent : saved?.kind === 'argument' ? saved.argument : undefined;
  const unsupported = selected?.kind === 'exploration' || (!selected && saved?.kind === 'exploration');
  return useMemo<ClassVariantsTask>(
    () => ({
      scene,
      statement,
      scale,
      taskKind,
      slots,
      solutionMethod,
      solutionRoute,
      documentToken,
      ...(argument ? { argument } : {}),
      ...(unsupported ? { unsupportedSelection: true } : {}),
    }),
    [scene, statement, scale, taskKind, slots, solutionMethod, solutionRoute, argument, unsupported, documentToken],
  );
}
