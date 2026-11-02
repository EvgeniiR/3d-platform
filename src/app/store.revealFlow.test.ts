import { buildSolveInput } from './solveInput';
import { describe, expect, it } from 'vitest';
import { vApprox } from '../math/vec3';
import { resolveScene } from '../model/resolveScene';
import { solve } from '../solve/solvers';
import type { SolveOutcome } from '../solve/types';
import { LIBRARY } from '../tasks/library';
import { questionShape } from './questionScene';
import { applyDocumentState, createInitialState, toDocumentState, type Action, type AppState } from './store';
import { run } from '../test/storeHarness';

/**
 * The two changes to the reveal flow.
 *
 * “Update answer as you edit” (D-024): an exploration the teacher opens over a shown answer keeps
 * that answer, the open steps and their stage through a change of the question's values,
 * and ends — hiding the answer as before — at any change of its structure.
 *
 * “Reveal steps in two taps”: with the option on, “Next step” opens a step's question before
 * its formulas; with it off, nothing about the reveal changes.
 */

/** The explanation the workspace would draw for this state, through the same pipeline. */
function explain(state: AppState): SolveOutcome {
  return solve(state.taskKind, { ...buildSolveInput(state), method: state.solutionMethod, scale: state.scale });
}

function answer(state: AppState): string {
  const outcome = explain(state);
  if (!outcome.ok) throw new Error(outcome.error);
  return outcome.solution.answerTex;
}

function stepIds(state: AppState): string[] {
  const outcome = explain(state);
  if (!outcome.ok) throw new Error(outcome.error);
  return outcome.solution.steps.map((step) => step.id);
}

/** “Triangular prism: point one quarter of the way along a lateral edge”: M divides CC₁ as 1 : 3. */
const PRISM = LIBRARY.find((task) => task.id === 'school-prism3-quarter-edge')!;

/** The prism task solved, two steps open, the answer shown, and the answer followed. */
function followAnswer(): AppState {
  const solved = run(createInitialState(), { type: 'load-library-task', task: PRISM }, { type: 'solve' });
  const ids = stepIds(solved);
  expect(ids.length).toBeGreaterThanOrEqual(2);
  const shown = run(
    solved,
    { type: 'reveal-next', stepIds: ids },
    { type: 'reveal-next', stepIds: ids },
    { type: 'toggle-hide-answer' },
    { type: 'set-follow-answer', value: true },
  );
  expect(shown.followAnswer).toBe(true);
  return shown;
}

function expectAnswerKept(before: AppState, after: AppState, trail: string): void {
  expect(after.solved, `${trail}: solved`).toBe(true);
  expect(after.solutionStale, `${trail}: not stale`).toBe(false);
  expect(after.hideAnswer, `${trail}: the answer stays shown`).toBe(false);
  expect(after.revealed, `${trail}: the open steps stay open`).toBe(before.revealed);
  expect(after.revealedStage, `${trail}: the stage stays`).toBe(before.revealedStage);
  expect(after.activeStepId, `${trail}: the cues stay on their step`).toBe(before.activeStepId);
  expect(after.followAnswer, `${trail}: the exploration goes on`).toBe(true);
}

function expectAnswerHidden(after: AppState, trail: string): void {
  expect(after.followAnswer, `${trail}: the exploration ends`).toBe(false);
  expect(after.revealed, `${trail}: the steps close`).toBe(0);
  expect(after.solved && !after.hideAnswer, `${trail}: no answer is shown`).toBe(false);
}

describe('“Update answer as you edit”: the answer follows a change of values', () => {
  it('keeps the answer and the open steps through a typed ratio, and recomputes the answer', () => {
    const start = followAnswer();
    const first = answer(start);

    const moved = run(start, { type: 'set-point-param', id: 'M', key: 'n', value: '1' });
    expectAnswerKept(start, moved, 'CM : MC₁ = 1 : 1');
    expect(moved.revision).toBe(start.revision + 1);
    expect(answer(moved)).not.toBe(first);

    const further = run(moved, { type: 'set-point-param', id: 'M', key: 'n', value: '0' });
    expectAnswerKept(start, further, 'M at C₁');
    expect(answer(further)).not.toBe(answer(moved));
  });

  it('keeps the answer through a typed dimension of the figure', () => {
    const start = followAnswer();
    const taller = run(start, { type: 'set-template-param', key: 'h', value: '16' });
    expect(taller.scene).not.toBe(start.scene);
    expectAnswerKept(start, taller, 'h = 16');
    expect(answer(taller)).not.toBe(answer(start));
  });

  it('keeps the answer through every snapped step of a drag along the edge, and at its end', () => {
    const start = followAnswer();
    const resolved = resolveScene(start.scene);
    const c = vApprox(resolved.byId.get('C')!.position!);
    const c1 = vApprox(resolved.byId.get('C1')!.position!);
    let state = run(start, { type: 'drag-start', id: 'M' });
    const answers = new Set<string>();
    for (let share = 0; share <= 1.0001; share += 0.1) {
      state = run(state, {
        type: 'drag-move',
        id: 'M',
        at: [0, 1, 2].map((axis) => c[axis] + (c1[axis] - c[axis]) * share) as [number, number, number],
      });
      expectAnswerKept(start, state, `share ${share.toFixed(1)}`);
      const outcome = explain(state);
      if (outcome.ok) answers.add(outcome.solution.answerTex);
    }
    expect(answers.size, 'the answer moved with the point').toBeGreaterThan(3);
    const ended = run(state, { type: 'drag-end' });
    expectAnswerKept(start, ended, 'drag end');
    expect(ended.history.past.length).toBe(start.history.past.length + 1);
  });

  it('follows an undo and a redo of a change of values', () => {
    const start = followAnswer();
    const moved = run(start, { type: 'set-point-param', id: 'M', key: 'n', value: '1' });
    const undone = run(moved, { type: 'undo' });
    expectAnswerKept(start, undone, 'undo');
    expect(answer(undone)).toBe(answer(start));
    const redone = run(undone, { type: 'redo' });
    expectAnswerKept(start, redone, 'redo');
    expect(answer(redone)).toBe(answer(moved));
  });

  it('ends at any change of the structure and hides the answer as before', () => {
    const start = followAnswer();
    const structural: [string, Action][] = [
      ['a renamed point', { type: 'rename-point', id: 'M', name: 'K' }],
      ['a new construction', { type: 'add-derived-point', def: { kind: 'midpoint', a: 'A', b: 'B' } }],
      ['a removed point', { type: 'remove-point', id: 'M' }],
      ['another task', { type: 'set-task-kind', kind: 'distance-point-plane' }],
      ['other task data', { type: 'slot-remove-point', key: 'line', index: 1 }],
      ['another figure', { type: 'set-template', id: 'cube' }],
    ];
    for (const [trail, action] of structural) {
      const after = run(start, action);
      expect(
        questionShape(after.scene) !== questionShape(start.scene) ||
          after.taskKind !== start.taskKind ||
          JSON.stringify(after.slots) !== JSON.stringify(start.slots),
        `${trail} is a change of structure`,
      ).toBe(true);
      expectAnswerHidden(after, trail);
      expect(after.solutionStale, `${trail}: the old answer is marked stale`).toBe(true);
    }
    // A method switch is a new argument, not a new position: it hides the answer and the
    // steps, and the exploration ends with them.
    const method = run(start, { type: 'set-solution-method', method: 'coordinate' });
    expectAnswerHidden(method, 'another method');
  });

  it('keeps the exploration over a position the solver refuses, and moving back restores the answer', () => {
    const start = followAnswer();
    const refused = run(start, { type: 'set-point-param', id: 'M', key: 'm', value: '1/' });
    expectAnswerKept(start, refused, 'an unreadable ratio');
    const refusal = explain(refused);
    expect(refusal.ok, 'the solver refuses the position').toBe(false);
    // By the point's own reason, the one the status line gives, not by counting the
    // points the line is left with.
    const point = resolveScene(refused.scene).byId.get('M');
    expect(point?.error).toBeTruthy();
    if (!refusal.ok) expect(refusal.error).toBe(`Точка M: ${point!.error}`);
    const back = run(refused, { type: 'set-point-param', id: 'M', key: 'm', value: '1' });
    expectAnswerKept(start, back, 'back to a readable ratio');
    expect(answer(back)).toBe(answer(start));
  });

  it('returns later edits to the ordinary rule once switched off, hiding nothing by itself', () => {
    const start = followAnswer();
    const off = run(start, { type: 'set-follow-answer', value: false });
    expect(off.followAnswer).toBe(false);
    expect(off.hideAnswer).toBe(false);
    expect(off.revealed).toBe(start.revealed);
    expect(off.revision).toBe(start.revision);
    const moved = run(off, { type: 'set-point-param', id: 'M', key: 'n', value: '1' });
    expectAnswerHidden(moved, 'a change of values without the exploration');
    expect(moved.solutionStale).toBe(true);
  });

  it('is offered over a shown answer only, and hiding the answer ends it', () => {
    const loaded = run(createInitialState(), { type: 'load-library-task', task: PRISM });
    expect(run(loaded, { type: 'set-follow-answer', value: true }).followAnswer, 'nothing solved').toBe(false);
    const solved = run(loaded, { type: 'solve' });
    expect(run(solved, { type: 'set-follow-answer', value: true }).followAnswer, 'the answer is hidden').toBe(false);
    const start = followAnswer();
    const hidden = run(start, { type: 'toggle-hide-answer' });
    expect(hidden.followAnswer).toBe(false);
    // A new solve hides the answer, so it ends the exploration too.
    expect(run(start, { type: 'solve' }).followAnswer).toBe(false);
  });

  it('belongs to the running lesson: not to the document, the history or a reopened lesson', () => {
    const start = followAnswer();
    const document = toDocumentState(start);
    expect(JSON.stringify(document)).not.toContain('followAnswer');
    expect(JSON.stringify(document)).not.toContain('revealedStage');
    expect(applyDocumentState(start, document).followAnswer).toBe(false);
    expect(run(start, { type: 'apply-document', document }).followAnswer).toBe(false);
    expect(run(start, { type: 'load-library-task', task: PRISM }).followAnswer).toBe(false);
    // Neither the switch nor the edits it follows lay down an undo step of their own.
    expect(start.history.past.length).toBe(run(start, { type: 'set-follow-answer', value: false }).history.past.length);
  });
});

const THREE = ['first', 'second', 'third'];

function walk(state: AppState, presses: number): [number, string, string | null][] {
  const trail: [number, string, string | null][] = [];
  let current = state;
  for (let press = 0; press < presses; press += 1) {
    current = run(current, { type: 'reveal-next', stepIds: THREE });
    trail.push([current.revealed, current.revealedStage, current.activeStepId]);
  }
  return trail;
}

describe('“Reveal steps in two taps”: a step opens its question before its formulas', () => {
  it('opens each step at once while the option is off', () => {
    expect(walk(createInitialState(), 4)).toEqual([
      [1, 'full', 'first'],
      [2, 'full', 'second'],
      [3, 'full', 'third'],
      [3, 'full', null],
    ]);
  });

  it('opens the question, then the formulas, step after step, while the option is on', () => {
    const option = run(createInitialState(), { type: 'set-presentation', key: 'stepReveal', value: 'question' });
    expect(walk(option, 7)).toEqual([
      [1, 'question', 'first'],
      [1, 'full', 'first'],
      [2, 'question', 'second'],
      [2, 'full', 'second'],
      [3, 'question', 'third'],
      [3, 'full', 'third'],
      [3, 'full', 'third'],
    ]);
  });

  it('brings the class back to a waiting step when its formulas open', () => {
    const waiting = run(
      createInitialState(),
      { type: 'set-presentation', key: 'stepReveal', value: 'question' },
      { type: 'reveal-next', stepIds: THREE },
      { type: 'reveal-next', stepIds: THREE },
      { type: 'reveal-next', stepIds: THREE },
      { type: 'set-active-step', id: null },
    );
    expect([waiting.revealed, waiting.revealedStage, waiting.activeStepId]).toEqual([2, 'question', null]);
    const open = run(waiting, { type: 'reveal-next', stepIds: THREE });
    expect([open.revealed, open.revealedStage, open.activeStepId]).toEqual([2, 'full', 'second']);
  });

  it('steps back through exactly the states stepping forward went through, in both modes', () => {
    for (const mode of ['full', 'question'] as const) {
      let state = run(createInitialState(), { type: 'set-presentation', key: 'stepReveal', value: mode });
      const trail = [state];
      // Forward until nothing more opens; every state on the way is recorded.
      for (let press = 0; press < 10; press += 1) {
        const next = run(state, { type: 'reveal-next', stepIds: THREE });
        // Past the last step a press only drops the focus to the final drawing.
        if (next.revealed === state.revealed && next.revealedStage === state.revealedStage) break;
        state = next;
        trail.push(state);
      }
      expect(state.revealed, mode).toBe(3);
      const key = (value: AppState) => [value.revealed, value.revealedStage, value.activeStepId];
      for (let index = trail.length - 2; index >= 0; index -= 1) {
        state = run(state, { type: 'reveal-prev', stepIds: THREE });
        expect(key(state), `${mode}: back to state ${index}`).toEqual(key(trail[index]));
      }
      // Before the first step there is nothing to go back to.
      expect(run(state, { type: 'reveal-prev', stepIds: THREE })).toBe(state);
    }
  });

  it('steps back from an all-open solution and keeps the answer and the final-drawing choice rules', () => {
    const all = run(createInitialState(), { type: 'reveal-all', stepIds: THREE });
    const one = run(all, { type: 'reveal-prev', stepIds: THREE });
    expect([one.revealed, one.revealedStage, one.activeStepId]).toEqual([2, 'full', 'second']);
    const twoPress = run(
      createInitialState(),
      { type: 'set-presentation', key: 'stepReveal', value: 'question' },
      { type: 'reveal-all', stepIds: THREE },
      { type: 'reveal-prev', stepIds: THREE },
    );
    expect([twoPress.revealed, twoPress.revealedStage, twoPress.activeStepId]).toEqual([3, 'question', 'third']);
    // The answer is a separate state: stepping back neither hides nor shows it.
    const shown = run(all, { type: 'toggle-hide-answer' });
    expect(run(shown, { type: 'reveal-prev', stepIds: THREE }).hideAnswer).toBe(shown.hideAnswer);
  });

  it('opens everything in full with “Show all steps” and closes everything with “Collapse steps”', () => {
    const waiting = run(
      createInitialState(),
      { type: 'set-presentation', key: 'stepReveal', value: 'question' },
      { type: 'reveal-next', stepIds: THREE },
    );
    const all = run(waiting, { type: 'reveal-all', stepIds: THREE });
    expect([all.revealed, all.revealedStage, all.activeStepId]).toEqual([3, 'full', null]);
    const collapsed = run(waiting, { type: 'collapse-steps' });
    expect([collapsed.revealed, collapsed.revealedStage, collapsed.activeStepId]).toEqual([0, 'full', null]);
    // After collapsing, the walk starts again from the first question.
    expect(walk(collapsed, 1)).toEqual([[1, 'question', 'first']]);
  });

  it('carries the stage over a recomputed solution', () => {
    const waiting = run(
      createInitialState(),
      { type: 'set-presentation', key: 'stepReveal', value: 'question' },
      { type: 'reveal-next', stepIds: THREE },
    );
    const synced = run(waiting, { type: 'sync-step-progress', revealed: 2, activeStepId: 'first', stage: 'question' });
    expect([synced.revealed, synced.revealedStage, synced.activeStepId]).toEqual([2, 'question', 'first']);
    expect(run(synced, { type: 'sync-step-progress', revealed: 2, activeStepId: 'first', stage: 'question' })).toBe(synced);
  });

  it('opens a waiting step in full when the option is switched off, and never keeps a stage without a step', () => {
    const waiting = run(
      createInitialState(),
      { type: 'set-presentation', key: 'stepReveal', value: 'question' },
      { type: 'reveal-next', stepIds: THREE },
    );
    const off = run(waiting, { type: 'set-presentation', key: 'stepReveal', value: 'full' });
    expect([off.revealed, off.revealedStage]).toEqual([1, 'full']);
    // A stage reported for an empty reveal, or for a lesson that opens steps at once, is
    // not a state the workspace can be in.
    expect(run(waiting, { type: 'sync-step-progress', revealed: 0, activeStepId: null, stage: 'question' }).revealedStage).toBe('full');
    expect(
      run(createInitialState(), { type: 'sync-step-progress', revealed: 1, activeStepId: null, stage: 'question' }).revealedStage,
    ).toBe('full');
  });

  it('is lesson preparation: saved with the document, no undo step, and no effect on a solution', () => {
    const solved = run(createInitialState(), { type: 'load-library-task', task: PRISM }, { type: 'solve' });
    const option = run(solved, { type: 'set-presentation', key: 'stepReveal', value: 'question' });
    expect(option.presentation.stepReveal).toBe('question');
    expect(option.revision).toBe(solved.revision + 1);
    expect(option.history).toBe(solved.history);
    expect(option.solved).toBe(true);
    expect(run(option, { type: 'set-presentation', key: 'stepReveal', value: 'question' })).toBe(option);

    const document = toDocumentState(option);
    expect(document.presentation.stepReveal).toBe('question');
    const reopened = applyDocumentState(createInitialState(), document);
    expect(reopened.presentation.stepReveal).toBe('question');
    // The way of opening is prepared; how far the steps were opened is not.
    expect([reopened.revealed, reopened.revealedStage, reopened.solved]).toEqual([0, 'full', false]);
  });

  it('composes with the exploration: a change of values keeps a step waiting at its question', () => {
    const start = run(
      createInitialState(),
      { type: 'load-library-task', task: PRISM },
      { type: 'set-presentation', key: 'stepReveal', value: 'question' },
      { type: 'solve' },
    );
    const ids = stepIds(start);
    const waiting = run(
      start,
      { type: 'reveal-next', stepIds: ids },
      { type: 'reveal-next', stepIds: ids },
      { type: 'reveal-next', stepIds: ids },
      { type: 'toggle-hide-answer' },
      { type: 'set-follow-answer', value: true },
    );
    expect([waiting.revealed, waiting.revealedStage, waiting.followAnswer]).toEqual([2, 'question', true]);
    const moved = run(waiting, { type: 'set-point-param', id: 'M', key: 'n', value: '1' });
    expectAnswerKept(waiting, moved, 'a change of values at a question');
    const structural = run(waiting, { type: 'rename-point', id: 'M', name: 'K' });
    expect([structural.revealed, structural.revealedStage, structural.followAnswer]).toEqual([0, 'full', false]);
  });
});
