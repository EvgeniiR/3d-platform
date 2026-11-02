import type { ResolvedScene } from '../model/types';
import { tr } from '../i18n/messages';
import type { SolutionMethodOption } from '../solve/methods';
import { FIGURE_TARGET, getTaskSpec, slotFilled, slotIds, targetDefault, targetObjectOf, targetTakes, type SlotSpec } from '../solve/types';
import type { AppState } from './store';

/**
 * What a field that takes an object (a body, a polyhedron, the figure) holds right now.
 *
 * An empty field uses its declared figure default unless it requires an explicit choice. On a scene of
 * round bodies alone there is nothing for that default to point at, the reducer refuses
 * `figure` there, and the field must ask for a body instead of offering an object the scene
 * does not contain.
 */
export function targetFieldValue(state: Pick<AppState, 'scene' | 'slots'>, field: SlotSpec): string {
  if (field.target === undefined) return '';
  const hasFigure = state.scene.points.some((point) => point.role === 'vertex');
  return slotIds(state.slots[field.key])[0] ?? (hasFigure ? (targetDefault(field) ?? '') : '');
}

/** Semantic completeness is shared by readiness and explicit remaining-field capture. */
export function questionFieldFilled(state: Pick<AppState, 'scene' | 'slots'>, field: SlotSpec): boolean {
  if (!field.target) return slotFilled(field, state.slots[field.key]);
  const target = targetFieldValue(state, field);
  if (!target) return false;
  const object = targetObjectOf(target);
  if (!targetTakes(field.target, object)) return false;
  return target === FIGURE_TARGET
    ? state.scene.points.some((point) => point.role === 'vertex')
    : object === 'polyhedron'
      ? state.scene.polyhedra.some((polyhedron) => polyhedron.id === target)
      : state.scene.bodies.some((body) => body.id === target);
}

/** Continue one explicit request in specification order, wrapping once and skipping full fields. */
export function nextIncompleteQuestionField(
  state: Pick<AppState, 'scene' | 'slots' | 'taskKind'>,
  after: string | null = null,
): string | null {
  const fields = getTaskSpec(state.taskKind).slots;
  const start = after === null ? 0 : fields.findIndex((field) => field.key === after) + 1;
  for (let offset = 0; offset < fields.length; offset += 1) {
    const field = fields[(start + offset) % fields.length];
    if (!questionFieldFilled(state, field)) return field.key;
  }
  return null;
}

/** A necessary operand requirement, not a claim that a geometric configuration is solvable. */
export function taskPointRequirement(
  state: Pick<AppState, 'taskKind'>,
  resolved: ResolvedScene,
): { field: SlotSpec | null; required: number; available: number } | null {
  const available = resolved.valid.length;
  const spec = getTaskSpec(state.taskKind);
  const field = spec.slots.filter((slot) => !slot.target && slot.count > available).sort((left, right) => right.count - left.count)[0];
  const required = Math.max(spec.minimumPoints ?? 0, field?.count ?? 0);
  return required > available ? { field: field?.count === required ? field : null, required, available } : null;
}

/** Whether every field of the task holds what it needs: the one answer for the problem column and the walkthrough. */
export function taskIsReady(state: Pick<AppState, 'scene' | 'slots' | 'taskKind'>): boolean {
  return nextIncompleteQuestionField(state) === null;
}

/**
 * While the answer is followed, a position the solver refuses takes the answer's own place
 * (D-024, D-069): the class must not read the previous number next to the moved point, and
 * the switch that ends answer following has to stay where it was pressed.
 */
export function followedRefusal(
  state: Pick<AppState, 'followAnswer' | 'solved'>,
  outcome: { ok: boolean; error?: string } | null,
): string | null {
  return state.followAnswer && state.solved && outcome && !outcome.ok ? (outcome.error ?? null) : null;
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
  const refusedByEveryMethod =
    refusal !== null && options.length > 0 && options.every((option) => !option.available && option.reason === refusal);
  return ready && selected?.available === false && !refusedByEveryMethod
    ? (selected.reason ?? tr('Этот метод недоступен для выбранных данных.'))
    : null;
}
