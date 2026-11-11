/** Live reveal and walkthrough handlers (D-099); `progress.ts` records validated disclosure separately. */
import { questionScene } from '../questionScene';
import { questionSceneOf } from './question';
import { sameLessonDocument } from '../lessonChanges';
import type { RevealStage } from '../../solve/steps';
import { taskHandlers } from './task';
import { toolHandlers } from './tools';
import { draftSnapshot } from '../history';
import type { AppState, Handlers, RevealCheckpoint, WalkthroughSource, WalkthroughView } from './types';

export type WalkthroughAction =
  | { type: 'reveal-next'; stepIds: readonly string[] }
  /** “‹ Step back” of “Walkthrough”: the exact inverse of one `reveal-next`. */
  | { type: 'reveal-prev'; stepIds: readonly string[] }
  | { type: 'reveal-all'; stepIds: readonly string[] }
  | { type: 'collapse-steps' }
  | { type: 'set-active-step'; id: string | null }
  /** “Draw in true shape”: the step becomes active and its plane the drawing's base — see `AppState.stepPlaneId`. */
  | { type: 'show-step-plane'; stepId: string }
  | {
      type: 'sync-step-progress';
      revealed: number;
      activeStepId: string | null;
      stage: RevealStage;
      /** The current solution has validated or released this transient drawing selection. */
      stepPlaneId?: string | null;
    }
  | { type: 'toggle-hide-answer' }
  /**
   * Open the walkthrough (D-099). `solve` computes the solution first, with the answer hidden
   * (D-024) — the workspace asks for it when nothing is solved yet; a solved task enters at the step it stands on.
   * The tool becomes Select and any task field waiting for a pick stops waiting. With `source: 'teacher'` nothing
   * is solved: the card presents the teacher's own steps (D-104) from the first one.
   */
  | { type: 'enter-walkthrough'; solve: boolean; source?: WalkthroughSource }
  /**
   * Whose steps the open card presents (D-104). Another source starts its reveal from the first step with the
   * answer hidden, as another method does (D-091); the teacher's is offered only once it has a step.
   */
  | { type: 'set-walkthrough-source'; source: WalkthroughSource }
  /** Leave the walkthrough keeping the solution and its progress; the checkpoint stays when the drawing differs from it. */
  | { type: 'exit-walkthrough' }
  | { type: 'set-walkthrough-view'; view: WalkthroughView }
  /** Accept what was built during the walkthrough: the offer to remove it ends. */
  | { type: 'keep-walkthrough-changes' }
  /** The labels the displayed solution writes — see `AppState.reservedLabels`. */
  | { type: 'sync-solution-labels'; labels: readonly string[] }
  /** “Update answer as you edit” — see `AppState.followAnswer`. */
  | { type: 'set-follow-answer'; value: boolean };

/** The reveal as the checkpoint records it. */
export function revealOf(state: AppState): RevealCheckpoint {
  return {
    solved: state.solved,
    solutionStale: state.solutionStale,
    revealed: state.revealed,
    revealedStage: state.revealedStage,
    activeStepId: state.activeStepId,
    hideAnswer: state.hideAnswer,
  };
}

export function sameReveal(one: RevealCheckpoint, two: RevealCheckpoint): boolean {
  return (
    one.solved === two.solved &&
    one.solutionStale === two.solutionStale &&
    one.revealed === two.revealed &&
    one.revealedStage === two.revealedStage &&
    one.activeStepId === two.activeStepId &&
    one.hideAnswer === two.hideAnswer
  );
}

/** The reveal of a walkthrough just begun or whose source has just changed: nothing opened, the answer hidden. */
const FRESH_REVEAL = {
  solved: false,
  solutionStale: false,
  revealed: 0,
  revealedStage: 'full',
  activeStepId: null,
  stepPlaneId: null,
  hideAnswer: true,
  followAnswer: false,
} as const;

/** The teacher's steps are the source only once there is one; the solver's is always allowed to be asked for. */
function withSource(state: AppState, source: WalkthroughSource): AppState {
  if (state.walkthroughSource === source) return state;
  if (source === 'teacher' && (state.scene.teacherSolution?.steps.length ?? 0) === 0) return state;
  return { ...state, ...FRESH_REVEAL, walkthroughSource: source };
}

export const walkthroughHandlers: Handlers<WalkthroughAction> = {
  'reveal-next': (state, action) => {
    // A revealed step at once becomes the highlighted one: the class looks at exactly it.
    //
    // With «Шаг в два касания» a step opens in two presses: its question first — the
    // title and the cues on the drawing — and its formulas on the next press, which also
    // brings the class back to that step if the final drawing was chosen in between.
    if (state.presentation.stepReveal === 'question') {
      if (state.revealed > 0 && state.revealedStage === 'question') {
        return { ...state, revealedStage: 'full', activeStepId: action.stepIds[state.revealed - 1] ?? state.activeStepId };
      }
      if (state.revealed >= action.stepIds.length) return state;
      return {
        ...state,
        revealed: state.revealed + 1,
        revealedStage: 'question',
        activeStepId: action.stepIds[state.revealed] ?? null,
      };
    }
    return {
      ...state,
      revealed: Math.min(action.stepIds.length, state.revealed + 1),
      revealedStage: 'full',
      activeStepId: action.stepIds[state.revealed] ?? null,
    };
  },

  // One press back undoes one press forward, so the two walk the same ladder: with
  // «Шаг в два касания» a step open in full goes back to its question first, then the
  // step before it is open in full. Without the option it is one whole step a press.
  // The focus follows the step the class lands on; nothing revealed leaves none.
  'reveal-prev': (state, action) => {
    const revealed = Math.min(state.revealed, action.stepIds.length);
    if (revealed === 0) return state;
    if (state.presentation.stepReveal === 'question' && state.revealedStage === 'full') {
      return { ...state, revealed, revealedStage: 'question', activeStepId: action.stepIds[revealed - 1] ?? null };
    }
    const previous = revealed - 1;
    return {
      ...state,
      revealed: previous,
      revealedStage: 'full',
      activeStepId: previous > 0 ? (action.stepIds[previous - 1] ?? null) : null,
    };
  },

  'reveal-all': (state, action) => {
    return { ...state, revealed: action.stepIds.length, revealedStage: 'full', activeStepId: null };
  },

  'collapse-steps': (state) => {
    return { ...state, revealed: 0, revealedStage: 'full', activeStepId: null };
  },

  'set-active-step': (state, action) => {
    return { ...state, activeStepId: action.id };
  },

  // The flat drawing draws the active step's cues, so the step whose plane it stands on
  // is made the active one in the same action.
  'show-step-plane': (state, action) => {
    return state.stepPlaneId === action.stepId && state.activeStepId === action.stepId
      ? state
      : { ...state, stepPlaneId: action.stepId, activeStepId: action.stepId };
  },

  // Recomputing carries disclosure onto matching stage ids. The progress layer records a changed
  // saved disclosure without inserting mathematical Undo history.
  'sync-step-progress': (state, action) => {
    const stepPlaneId = action.stepPlaneId === undefined ? state.stepPlaneId : action.stepPlaneId;
    return state.stepPlaneId === stepPlaneId &&
      state.revealed === action.revealed &&
      state.activeStepId === action.activeStepId &&
      state.revealedStage === action.stage
      ? state
      : { ...state, revealed: action.revealed, activeStepId: action.activeStepId, revealedStage: action.stage, stepPlaneId };
  },

  'toggle-hide-answer': (state) => {
    return { ...state, hideAnswer: !state.hideAnswer };
  },

  // Entering the walkthrough (D-099) remembers the drawing's current start without an Undo
  // step; the progress layer separately records the continuation surface.
  'enter-walkthrough': (state, action) => {
    if (state.walkthrough !== null) {
      const switched = action.source === undefined ? state : withSource(state, action.source);
      return switched.walkthrough === 'card' ? switched : { ...switched, walkthrough: 'card' };
    }
    // The whole rail is available inside, but the walkthrough begins with nothing half done:
    // Select as the tool, and no task field waiting for a click.
    let next = toolHandlers['set-mode'](state, { type: 'set-mode', mode: 'select' });
    next = next.activeSlot === null ? next : { ...next, activeSlot: null };
    const teaching = action.source === 'teacher' && (state.scene.teacherSolution?.steps.length ?? 0) > 0;
    if (teaching) next = { ...next, ...FRESH_REVEAL, walkthroughSource: 'teacher' };
    else if (action.solve) next = taskHandlers.solve(next, { type: 'solve' });
    return {
      ...next,
      walkthrough: 'card',
      lessonCheckpoint: {
        document: draftSnapshot(next),
        reveal: revealOf(next),
        method: next.solutionMethod,
        route: next.solutionRoute,
      },
    };
  },

  'exit-walkthrough': (state) => {
    if (state.walkthrough === null) return state;
    const checkpoint = state.lessonCheckpoint;
    const left: AppState = { ...state, walkthrough: null };
    if (checkpoint === null) return left;
    // What differs from the start stays on the drawing, and the offer to remove it stays with
    // the checkpoint; with nothing built there is nothing to offer.
    const kept = sameLessonDocument(checkpoint.document, draftSnapshot(state)) ? { ...left, lessonCheckpoint: null } : left;
    // A matching saved original question keeps its scope after exit. Without one, ordinary
    // lesson additions join the question (D-024) and a changed question restarts the solution.
    if (questionScene(questionSceneOf(kept, kept)) === questionScene(questionSceneOf(state, state))) return kept;
    return {
      ...kept,
      solved: false,
      solutionStale: state.solved || state.solutionStale,
      revealed: 0,
      revealedStage: 'full',
      activeStepId: null,
      hideAnswer: true,
    };
  },

  'set-walkthrough-source': (state, action) => {
    return state.walkthrough === null ? state : withSource(state, action.source);
  },

  'set-walkthrough-view': (state, action) => {
    return state.walkthrough === null || state.walkthrough === action.view ? state : { ...state, walkthrough: action.view };
  },

  'keep-walkthrough-changes': (state) => {
    return state.walkthrough === null && state.lessonCheckpoint !== null ? { ...state, lessonCheckpoint: null } : state;
  },

  'sync-solution-labels': (state, action) => {
    return action.labels.length === state.reservedLabels.length &&
      action.labels.every((label, index) => label === state.reservedLabels[index])
      ? state
      : { ...state, reservedLabels: action.labels };
  },

  // Following the answer is offered over a shown answer only; switching it off hides
  // nothing by itself — it only returns later edits to the ordinary rule (D-024).
  'set-follow-answer': (state, action) => {
    if (action.value === state.followAnswer) return state;
    if (action.value && (!state.solved || state.hideAnswer)) return state;
    return { ...state, followAnswer: action.value };
  },
};
