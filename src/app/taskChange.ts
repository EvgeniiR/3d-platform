import { sceneCommonGivens } from './document';
import { tr } from '../i18n/messages';
import type { TaskKind } from '../solve/types';
import { getTaskSpec, slotHasValue } from '../solve/types';
import type { AppState } from './store';

/** The confirmation shared by every shortcut that replaces the current task setup. */
export interface TaskReplacementConfirmation {
  title: string;
  consequence: string;
  confirmLabel: string;
}

export function hasMeaningfulTaskWork(state: AppState): boolean {
  return (
    state.statement.edited ||
    state.statement.parts !== undefined ||
    sceneCommonGivens(state.statement) !== undefined ||
    !!state.solidMeasure ||
    Object.values(state.slots).some(slotHasValue)
  );
}

/**
 * Keep the task selector and contextual pair action on the same safety path. A faster
 * route into a task must not silently discard work that the ordinary selector protects.
 */
export function taskReplacementConfirmation(state: AppState, kind: TaskKind): TaskReplacementConfirmation | null {
  if (!hasMeaningfulTaskWork(state)) return null;
  return {
    title: tr('Изменить тип задачи?'),
    consequence: tr('Условие и заполненные данные будут заменены заготовкой «{{0}}». Фигура и построения останутся без изменений.', [
      getTaskSpec(kind).title,
    ]),
    confirmLabel: tr('Заменить условие и данные'),
  };
}
