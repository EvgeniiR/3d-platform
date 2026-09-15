import type { Action, AppState } from './store';
import type { ViewportFlags } from '../scene/viewport';

export const PRACTICE_CLEAN: ViewportFlags = { labels: true, coords: false, dashed: true, faces: true, axes: false, grid: false };
export const PRACTICE_DEFAULT: ViewportFlags = { labels: true, coords: false, dashed: true, faces: true, axes: true, grid: true };
export const PRACTICE_WIREFRAME: ViewportFlags = { labels: true, coords: false, dashed: true, faces: false, axes: false, grid: false };
/** How many milestones the fixed lesson has; reaching the last one finishes it. */
export const PRACTICE_STEPS = 11;
/** First step of the closing chapter, where the taskbook rather than the board answers. */
export const PRACTICE_TASKBOOK = 9;
const sameFlags = (a: ViewportFlags, b: ViewportFlags) => Object.keys(b).every((key) => a[key as keyof ViewportFlags] === b[key as keyof ViewportFlags]);
export function practiceDiagonal(state: AppState) {
  return state.scene.segments.find((line) => [line.a, line.b].includes('A') && [line.a, line.b].includes('B1'));
}
/**
 * Observed milestones are page-local. A normal initial display cannot complete a wireframe
 * comparison. The taskbook is the one milestone the document cannot report on its own: an
 * open window is a fact of the interface, so the caller reports it.
 */
export function practiceStep(state: AppState, observed: number, taskbookOpen: boolean): number {
  const reached = [state.templateId === 'box' && !state.figureEdited, Boolean(practiceDiagonal(state)),
    state.mode === 'select' && state.pendingSegmentStart === null,
    state.centerView === 'net', state.centerView === 'projection',
    state.projectionBase?.kind === 'vertex' && state.projectionBase.id === 'A',
    state.centerView === 'figure', sameFlags(state.flags, PRACTICE_WIREFRAME), sameFlags(state.flags, PRACTICE_DEFAULT),
    taskbookOpen, state.libraryTaskId !== null];
  let step = observed;
  while (step < reached.length && reached[step]) step++;
  return step;
}
/**
 * The two steps whose answer is a value in a list, and the value they teach. The lesson
 * marks that value and the list itself offers it; both need the same source, so neither
 * the mark nor the guided list can drift from what `practiceAllows` will accept.
 */
export function practiceListChoice(step: number): { control: 'template' | 'projection-base'; value: string } | null {
  if (step === 0) return { control: 'template', value: 'box' };
  if (step === 5) return { control: 'projection-base', value: 'v:A' };
  return null;
}
/** The same predicate owns both real canvas taps and their hover promises. */
export function practiceEndpointAllowed(state: AppState, step: number, id: string): boolean {
  return step === 1 && state.mode === 'draw' && (id === 'A' || id === 'B1') && id !== state.pendingSegmentStart;
}
/** Only this fixed lesson's commands; ordinary document reducers have no tutorial policy. */
export function practiceAllows(state: AppState, step: number, action: Action): boolean {
  if (action.type === 'set-message' || action.type === 'sync-step-progress') return true;
  if (action.type === 'cancel-segment') return true;
  if (action.type === 'set-template') return step === 0 && action.id === 'box';
  if (action.type === 'set-mode') return (step === 1 && action.mode === 'draw') || (step === 2 && action.mode === 'select');
  if (action.type === 'pick-point') return practiceEndpointAllowed(state, step, action.id);
  if (action.type === 'set-center-view') return (step === 3 && action.view === 'net') || (step === 4 && action.view === 'projection') || (step === 6 && action.view === 'figure');
  if (action.type === 'set-projection-base') return step === 5 && action.base?.kind === 'vertex' && action.base.id === 'A';
  if (action.type === 'set-flags') return (step === 7 && sameFlags(action.flags, PRACTICE_WIREFRAME)) || (step === 8 && sameFlags(action.flags, PRACTICE_DEFAULT));
  // The teacher picks the exercise; the lesson only says when the taskbook is the step.
  if (action.type === 'load-library-task') return step === 10;
  return false;
}
