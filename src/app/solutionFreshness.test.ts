import { describe, expect, it } from 'vitest';
import { SYMBOL_SCALE } from '../math/dimension';
import { LIBRARY } from '../tasks/library';
import type { Scene } from '../model/types';
import { applyDocumentState, createInitialState, reducer, toDocumentState, type Action, type AppState } from './store';
import { run } from '../test/storeHarness';

/**
 * The two flags that describe an answer, and the one pair they never form.
 *
 * `solved` says an answer is on the screen; `solutionStale` says the last answer stopped
 * describing the figure. The reducer treats them as one decision: every edit that raises
 * `solutionStale` drops `solved` in the very same object, `solve` sets `solved` and
 * clears `solutionStale`, and an opened document arrives with both clear because
 * `DocumentState` carries neither. So `solved && solutionStale` is not a state the
 * platform can be in — and the status strip used to hold two sentences written for it
 * (“The figure changed after the solution…”), which nobody could ever read and no test could
 * ever fail on.
 *
 * The claim is checked here rather than asserted in prose: a corpus of edits is walked in
 * pairs from a solved state, and the pair is looked for after every single transition.
 * The walk is also required to reach `solutionStale` itself, so a corpus that quietly
 * stopped invalidating anything cannot make the invariant pass by touching nothing.
 */

/** A ready scene to hand to `load-scene`, built through the template's own defaults. */
function templateScene(id: string): Scene {
  return reducer(createInitialState(), { type: 'set-template', id }).scene;
}

function solvedCube(): AppState {
  const solved = reducer(createInitialState(), { type: 'solve' });
  expect(solved.solved, 'the default cube task solves out of the box').toBe(true);
  expect(solved.solutionStale).toBe(false);
  return solved;
}

/** The same task with its answer shown and followed (D-024). */
function exploringCube(): AppState {
  const following = run(solvedCube(), { type: 'toggle-hide-answer' }, { type: 'set-follow-answer', value: true });
  expect(following.followAnswer).toBe(true);
  return following;
}

/** Every edit the corpus needs a live id for, taken from the state it will be run on. */
function corpusFor(state: AppState): Action[] {
  const vertex = state.scene.points.find((point) => point.role === 'vertex')!;
  const slotKey = Object.keys(state.slots)[0];
  return [
    // Edits that change the mathematical question — the invalidating half.
    { type: 'set-point-coord', id: vertex.id, axis: 'x', value: '9' },
    { type: 'set-point-coord', id: vertex.id, axis: 'z', value: '1/3' },
    { type: 'add-vertex' },
    { type: 'remove-point', id: vertex.id },
    { type: 'set-template', id: 'pyramid' },
    { type: 'reset-figure' },
    { type: 'set-task-kind', kind: 'distance-point-line' },
    { type: 'clear-slots' },
    { type: 'restart-slot', key: slotKey },
    { type: 'slot-remove-point', key: slotKey, index: 0 },
    { type: 'load-library-task', task: LIBRARY[0] },
    { type: 'load-scene', scene: templateScene('tetrahedron') },
    { type: 'apply-document', document: toDocumentState(createInitialState()) },
    // A drag is a transaction: its own branch of the reducer decides the flags at `end`.
    { type: 'drag-start', id: vertex.id },
    { type: 'drag-move', id: vertex.id, at: [3, 3, 3] },
    { type: 'drag-end' },
    { type: 'drag-cancel' },
    // Edits that leave the question alone — the preserving half. The invariant has to
    // survive these too, and they are what makes an intermediate solved state to walk on.
    { type: 'solve' },
    { type: 'set-solution-method', method: 'synthetic' },
    { type: 'set-solution-method', method: 'volume' },
    { type: 'reveal-all', stepIds: ['coords'] },
    { type: 'collapse-steps' },
    { type: 'toggle-hide-answer' },
    // Following the answer keeps it through a change of values; it must never keep a
    // stale one, so the pair it forms with every edit above is walked too.
    { type: 'set-follow-answer', value: true },
    { type: 'set-presentation', key: 'stepReveal', value: 'question' },
    { type: 'set-scene-title', title: 'Урок' },
    { type: 'set-scale', scale: SYMBOL_SCALE },
    { type: 'set-flag', key: 'labels', value: false },
    { type: 'set-presentation', key: 'centerView', value: 'sketch' },
    { type: 'add-sketch-point', x: 2, y: 3 },
    { type: 'set-object-hidden', object: { kind: 'point', id: vertex.id }, hidden: true },
    { type: 'set-mode', mode: 'move' },
    { type: 'set-message', message: 'Точка удалена', undo: true },
    // Travel goes both ways over whatever the pair above produced.
    { type: 'undo' },
    { type: 'redo' },
  ];
}

function expectConsistent(state: AppState, trail: string): void {
  expect(state.solved && state.solutionStale, `${trail} left an answer both shown and stale`).toBe(false);
}

describe('an answer is either current or gone, never both', () => {
  it('never forms `solved && solutionStale` over a walk of edit pairs from a solved task, followed or not', () => {
    let sawStale = false;
    let sawSolvedAgain = false;

    for (const base of [solvedCube(), exploringCube()])
      for (const first of corpusFor(base)) {
        const after = reducer(base, first);
        expectConsistent(after, first.type);
        if (after.solutionStale) sawStale = true;

        for (const second of corpusFor(after)) {
          const then = reducer(after, second);
          const trail = `${first.type} → ${second.type}`;
          expectConsistent(then, trail);
          if (then.solutionStale) sawStale = true;
          if (then.solved) sawSolvedAgain = true;
          // And once more over travel, which is the one place that reads both flags back
          // out of a history entry instead of writing them from the action.
          expectConsistent(reducer(then, { type: 'undo' }), `${trail} → undo`);
          expectConsistent(run(then, { type: 'undo' }, { type: 'redo' }), `${trail} → undo → redo`);
        }
      }

    expect(sawStale, 'the corpus has to reach a stale answer, or it proves nothing').toBe(true);
    expect(sawSolvedAgain, 'the corpus has to reach a fresh answer again').toBe(true);
  });

  it('states the reachable half: an invalidating edit takes the answer down and marks it stale', () => {
    const base = solvedCube();
    const vertex = base.scene.points.find((point) => point.role === 'vertex')!;
    const edited = reducer(base, { type: 'set-point-coord', id: vertex.id, axis: 'x', value: '9' });

    expect(edited.solved).toBe(false);
    expect(edited.solutionStale).toBe(true);
    expect(edited.revealed).toBe(0);
    expect(edited.activeStepId).toBeNull();

    // Solving again is what clears the mark; nothing else in between does.
    const again = reducer(edited, { type: 'solve' });
    expect(again.solved).toBe(true);
    expect(again.solutionStale).toBe(false);
  });

  it('cannot import the pair either: a document carries neither flag', () => {
    const base = solvedCube();
    const vertex = base.scene.points.find((point) => point.role === 'vertex')!;
    const stale = reducer(base, { type: 'set-point-coord', id: vertex.id, axis: 'x', value: '9' });
    expect(stale.solutionStale).toBe(true);

    const document = toDocumentState(stale);
    expect(document).not.toHaveProperty('solved');
    expect(document).not.toHaveProperty('solutionStale');

    // Whatever the flags were on the screen, opening a document starts from a clean pair.
    for (const carrier of [base, stale]) {
      const opened = applyDocumentState(carrier, document);
      expect(opened.solved).toBe(false);
      expect(opened.solutionStale).toBe(false);
    }
  });
});
