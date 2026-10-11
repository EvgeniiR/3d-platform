import { tr } from '../i18n/messages';
import type { SolutionMethodOption } from '../solve/methods';
import { FIGURE_TARGET, getTaskSpec, slotFilled, slotIds, targetTakes, type SlotSpec } from '../solve/types';
import type { AppState } from './store';

/**
 * What a field that takes an object (a body, a polyhedron, the figure) holds right now.
 *
 * An empty field means the polyhedron — but only on a scene that has one. On a scene of
 * round bodies alone there is nothing for that default to point at, the reducer refuses
 * `figure` there, and the field must ask for a body instead of offering an object the scene
 * does not contain.
 */
export function targetFieldValue(
  state: Pick<AppState, 'scene' | 'slots'>,
  field: SlotSpec,
): string {
  if (field.target === undefined) return '';
  const hasFigure = state.scene.points.some((point) => point.role === 'vertex');
  return slotIds(state.slots[field.key])[0] ?? (targetTakes(field.target, 'figure') && hasFigure ? FIGURE_TARGET : '');
}

/** Whether every field of the task holds what it needs: the one answer for the problem column and the walkthrough. */
export function taskIsReady(state: Pick<AppState, 'scene' | 'slots' | 'taskKind'>): boolean {
  return getTaskSpec(state.taskKind).slots.every(
    (field) => (field.target ? targetFieldValue(state, field) !== '' : slotFilled(field, state.slots[field.key])),
  );
}

/**
 * While the answer is followed, a position the solver refuses takes the answer's own place
 * (D-024, D-069): the class must not read the previous number next to the moved point, and
 * the switch that ends the exploration has to stay where it was pressed.
 */
export function followedRefusal(
  state: Pick<AppState, 'exploring' | 'solved'>,
  outcome: { ok: boolean; error?: string } | null,
): string | null {
  return state.exploring && state.solved && outcome && !outcome.ok ? outcome.error ?? null : null;
}

/**
 * Why the chosen method cannot answer this task, when it cannot.
 *
 * A refusal every method gives in the same words is not about the method — a point of the
 * task that cannot be placed, say, while its ratio is being typed. Under a followed answer it
 * is said once, in the answer's place, rather than a second time as the reason the method is
 * unavailable.
 */
export function methodBlockReason(
  options: readonly SolutionMethodOption[],
  method: AppState['solutionMethod'],
  ready: boolean,
  refusal: string | null,
): string | null {
  const selected = options.find((option) => option.method === method);
  const refusedByEveryMethod = refusal !== null && options.length > 0
    && options.every((option) => !option.available && option.reason === refusal);
  return ready && selected?.available === false && !refusedByEveryMethod
    ? selected.reason ?? tr("Этот метод недоступен для выбранных данных.")
    : null;
}
