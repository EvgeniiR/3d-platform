import type { ExplorationCompletion, ExplorationLanguage, ExplorationView } from '../solve/exploration/types';
import type { SchoolProofExplorationLanguage } from '../solve/exploration/schoolProofLanguage';
import type { NativeSectionExplorationLanguage } from '../solve/sections/nativeSectionExplorationVocabulary';
import { captureExplorationProgress } from './solutionProgressIntent';
import {
  isStoredNativeExplorationProgress,
  isStoredSchoolProofExplorationProgress,
  type StoredAnyExplorationProgress,
  type StoredExplorationProgress,
  type StoredSolutionProgress,
} from './solutionProgressTypes';
import type { SupportedExplorationCompletion, SupportedExplorationView } from './explorationProtocol';
import type { SavedExplorationIntent } from './explorationService';

/** Incompatible saved languages cannot be silently dropped from a compound recovery. */
export function explorationResume(
  progress: StoredSolutionProgress | null | undefined,
): { status: 'ready'; intent?: SavedExplorationIntent } | { status: 'incompatible' } {
  const active = progress?.exploration,
    selection = progress?.walkthrough?.selection,
    selected = selection?.kind === 'exploration' ? selection.exploration : undefined,
    nativeActive = active && isStoredNativeExplorationProgress(active) ? active : undefined,
    nativeSelected = selected && isStoredNativeExplorationProgress(selected) ? selected : undefined;
  if (nativeActive || nativeSelected) {
    if ((active && !nativeActive) || (selected && !nativeSelected)) return { status: 'incompatible' };
    return {
      status: 'ready',
      intent: {
        kind: 'native',
        ...(nativeActive ? { active: nativeActive } : {}),
        ...(nativeSelected ? { selected: nativeSelected } : {}),
      },
    };
  }
  return active && isStoredSchoolProofExplorationProgress(active) ? { status: 'ready', intent: active } : { status: 'ready' };
}

/** The closed transport profile selects its own durable grammar; descriptions never enter storage. */
export function captureExplorationIntent(view: SupportedExplorationView): StoredAnyExplorationProgress {
  switch (view.binding.profile) {
    case 'native-section-area-exploration-v1':
      return captureExplorationProgress(view as ExplorationView<NativeSectionExplorationLanguage>);
    default:
      return captureExplorationProgress(view as ExplorationView<SchoolProofExplorationLanguage>);
  }
}

function completionIntent<L extends ExplorationLanguage>(
  view: ExplorationView<L>,
  completion: ExplorationCompletion<L>,
): StoredExplorationProgress<L> {
  const intent = captureExplorationProgress(view);
  intent.history.push(
    ...structuredClone(completion.automatic.map(({ kind, target, action, automatic }) => ({ kind, target, action, automatic }))),
  );
  delete intent.activeGoal;
  return intent;
}

/** A completion remains separate from the editable prefix, including its freshly generated suffix. */
export function captureCompletedExplorationIntent(
  view: SupportedExplorationView,
  completion: SupportedExplorationCompletion,
): StoredAnyExplorationProgress | null {
  const binding = view.binding,
    selected = completion.binding;
  if (
    binding.version !== selected.version ||
    binding.profile !== selected.profile ||
    binding.method !== selected.method ||
    binding.locale !== selected.locale ||
    binding.session !== selected.session ||
    binding.epoch !== selected.epoch
  )
    return null;
  switch (binding.profile) {
    case 'native-section-area-exploration-v1':
      return completionIntent(
        view as ExplorationView<NativeSectionExplorationLanguage>,
        completion as ExplorationCompletion<NativeSectionExplorationLanguage>,
      );
    default:
      return completionIntent(
        view as ExplorationView<SchoolProofExplorationLanguage>,
        completion as ExplorationCompletion<SchoolProofExplorationLanguage>,
      );
  }
}
