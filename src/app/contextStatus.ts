import type { ObjectActionContext } from './objectActions';
import { objectActions, selectionDescription } from './objectActions';
import { pairTask, type SceneObjectSelections } from './selection';

/** The neutral status strip names the current object and asks for exactly one next step. */
export interface ContextStatus {
  mode: string | null;
  message: string;
}

/**
 * Build the neutral selection hint without recreating the object's command rules.
 * `objectActions` decides whether a construction exists, is disabled, and what its next
 * step means; this function only turns the first available declaration into a sentence.
 */
export function selectionContextStatus(
  context: ObjectActionContext,
  selections: SceneObjectSelections,
): ContextStatus | null {
  if (selections.length === 0) return null;
  const descriptions = selections.map((selection) =>
    selectionDescription(context.state.scene, context.faces, selection));
  if (descriptions.some((description) => description === null)) return null;

  if (selections.length === 2) {
    const task = pairTask(selections, context.state.scene);
    const names = descriptions.map((description) => description?.label ?? '').join(' и ');
    return {
      mode: 'Пара объектов',
      message: task
        ? `Выбраны: ${names} — ${task.nextStep}`
        : `Выбраны: ${names} — прямой вопрос не поддерживается; выберите две прямые либо точку и грань`,
    };
  }

  const selection = selections[0];
  const description = descriptions[0];
  if (!selection || !description) return null;
  const next = objectActions(context, selection).find((action) =>
    action.nextStep !== undefined && !action.active && !action.disabled);
  const chosen = description.gender === 'feminine'
    ? 'Выбрана'
    : description.gender === 'neuter' ? 'Выбрано' : 'Выбран';
  return {
    mode: null,
    message: next?.nextStep
      ? `${chosen} ${description.label} — можно ${next.nextStep}`
      : `${chosen} ${description.label} — выберите действие в левой колонке`,
  };
}
