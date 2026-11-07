import { describe, expect, it } from 'vitest';
import { run } from '../test/storeHarness';
import { createInitialState, toDocumentState, applyDocumentState, type Action, type AppState } from './store';
import { sceneMarks } from '../model/markDefinition';
import { hiddenObjects, namedByStatement } from './visibility';

/**
 * The teacher's own walkthrough as the store keeps it (D-104): it solves nothing, its reveal does not depend on
 * the question, and it ends with the walkthrough or a replaced document.
 */

const IDS = ['s1', 's2', 's3'];

function written(): AppState {
  const steps: Action[] = [];
  for (const id of IDS) {
    steps.push({ type: 'teacher-step-add' }, { type: 'teacher-step-text', id, field: 'title', value: `Шаг ${id}` });
  }
  return run(createInitialState(), ...steps, { type: 'teacher-answer', field: 'answer', value: '3' });
}

function teaching(open = 2): AppState {
  let state = run(written(), { type: 'enter-walkthrough', solve: false, source: 'teacher' });
  for (let index = 0; index < open; index += 1) state = run(state, { type: 'reveal-next', stepIds: IDS });
  return state;
}

const reveal = (state: AppState) => ({
  revealed: state.revealed,
  revealedStage: state.revealedStage,
  activeStepId: state.activeStepId,
  hideAnswer: state.hideAnswer,
});

describe('entering and leaving the teacher walkthrough', () => {
  it('solves nothing, hides the answer and remembers the start', () => {
    const entered = run(written(), { type: 'enter-walkthrough', solve: false, source: 'teacher' });
    expect(entered.walkthrough).toBe('card');
    expect(entered.walkthroughSource).toBe('teacher');
    expect(entered).toMatchObject({ solved: false, revealed: 0, hideAnswer: true });
    expect(entered.lessonCheckpoint).not.toBeNull();
    expect(run(entered, { type: 'solve' })).toBe(entered);
  });

  it('is not entered over a solution with no step', () => {
    const entered = run(createInitialState(), { type: 'enter-walkthrough', solve: false, source: 'teacher' });
    expect(entered.walkthroughSource).toBe('solver');
  });

  it('is the solver again when it is left, with the teacher reveal closed', () => {
    const left = run(teaching(), { type: 'exit-walkthrough' });
    expect(left.walkthroughSource).toBe('solver');
    expect(left).toMatchObject({ walkthrough: null, revealed: 0, hideAnswer: true, activeStepId: null });
  });

  it('ends with a replaced document', () => {
    const other = toDocumentState(createInitialState());
    const replaced = run(teaching(), { type: 'apply-document', document: other });
    expect(replaced).toMatchObject({ walkthrough: null, walkthroughSource: 'solver', revealed: 0 });
    expect(applyDocumentState(teaching(), other).walkthroughSource).toBe('solver');
    expect(run(teaching(), { type: 'reset-figure' }).walkthroughSource).toBe('solver');
  });

  it('switches to the other source from the first step with the answer hidden, and back', () => {
    const open = run(teaching(), { type: 'toggle-hide-answer' });
    const solver = run(open, { type: 'set-walkthrough-source', source: 'solver' });
    expect(solver).toMatchObject({ walkthroughSource: 'solver', revealed: 0, hideAnswer: true, solved: false });
    const back = run(solver, { type: 'set-walkthrough-source', source: 'teacher' });
    expect(back).toMatchObject({ walkthroughSource: 'teacher', revealed: 0, hideAnswer: true });
    const none = run(createInitialState(), { type: 'enter-walkthrough', solve: false });
    expect(run(none, { type: 'set-walkthrough-source', source: 'teacher' }).walkthroughSource).toBe('solver');
  });
});

describe('the reveal survives edits of the drawing', () => {
  const edits: [string, (state: AppState) => AppState][] = [
    [
      'a dragged point',
      (state) =>
        run(
          state,
          { type: 'add-derived-point', name: 'P', def: { kind: 'coords', x: '1', y: '1', z: '1' } },
          { type: 'drag-start', id: 'P' },
          { type: 'drag-move', id: 'P', at: [1, 2, 3] },
          { type: 'drag-end' },
        ),
    ],
    ['a dimension typed', (state) => run(state, { type: 'set-template-param', key: 'a', value: '7' })],
    ['another figure', (state) => run(state, { type: 'set-template', id: 'tetrahedron' })],
    ['a coordinate typed', (state) => run(state, { type: 'set-point-coord', id: 'A', axis: 'x', value: '1/3' })],
    ['a point removed', (state) => run(state, { type: 'remove-point', id: 'C1' })],
    ['an undo', (state) => run(state, { type: 'set-template-param', key: 'a', value: '5' }, { type: 'undo' })],
    ['a new task kind', (state) => run(state, { type: 'set-task-kind', kind: 'segment-length' })],
  ];

  for (const [name, edit] of edits) {
    it(`keeps the open steps, the active step and the hidden answer through ${name}`, () => {
      const open = run(teaching(2), { type: 'set-active-step', id: 's1' });
      const after = edit(open);
      expect(reveal(after)).toEqual(reveal(open));
      expect(after.walkthroughSource).toBe('teacher');
      expect(after.solved).toBe(false);
    });
  }

  it('keeps a shown answer shown', () => {
    const shown = run(teaching(3), { type: 'toggle-hide-answer' });
    expect(shown.hideAnswer).toBe(false);
    expect(run(shown, { type: 'set-template-param', key: 'a', value: '7' }).hideAnswer).toBe(false);
  });

  it('keeps the two presses of a step when the lesson asks for them', () => {
    let state = run(
      written(),
      { type: 'set-presentation', key: 'stepReveal', value: 'question' },
      { type: 'enter-walkthrough', solve: false, source: 'teacher' },
    );
    state = run(state, { type: 'reveal-next', stepIds: IDS });
    expect(state.revealedStage).toBe('question');
    expect(run(state, { type: 'set-template-param', key: 'a', value: '7' }).revealedStage).toBe('question');
  });
});

describe('a step taken from under the reveal', () => {
  it('clamps the reveal to the steps there are, and an undo does not reopen what was closed', () => {
    const all = run(teaching(3), { type: 'set-active-step', id: 's3' });
    const shorter = run(all, { type: 'teacher-step-remove', id: 's3' });
    expect(shorter).toMatchObject({ revealed: 2, activeStepId: null });
    const undone = run(shorter, { type: 'undo' });
    expect(undone.scene.teacherSolution?.steps).toHaveLength(3);
    expect(undone.revealed).toBe(2);
    const none = run(shorter, { type: 'teacher-step-remove', id: 's1' }, { type: 'teacher-step-remove', id: 's2' });
    expect(none.revealed).toBe(0);
  });
});

describe('what a step brings in', () => {
  function staged(): AppState {
    let state = run(createInitialState(), { type: 'add-derived-point', def: { kind: 'midpoint', a: 'A', b: 'B' } });
    const aux = state.scene.points.find((point) => point.role === 'aux')!;
    state = run(state, { type: 'add-segment', a: aux.id, b: 'C' }, { type: 'teacher-step-add' }, { type: 'teacher-step-add' });
    const drawn = state.scene.segments.find((segment) => segment.kind === 'drawn')!;
    return run(
      state,
      { type: 'teacher-step-object-add', id: 's2', list: 'appears', object: { kind: 'point', id: aux.id } },
      { type: 'teacher-step-object-add', id: 's2', list: 'appears', object: { kind: 'segment', id: drawn.id } },
    );
  }
  const ids = ['s1', 's2'];

  it('keeps them out of the drawings until the step is revealed, and only inside the teacher walkthrough', () => {
    const state = staged();
    const aux = state.scene.points.find((point) => point.role === 'aux')!.id;
    expect(hiddenObjects(state).points.has(aux)).toBe(false);
    let entered = run(state, { type: 'enter-walkthrough', solve: false, source: 'teacher' });
    expect(hiddenObjects(entered).points.has(aux)).toBe(true);
    expect(hiddenObjects(entered).segments.size).toBe(1);
    entered = run(entered, { type: 'reveal-next', stepIds: ids });
    expect(hiddenObjects(entered).points.has(aux)).toBe(true);
    entered = run(entered, { type: 'reveal-next', stepIds: ids });
    expect(hiddenObjects(entered).points.has(aux)).toBe(false);
    expect(hiddenObjects(entered).segments.size).toBe(0);
    entered = run(entered, { type: 'reveal-prev', stepIds: ids });
    expect(hiddenObjects(entered).points.has(aux)).toBe(true);
    expect(hiddenObjects(run(entered, { type: 'exit-walkthrough' })).points.has(aux)).toBe(false);
  });

  it('holds a mark back until its step, like a construction', () => {
    let state = run(staged(), { type: 'add-mark', mark: { kind: 'angle', at: 'A', a: 'B', b: 'C', arcs: 1 } });
    const mark = sceneMarks(state.scene)[0];
    state = run(state, { type: 'teacher-step-object-add', id: 's2', list: 'appears', object: { kind: 'mark', id: mark.id } });
    expect(hiddenObjects(state).marks.has(mark.id)).toBe(false);
    let entered = run(state, { type: 'enter-walkthrough', solve: false, source: 'teacher' });
    expect(hiddenObjects(entered).marks.has(mark.id)).toBe(true);
    entered = run(entered, { type: 'reveal-next', stepIds: ids }, { type: 'reveal-next', stepIds: ids });
    expect(hiddenObjects(entered).marks.has(mark.id)).toBe(false);
  });

  it('outranks the task that names the object', () => {
    const state = staged();
    const aux = state.scene.points.find((point) => point.role === 'aux')!.id;
    const named = run(state, { type: 'set-task-kind', kind: 'segment-length' }, { type: 'slot-add-point', key: 'segment', id: aux });
    expect(namedByStatement(named, { kind: 'point', id: aux })).toBe(true);
    const entered = run(named, { type: 'enter-walkthrough', solve: false, source: 'teacher' });
    expect(hiddenObjects(entered).points.has(aux)).toBe(true);
  });

  it('never offers "show all" for what a step has not brought in', () => {
    const entered = run(staged(), { type: 'enter-walkthrough', solve: false, source: 'teacher' });
    expect(sceneMarks(entered.scene)).toEqual([]);
    expect(hiddenObjects(entered).points.size).toBe(1);
  });
});
