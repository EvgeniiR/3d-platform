/** Durable solution intent is revisioned without becoming mathematical Undo history. */
import type { Action } from './actions';
import type { AppState, Handlers } from './types';
import type { RestoredWalkthroughReveal, StoredSolutionProgress } from '../solutionProgressTypes';
import {
  solutionProgressCompatibility,
  solutionSourceFingerprint,
  solutionSourceScene,
  validateSolutionProgressCapture,
} from '../solutionProgress';
import { draftSnapshot } from '../history';
import { sameRoute } from './invariants';
import { revealOf } from './walkthrough';
import { settledTransientState } from './transactions';

export type ProgressAction =
  | { type: 'automatic-solution-choice' }
  | { type: 'set-solution-progress'; documentId: string; progress: StoredSolutionProgress | null }
  /** The caller has reproduced the selected proof and matched its structural identity first. */
  | { type: 'restore-walkthrough-progress'; documentId: string; basis: string; proof: string; reveal: RestoredWalkthroughReveal };

export const progressHandlers: Handlers<ProgressAction> = {
  'automatic-solution-choice': (state) => {
    const progress = state.solutionProgress;
    const { walkthrough: _walkthrough, ...remaining } = progress ?? {};
    return {
      ...state,
      solutionProgress: progress?.exploration
        ? ({ ...remaining, surface: progress.surface === 'walkthrough' ? null : progress.surface } as StoredSolutionProgress)
        : null,
      solved: false,
      solutionStale: false,
      revealed: 0,
      revealedStage: 'full',
      activeStepId: null,
      stepPlaneId: null,
      hideAnswer: true,
      exploring: false,
      revision: state.revision + 1,
    };
  },
  'set-solution-progress': (state, action) => {
    if (action.documentId !== state.documentId) return state;
    if (action.progress === null) return state.solutionProgress === null ? state : { ...state, solutionProgress: null };
    const captured = validateSolutionProgressCapture(action.progress, state);
    if (captured.status !== 'ready') return state;
    return JSON.stringify(state.solutionProgress) === JSON.stringify(captured.progress)
      ? state
      : { ...state, solutionProgress: captured.progress };
  },
  'restore-walkthrough-progress': (state, action) => {
    const progress = state.solutionProgress;
    if (
      action.documentId !== state.documentId ||
      !progress ||
      progress.basis !== action.basis ||
      progress.walkthrough?.proof !== action.proof ||
      solutionProgressCompatibility(progress, state) !== 'ready'
    )
      return state;
    const reveal = action.reveal;
    const walkthrough = progress.surface === 'walkthrough' ? reveal.walkthrough : null;
    const next: AppState = { ...state, solved: true, solutionStale: false, ...reveal, walkthrough, exploring: false };
    return {
      ...next,
      lessonCheckpoint:
        walkthrough === null
          ? null
          : {
              // Reload begins a new drawing baseline. Saved membership only retains the original exact question.
              document: draftSnapshot(state),
              questionSource: progress.source,
              reveal: revealOf(next),
              method: next.solutionMethod,
              route: next.solutionRoute,
            },
    };
  },
};

const REVEAL_ACTIONS = new Set<Action['type']>([
  'solve',
  'reveal-next',
  'reveal-prev',
  'reveal-all',
  'collapse-steps',
  'set-active-step',
  'show-step-plane',
  'sync-step-progress',
  'toggle-hide-answer',
  'set-walkthrough-view',
  'enter-walkthrough',
  'exit-walkthrough',
  'set-presentation',
]);

/** All exit paths (including Undo and drag settlement) keep durable intent attached to its exact question. */
export function withSolutionProgress(before: AppState, after: AppState, action: Action): AppState {
  if (before === after || action.type === 'apply-document' || action.type === 'restore-walkthrough-progress') return after;
  let progress = after.solutionProgress;
  if (after.documentId !== before.documentId && action.type !== 'apply-saved') progress = null;
  else if (progress && progress === before.solutionProgress && !after.dragging) {
    // Both sides retain the same original-question membership; reached additions remain mandatory.
    const original = settledTransientState(before),
      next = settledTransientState(after);
    const selectedArgument = progress.walkthrough?.selection.kind === 'argument';
    if (
      !selectedArgument &&
      solutionSourceFingerprint(original, solutionSourceScene(original, progress.source)) !==
        solutionSourceFingerprint(next, solutionSourceScene(next, progress.source))
    )
      progress = null;
    else if (
      (!selectedArgument || action.type === 'set-solution-method' || action.type === 'set-solution-route') &&
      (before.solutionMethod !== after.solutionMethod || !sameRoute(before.solutionRoute, after.solutionRoute))
    ) {
      const { walkthrough: _walkthrough, ...remaining } = progress;
      progress = remaining.exploration ? { ...remaining, surface: progress.surface === 'walkthrough' ? null : progress.surface } : null;
    }
  }
  if (progress?.walkthrough && after.solved && REVEAL_ACTIONS.has(action.type)) {
    const saved = progress.walkthrough;
    const revealed = Math.max(0, Math.min(saved.stepIds.length, after.revealed));
    const visible = saved.stepIds.slice(0, revealed);
    const walked = {
      ...saved,
      revealed,
      stage: revealed > 0 ? after.revealedStage : ('full' as const),
      activeStepId: after.activeStepId !== null && visible.includes(after.activeStepId) ? after.activeStepId : null,
      stepPlaneId: after.stepPlaneId !== null && visible.includes(after.stepPlaneId) ? after.stepPlaneId : null,
      hideAnswer: after.hideAnswer,
      view: after.walkthrough ?? saved.view,
    };
    const surface = action.type === 'enter-walkthrough' ? 'walkthrough' : action.type === 'exit-walkthrough' ? null : progress.surface;
    const recorded = { ...progress, surface, walkthrough: walked };
    if (JSON.stringify(recorded) !== JSON.stringify(progress)) progress = recorded;
  }
  if (progress === after.solutionProgress) return after;
  return { ...after, solutionProgress: progress, revision: after.revision === before.revision ? before.revision + 1 : after.revision };
}
