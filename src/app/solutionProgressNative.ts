/** Matching durable native intent always uses newly issued goals and choices. */
import type { ExplorationNextChoice, ExplorationView } from '../solve/exploration/types';
import {
  nativeSectionActionChoiceKey,
  nativeSectionGoalKey,
  parseNativeSectionAreaIntent,
  type NativeSectionAreaIntent,
  type NativeSectionExplorationLanguage,
  type NativeSectionGoal,
} from '../solve/sections/nativeSectionExplorationVocabulary';
import {
  isStoredNativeExplorationProgress,
  type StoredNativeExplorationChoice,
  type StoredNativeExplorationProgress,
} from './solutionProgressTypes';

export function resolveNativeExplorationChoice(
  view: ExplorationView<NativeSectionExplorationLanguage>,
  intent: StoredNativeExplorationChoice,
):
  | { status: 'ready'; choice: ExplorationNextChoice<NativeSectionExplorationLanguage> }
  | { status: 'unsupported' | 'missing-goal' | 'ambiguous-goal' | 'missing-choice' | 'ambiguous-choice' } {
  if (
    view.binding.version !== 'guided-solution-exploration-v1' ||
    view.binding.method !== 'synthetic' ||
    view.binding.profile !== 'native-section-area-exploration-v1' ||
    view.capabilities.actions !== 'native-section-school-actions-v1'
  )
    return { status: 'unsupported' };
  const goals = view.openGoals.filter((goal) => nativeSectionGoalKey(goal.quantity) === nativeSectionGoalKey(intent.target));
  if (goals.length !== 1) return { status: goals.length === 0 ? 'missing-goal' : 'ambiguous-goal' };
  const choices = view.choices.filter(
    (choice) =>
      choice.targetGoal === goals[0].ref &&
      choice.kind === intent.kind &&
      nativeSectionActionChoiceKey(choice.action) === nativeSectionActionChoiceKey(intent.action),
  );
  if (choices.length !== 1) return { status: choices.length === 0 ? 'missing-choice' : 'ambiguous-choice' };
  return { status: 'ready', choice: choices[0] };
}

export type NativeAreaIntentResolution =
  | { status: 'absent' }
  | { status: 'ready'; intent: NativeSectionAreaIntent }
  | { status: 'refused'; reason: 'unsupported' | 'ambiguous-root-method' | 'incompatible-root-method' };

/**
 * An acquisition hint only. The caller must rebuild the current source, replay all local
 * choices and publish again; this hint cannot replace that history or authorize disclosure.
 */
export function nativeExplorationAreaIntent(
  saved: StoredNativeExplorationProgress,
  currentRoot: NativeSectionGoal,
): NativeAreaIntentResolution {
  if (!isStoredNativeExplorationProgress(saved)) return { status: 'refused', reason: 'unsupported' };
  if (currentRoot.kind !== 'section-area') return { status: 'refused', reason: 'incompatible-root-method' };
  const rootKey = nativeSectionGoalKey(currentRoot);
  const choices = saved.history.filter((event) => event.kind === 'choose-method' && nativeSectionGoalKey(event.target) === rootKey);
  if (choices.length === 0) return { status: 'absent' };
  if (choices.length !== 1) return { status: 'refused', reason: 'ambiguous-root-method' };
  const action = choices[0].action;
  if (action.kind !== 'section-area-method' || nativeSectionGoalKey(action.target) !== rootKey)
    return { status: 'refused', reason: 'incompatible-root-method' };
  const intent = parseNativeSectionAreaIntent({ kind: 'section-area', areaMethod: action.method });
  return intent ? { status: 'ready', intent } : { status: 'refused', reason: 'incompatible-root-method' };
}
