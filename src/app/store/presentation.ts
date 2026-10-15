/** Handlers for the lesson's preparation (`PresentationState`): saved with the document, but no edit of it. */
import type { ViewportFlags } from '../../scene/view';
import type { PresentationState } from '../document';
import type { Action } from './actions';
import { modeForView } from './modes';
import { cancelPendingConstructions } from './pending';
import type { AppState, Handlers, PresentationChange, SketchFocus } from './types';

export type PresentationAction =
  /** One setting of the lesson's preparation, typed per key — see `PresentationState`. */
  | ({ type: 'set-presentation' } & PresentationChange)
  /** One switch of `presentation.flags`. */
  | { type: 'set-flag'; key: keyof ViewportFlags; value: boolean }
  | { type: 'set-sketch-focus'; focus: SketchFocus };

/** Equal by value for the two object-valued settings (`flags`, `projectionBase`), by identity otherwise. */
function samePresentationValue(one: unknown, two: unknown): boolean {
  return one === two || (typeof one === 'object' && typeof two === 'object' && JSON.stringify(one) === JSON.stringify(two));
}

/**
 * One setting of the lesson's preparation. A value already in place keeps `presentation`
 * the very same object, which is how the reducer tells a preparation change from none; a
 * change replaces it whole. Four keys carry a rule of the workspace with them.
 */
function setPresentation(state: AppState, change: PresentationChange): AppState {
  const current = state.presentation;
  const changed = !samePresentationValue(current[change.key], change.value);
  const presentation = changed ? ({ ...current, [change.key]: change.value } as PresentationState) : current;
  switch (change.key) {
    case 'centerView': {
      // Switching the drawing does not touch `withFigure`: what we look at and how many panels
      // there are are different questions, and switching from the net to a projection must not blank the scene.
      // «Перенести» does not exist on the sketch: direct manipulation lives in «Выбрать».
      // Conversely, sketch-only construction tools cannot leak onto an exact drawing.
      const cancelled = cancelPendingConstructions(state);
      const mode = modeForView(cancelled.mode, change.value, current.centerView);
      // Leaving the sketch tab makes any figure-focus choice moot — it comes back to its
      // default so a later pairing does not silently reopen where a different tab left off.
      const sketchFocus: SketchFocus = change.value === 'sketch' ? cancelled.sketchFocus : 'sketch';
      if (cancelled === state && !changed && state.mode === mode && state.sketchFocus === sketchFocus) return state;
      return { ...cancelled, presentation, mode, sketchFocus };
    }
    case 'withFigure':
      if (!changed) return state;
      // Turning pairing off removes the figure the focus switch was pointing at.
      if (!change.value && current.centerView === 'sketch' && state.sketchFocus === 'figure') {
        return { ...state, presentation, sketchFocus: 'sketch', mode: modeForView(state.mode, 'sketch', 'figure') };
      }
      return { ...state, presentation };
    case 'projectionBase': {
      // A base chosen in the drawing's own list replaces a step's plane even when it is the base
      // already saved: the choice is the teacher's way back from the step to the lesson.
      const released = state.stepPlaneId === null ? state : { ...state, stepPlaneId: null };
      return changed ? { ...released, presentation } : released;
    }
    case 'stepReveal':
      if (!changed) return state;
      // Opening every step at once again closes no question already asked: the step waiting
      // at its question simply opens in full.
      return { ...state, presentation, revealedStage: change.value === 'full' ? 'full' : state.revealedStage };
    default:
      return changed ? { ...state, presentation } : state;
  }
}

/**
 * Preparation of the lesson — the drawing on show, its switches, the method — is saved, but
 * creates no undo entry and invalidates no solution.
 */
export const PREPARATION_ACTIONS = new Set<Action['type']>(['set-solution-method', 'set-solution-route', 'set-presentation', 'set-flag']);

export function preparationChanged(one: AppState, two: AppState): boolean {
  return one.solutionMethod !== two.solutionMethod || one.solutionRoute !== two.solutionRoute || one.presentation !== two.presentation;
}

export const presentationHandlers: Handlers<PresentationAction> = {
  'set-presentation': (state, action) => {
    return setPresentation(state, action);
  },

  'set-flag': (state, action) => {
    if (state.presentation.flags[action.key] === action.value) return state;
    return { ...state, presentation: { ...state.presentation, flags: { ...state.presentation.flags, [action.key]: action.value } } };
  },

  'set-sketch-focus': (state, action) => {
    if (state.sketchFocus === action.focus) return state;
    // The same boundary a tab switch crosses: an unfinished sketch line left waiting for
    // its next point must not sit stranded once the rail no longer offers to continue it.
    const cancelled = cancelPendingConstructions(state);
    return {
      ...cancelled,
      sketchFocus: action.focus,
      mode: modeForView(cancelled.mode, action.focus, state.sketchFocus),
    };
  },
};
