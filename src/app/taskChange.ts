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
  return state.statement.edited || Object.values(state.slots).some(slotHasValue);
}

/**
 * Keep the task selector and contextual pair action on the same safety path. A faster
 * route into a task must not silently discard work that the ordinary selector protects.
 */
export function taskReplacementConfirmation(
  state: AppState,
  kind: TaskKind,
): TaskReplacementConfirmation | null {
  if (!hasMeaningfulTaskWork(state)) return null;
  return {
    title: 'Изменить тип задачи?',
    consequence: `Условие и заполненные данные будут заменены шаблоном «${getTaskSpec(kind).title}». Фигура и построения останутся без изменений.`,
    confirmLabel: 'Создать новый шаблон',
  };
}
