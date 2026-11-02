import { radIsZero } from '../../math/rad';
import { vDot, vIsZero, vParallel, vSub } from '../../math/vec3';
import type { SolutionStep } from '../../solve/types';
import { reconcileProgress, type Reconciled, type StepProgress } from '../../solve/steps';

/** Live value edits keep deliberate disclosure while the current proof is recomputed (D-024). */
export function reconcileLiveProgress(
  previousIds: readonly string[],
  nextIds: readonly string[],
  progress: StepProgress,
  following: boolean,
): Reconciled {
  const matched = reconcileProgress(previousIds, nextIds, progress);
  if (!following || matched.revealed > 0 || progress.revealed <= 0) return matched;
  const revealed = Math.min(Math.max(0, progress.revealed), nextIds.length);
  const previousActive = progress.activeStepId === null ? -1 : previousIds.indexOf(progress.activeStepId);
  return {
    revealed,
    activeStepId: previousActive >= 0 && revealed > 0 ? nextIds[Math.min(previousActive, revealed - 1)] : null,
    stage: revealed > 0 ? progress.stage : 'full',
    dropped: false,
  };
}

/** A changed live proof may retain the chosen drawing only through a current certified plane. */
export function reconcileLiveStepPlane(
  previous: readonly Pick<SolutionStep, 'id' | 'view'>[],
  next: readonly Pick<SolutionStep, 'id' | 'view'>[],
  selected: string | null,
  revealed: number,
  following: boolean,
): string | null {
  if (selected === null) return null;
  const visible = next.slice(0, Math.max(0, revealed));
  const surviving = next.find((step) => step.id === selected);
  if (surviving) return visible.includes(surviving) && surviving.view?.trueShape ? selected : null;
  if (!following) return null;
  const before = previous.findIndex((step) => step.id === selected);
  const view = previous[before]?.view;
  if (!view?.trueShape || vIsZero(view.direction)) return null;
  const candidates = visible.flatMap((step, index) => {
    const current = step.view;
    return current?.trueShape &&
      !vIsZero(current.direction) &&
      vParallel(view.direction, current.direction) &&
      radIsZero(vDot(view.direction, vSub(current.plane.through, view.plane.through)))
      ? [{ id: step.id, index }]
      : [];
  });
  candidates.sort((first, second) => Math.abs(first.index - before) - Math.abs(second.index - before) || first.index - second.index);
  return candidates[0]?.id ?? null;
}
