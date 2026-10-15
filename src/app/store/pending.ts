/** Unfinished two-click constructions, exact and sketch alike: cancelling them and asking whether one is under way. */
import { deleteSketchPoint } from '../../model/sketch';
import { sceneWithSketch, withoutPoints } from './common';
import type { AppState, InteractionMode } from './types';

/** Undoing an unfinished construction removes the end it created that nothing else needs yet. */
export function cancelPendingSegment(state: AppState, scene = state.scene): AppState {
  if (state.pendingSegmentStart === null) return state;
  return {
    ...state,
    scene: withoutPoints(scene, state.pendingSegmentPointIds),
    mode: state.segmentFromContext ? 'select' : state.mode,
    pendingSegmentStart: null,
    segmentFromContext: undefined,
    pendingSegmentPointIds: [],
    message: null,
  };
}

/** Undoing an unfinished sketch line removes the point it created that nothing else needs yet. */
export function cancelPendingSketchLine(state: AppState): AppState {
  if (state.pendingSketchLineStart === null) return state;
  let sketch = state.scene.sketch;
  for (const id of state.pendingSketchLinePointIds) sketch = deleteSketchPoint(sketch, id);
  return {
    ...state,
    scene: sceneWithSketch(state.scene, sketch),
    pendingSketchLineStart: null,
    pendingSketchLinePointIds: [],
    pendingSketchAnglePointIds: [],
    message: null,
  };
}

/**
 * Undoing an unfinished angle mark is just forgetting the points collected: unlike a sketch
 * line, the mark creates nothing until the third tap, so there is nothing to remove after it.
 */
export function cancelPendingSketchAngle(state: AppState): AppState {
  if (state.pendingSketchAnglePointIds.length === 0) return state;
  return { ...state, pendingSketchAnglePointIds: [], message: null };
}

/** One exit for every unfinished exact/sketch construction, including view switches. */
export function cancelPendingConstructions(state: AppState): AppState {
  return cancelPendingSketchAngle(cancelPendingSketchLine(cancelPendingSegment(state)));
}

export function hasPendingConstruction(state: AppState): boolean {
  return state.pendingSegmentStart !== null || state.pendingSketchLineStart !== null || state.pendingSketchAnglePointIds.length > 0;
}

export function hasProvisionalConstructionPoint(state: AppState): boolean {
  return state.pendingSegmentPointIds.length > 0 || state.pendingSketchLinePointIds.length > 0;
}

/**
 * The tool an unfinished construction belongs to, or `null` when there is nothing to
 * build — and also when two are somehow under way at once: mixed state belongs to nobody,
 * and `continuesPendingConstruction` below deliberately refuses to keep it alive, so that one
 * construction cannot borrow the other's history origin.
 */
function pendingConstructionMode(state: AppState): InteractionMode | null {
  const angle = state.pendingSketchAnglePointIds.length > 0;
  const line = state.pendingSketchLineStart !== null || state.pendingSegmentStart !== null;
  if (angle && line) return null;
  if (angle) return 'angle';
  if (line) return 'draw';
  return null;
}

/**
 * «Обзор» builds nothing — it moves the sheet, and a held Space bar used to do that without
 * touching an unfinished polyline. So going into «Обзор» keeps it, and returning to the tool
 * that owns it continues it: the teacher went to look at another corner of the sheet and
 * carries on with the same polyline. Leaving «Обзор» for any *other* tool is a change of
 * occupation, and the construction is cancelled there as it is on every other tool change.
 */
export function keepsPendingConstruction(state: AppState, action: { mode: InteractionMode }): boolean {
  if (action.mode === 'pan') return true;
  return state.mode === 'pan' && action.mode === pendingConstructionMode(state);
}
