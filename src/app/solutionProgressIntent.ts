/** Lightweight durable intent capture; no scene, storage, proof or rendering imports. */
import type { ApqExplorationLanguage, ExplorationLanguage, ExplorationView } from '../solve/exploration/types';
import type { NativeSectionExplorationLanguage } from '../solve/sections/nativeSectionExplorationVocabulary';
import type { StoredExplorationProgress, StoredNativeExplorationProgress } from './solutionProgressTypes';

/** A whitelist copy of public mathematical intent: no handles, values or rendered wording survive. */
export function captureExplorationProgress<L extends ExplorationLanguage = ApqExplorationLanguage>(
  view: ExplorationView<L>,
): StoredExplorationProgress<L> {
  const activeGoal = view.openGoals.find((goal) => goal.ref === view.activeGoal)?.quantity;
  return structuredClone({
    version: view.binding.version,
    profile: view.binding.profile,
    actions: view.capabilities.actions,
    method: view.binding.method,
    history: view.history.map(({ kind, target, action, automatic }) => ({ kind, target, action, automatic })),
    ...(activeGoal ? { activeGoal } : {}),
  });
}

/** Explicit native entry keeps APQ-default callers and their stored payload unchanged. */
export function captureNativeExplorationProgress(view: ExplorationView<NativeSectionExplorationLanguage>): StoredNativeExplorationProgress {
  return captureExplorationProgress<NativeSectionExplorationLanguage>(view);
}
