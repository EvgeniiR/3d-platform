/** One transient input preference accompanies the canonical active question field. */
import { useEffect, useState } from 'react';
import type { Action, AppState } from '../app/store';
import { questionFieldFilled } from '../app/taskReadiness';
import { getTaskSpec } from '../solve/types';

type QuestionInputMode = 'drawing' | 'name';
export interface QuestionInputController {
  mode: QuestionInputMode;
  startField: (key: string, mode: QuestionInputMode) => void;
  cancel: () => void;
}

export function useQuestionInput(state: AppState, dispatch: (action: Action) => void): QuestionInputController {
  const [mode, setMode] = useState<QuestionInputMode>('drawing');
  useEffect(() => setMode('drawing'), [state.documentId, state.taskKind]);
  useEffect(() => {
    if (state.activeSlot === null) setMode('drawing');
  }, [state.activeSlot]);
  return {
    mode,
    startField: (key, nextMode) => {
      const field = getTaskSpec(state.taskKind).slots.find((field) => field.key === key);
      if (!field) return;
      setMode(nextMode);
      // A partial field resumes its ordered operands. An explicit new request for a full
      // field starts from an undoable reset, never a queue containing its old endpoints.
      if (state.activeSlot !== key && questionFieldFilled(state, field)) dispatch({ type: 'restart-slot', key });
      dispatch({ type: 'set-active-slot', key });
    },
    cancel: () => {
      setMode('drawing');
      if (state.activeSlot !== null) dispatch({ type: 'set-active-slot', key: null });
    },
  };
}
