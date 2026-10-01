import { describe, expect, it } from 'vitest';
import { vParallel } from '../math/vec3';
import { computeFigure, slotsToPoints, toSolvePoints } from '../model/figure';
import { resolveScene } from '../model/scene';
import { solve } from '../solve/solvers';
import type { Solution } from '../solve/types';
import { LIBRARY } from '../tasks/library';
import { applyDocumentState, createInitialState, reducer, toDocumentState, type Action, type AppState } from './store';

/**
 * «Вынести на плоскость»: the drawing stands on a step's own plane for as long as that step
 * is on screen. The choice belongs to the running lesson — never to the document, the undo
 * history or a reopened lesson (D-016) — and choosing any base in the drawing's own list
 * returns to the lesson's base.
 */

function run(state: AppState, ...actions: Action[]): AppState {
  return actions.reduce(reducer, state);
}

function explain(state: AppState): Solution {
  const resolved = resolveScene(state.scene);
  const figure = computeFigure(state.scene, resolved);
  const points = toSolvePoints(figure);
  const outcome = solve(state.taskKind, {
    scene: state.scene,
    slots: slotsToPoints(state.slots, points).slots,
    allPoints: points,
    faces: figure.faces.map((face) => face.positions),
    method: state.solutionMethod,
  });
  if (!outcome.ok) throw new Error(outcome.error);
  return outcome.solution;
}

/** «Куб: двугранный угол при ребре AB», every step open, the linear angle's plane on the drawing. */
function onStepPlane(): { state: AppState; stepId: string } {
  const task = LIBRARY.find((candidate) => candidate.id === 'cube-dihedral-abc1')!;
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
    const before = run(state, { type: 'set-projection-base', base: null });
    expect(state.revision).toBe(before.revision);
    expect(state.history.past.length).toBe(before.history.past.length);
    expect(JSON.stringify(toDocumentState(state))).toBe(JSON.stringify(toDocumentState(before)));
    expect(JSON.stringify(toDocumentState(state))).not.toContain(stepId);
  });

  it('gives way to any base chosen in the list — the saved one included — without a new revision', () => {
    const { state } = onStepPlane();
    const same = run(state, { type: 'set-projection-base', base: state.projectionBase });
    expect(same.stepPlaneId).toBeNull();
    expect(same.revision).toBe(state.revision);
    const face = run(state, { type: 'set-projection-base', base: { kind: 'vertex', id: 'A' } });
    expect(face.stepPlaneId).toBeNull();
    expect(face.projectionBase).toEqual({ kind: 'vertex', id: 'A' });
    expect(face.revision).toBe(state.revision + 1);
  });

  it('moves to another step on its press, and survives the tab and the figure beside it', () => {
    const { state, stepId } = onStepPlane();
    const other = explain(state).steps.find((step) => step.view?.trueShape && step.id !== stepId)!;
    expect(run(state, { type: 'show-step-plane', stepId: other.id }).stepPlaneId).toBe(other.id);
    const shown = run(state,
      { type: 'set-center-view', view: 'figure' },
      { type: 'set-center-view', view: 'projection' },
      { type: 'set-with-figure', value: false },
      { type: 'set-active-step', id: null },
      { type: 'reveal-next', stepIds: explain(state).steps.map((step) => step.id) });
    expect(shown.stepPlaneId).toBe(stepId);
  });

  it('follows a moving point while the answer is followed, and ends with a change of structure', () => {
    const task = LIBRARY.find((candidate) => candidate.id === 'school-prism3-quarter-edge')!;
    const solved = run(createInitialState(), { type: 'load-library-task', task }, { type: 'solve' });
    const steps = explain(solved).steps;
    const step = steps.find((candidate) => candidate.view?.trueShape)!;
    const start = run(solved,
      { type: 'reveal-all', stepIds: steps.map((candidate) => candidate.id) },
      { type: 'toggle-hide-answer' },
      { type: 'set-exploring', value: true },
      { type: 'show-step-plane', stepId: step.id });
    const moved = run(start, { type: 'set-point-param', id: 'M', key: 'n', value: '1' });
    expect(moved.stepPlaneId).toBe(step.id);
    // The plane is the step's view as the solution now computes it — here the vertical plane
    // through A and C, which M moves in — so the drawing stays on the step, showing it anew.
    const after = explain(moved).steps.find((candidate) => candidate.id === step.id)?.view;
    expect(after?.trueShape).toBe(true);
    expect(vParallel(after!.direction, step.view!.direction)).toBe(true);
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
    expect(reopened.projectionBase).toEqual(state.projectionBase);
    expect(createInitialState().stepPlaneId).toBeNull();
  });
});
