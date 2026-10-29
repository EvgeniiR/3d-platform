/** Lightweight durable intent capture; no scene, storage, proof or rendering imports. */
import type { ExplorationLanguage, ExplorationView } from '../solve/exploration/types';
import type { NativeSectionExplorationLanguage } from '../solve/sections/nativeSectionExplorationVocabulary';
import type { StoredExplorationProgress, StoredNativeExplorationProgress } from './solutionProgressTypes';

/** A whitelist copy of public mathematical intent: no handles, values or rendered wording survive. */
export function captureExplorationProgress<L extends ExplorationLanguage = ExplorationLanguage>(
  view: ExplorationView<L>,
): StoredExplorationProgress<L> {
  if (view.history.some((event) => event.kind === 'replace') && view.capabilities.actions !== 'school-proof-moves-v2')
    throw Error('Replacement intent requires the semantic move language');
  const activeGoal =
    view.openGoals.find((goal) => goal.ref.id === view.activeGoal?.id)?.quantity ??
    view.outline?.nodes.find((goal) => goal.goal.id === view.activeGoal?.id)?.quantity;
  return structuredClone({
    version: view.binding.version,
    profile: view.binding.profile,
    actions: view.capabilities.actions,
    method: view.binding.method,
    history: view.history.map(({ kind, target, action, automatic }) => ({ kind, target, action, automatic })),
    ...(activeGoal ? { activeGoal } : {}),
    ...(view.argument ? { argument: view.argument } : {}),
  });
}

/** The native entry fixes the language so its stored payload is typed. */
export function captureNativeExplorationProgress(view: ExplorationView<NativeSectionExplorationLanguage>): StoredNativeExplorationProgress {
  const captured = captureExplorationProgress<NativeSectionExplorationLanguage>(view);
  const history = captured.history.map(({ kind, ...intent }) => {
    if (kind === 'replace') throw Error('Native exploration does not support replacement intent');
    return { kind, ...intent };
  });
  return { ...captured, history };
}
