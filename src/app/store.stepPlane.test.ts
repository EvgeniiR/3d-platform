import { reconcileLiveProgress, reconcileLiveStepPlane } from './workspaceView/stepProgress';
import { stepPlaneOf } from './workspaceView/projectionView';
import { buildSolveInput } from './solveInput';
import { describe, expect, it } from 'vitest';
import { vParallel } from '../math/vec3';
import { solve } from '../solve/solvers';
import type { Solution } from '../solve/types';
import { LIBRARY } from '../tasks/library';
import { applyDocumentState, createInitialState, toDocumentState, type Action, type AppState } from './store';
import { run } from '../test/storeHarness';

/**
 * “Draw in true shape”: the drawing stands on a step's own plane for as long as that step
 * is on screen. The choice belongs to the running lesson — never to the document, the undo
 * history or a reopened lesson (D-016) — and choosing any base in the drawing's own list
 * returns to the lesson's base.
 */

function explain(state: AppState): Solution {
  const outcome = solve(state.taskKind, { ...buildSolveInput(state), method: state.solutionMethod });
  if (!outcome.ok) throw new Error(outcome.error);
  return outcome.solution;
}

/** The actual cube proof, every step open, with its linear angle plane on the drawing. */
function onStepPlane(): { state: AppState; stepId: string } {
  const task = LIBRARY.find((candidate) => candidate.id === 'cube-planes-angle')!;
  const solved = run(createInitialState(), { type: 'load-library-task', task }, { type: 'solve' });
  const steps = explain(solved).steps;
  const opened = run(solved, { type: 'reveal-all', stepIds: steps.map((step) => step.id) });
  const step = steps.find((candidate) => candidate.view?.trueShape);
  if (!step) throw new Error('the dihedral angle has no step with a plane');
  return { state: run(opened, { type: 'show-step-plane', stepId: step.id }), stepId: step.id };
}

describe('a step plane on the orthographic drawing', () => {
  it('makes the step active, and edits neither the document nor the history', () => {
    const { state, stepId } = onStepPlane();
    expect(state.stepPlaneId).toBe(stepId);
    expect(state.activeStepId).toBe(stepId);
    const before = run(state, { type: 'set-presentation', key: 'projectionBase', value: null });
    expect(state.revision).toBe(before.revision);
    expect(state.history.past.length).toBe(before.history.past.length);
    expect(JSON.stringify(toDocumentState(state))).toBe(JSON.stringify(toDocumentState(before)));
    expect(JSON.stringify(toDocumentState(state))).not.toContain(stepId);
  });

  it('gives way to any base chosen in the list — the saved one included — without a new revision', () => {
    const { state } = onStepPlane();
    const same = run(state, { type: 'set-presentation', key: 'projectionBase', value: state.presentation.projectionBase });
    expect(same.stepPlaneId).toBeNull();
    expect(same.revision).toBe(state.revision);
    const face = run(state, { type: 'set-presentation', key: 'projectionBase', value: { kind: 'vertex', id: 'A' } });
    expect(face.stepPlaneId).toBeNull();
    expect(face.presentation.projectionBase).toEqual({ kind: 'vertex', id: 'A' });
    expect(face.revision).toBe(state.revision + 1);
  });

  it('moves to another step on its press, and survives the tab and the figure beside it', () => {
    // The view consumer validates geometry; this reducer records whichever disclosed step the caller supplies.
    const stepIds = ['first-disclosed-plane', 'second-disclosed-plane'];
    const opened = run(createInitialState(), { type: 'solve' }, { type: 'reveal-all', stepIds });
    const first = run(opened, { type: 'show-step-plane', stepId: stepIds[0] });
    const second = run(first, { type: 'show-step-plane', stepId: stepIds[1] });
    expect(second.stepPlaneId).toBe(stepIds[1]);
    expect(second.activeStepId).toBe(stepIds[1]);
    expect(second.revision).toBe(first.revision);
    expect(second.history).toBe(first.history);
    const { state, stepId } = onStepPlane();
    const shown = run(
      state,
      { type: 'set-presentation', key: 'centerView', value: 'figure' },
      { type: 'set-presentation', key: 'centerView', value: 'projection' },
      { type: 'set-presentation', key: 'withFigure', value: false },
      { type: 'set-active-step', id: null },
      { type: 'reveal-next', stepIds: explain(state).steps.map((step) => step.id) },
    );
    expect(shown.stepPlaneId).toBe(stepId);
  });

  it('follows a moving point while the answer is followed, and ends with a change of structure', () => {
    const task = LIBRARY.find((candidate) => candidate.id === 'school-prism3-quarter-edge')!;
    const solved = run(createInitialState(), { type: 'load-library-task', task }, { type: 'solve' });
    const steps = explain(solved).steps;
    const step = steps.find((candidate) => candidate.view?.trueShape)!;
    const start = run(
      solved,
      { type: 'reveal-all', stepIds: steps.map((candidate) => candidate.id) },
      { type: 'toggle-hide-answer' },
      { type: 'set-follow-answer', value: true },
      { type: 'show-step-plane', stepId: step.id },
    );
    const moved = run(start, { type: 'set-point-param', id: 'M', key: 'n', value: '1' });
    expect(moved.stepPlaneId).toBe(step.id);
    // The plane is the step's view as the solution now computes it — here the vertical plane
    // through A and C, which M moves in — so the drawing stays on the step, showing it anew.
    const current = explain(moved);
    const progress = reconcileLiveProgress(
      steps.map((entry) => entry.id),
      current.steps.map((entry) => entry.id),
      {
        revealed: moved.revealed,
        activeStepId: moved.activeStepId,
        stage: moved.revealedStage,
      },
      moved.followAnswer,
    );
    const stepPlaneId = reconcileLiveStepPlane(steps, current.steps, moved.stepPlaneId, progress.revealed, moved.followAnswer);
    const synced = run(moved, { type: 'sync-step-progress', ...progress, stepPlaneId });
    expect(synced.stepPlaneId).not.toBeNull();
    const after = stepPlaneOf(current, synced.stepPlaneId!, synced.revealed, synced.revealedStage);
    expect(after?.view.trueShape).toBe(true);
    expect(vParallel(after!.view.direction, step.view!.direction)).toBe(true);
    expect(synced.revision).toBe(moved.revision);
    expect(synced.history).toBe(moved.history);
    expect(run(start, { type: 'rename-point', id: 'M', name: 'K' }).stepPlaneId).toBeNull();
  });

  it('goes with the revealed steps: collapsed, solved again, another method, another question, another document', () => {
    const { state } = onStepPlane();
    const endings: [string, Action][] = [
      ['collapsed steps', { type: 'collapse-steps' }],
      ['a new solve', { type: 'solve' }],
      // The task opens with the geometric method, so the other method is the coordinate one.
      ['another method', { type: 'set-solution-method', method: 'coordinate' }],
      ['another question', { type: 'set-task-kind', kind: 'angle-lines' }],
      ['another figure', { type: 'set-template', id: 'tetrahedron' }],
    ];
    for (const [trail, action] of endings) expect(run(state, action).stepPlaneId, trail).toBeNull();
    const reopened = applyDocumentState(state, toDocumentState(state));
    expect(reopened.stepPlaneId).toBeNull();
    expect(reopened.presentation.projectionBase).toEqual(state.presentation.projectionBase);
    expect(createInitialState().stepPlaneId).toBeNull();
  });
});
