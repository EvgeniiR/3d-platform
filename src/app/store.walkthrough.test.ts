import { describe, expect, it } from 'vitest';
import { LIBRARY } from '../tasks/library';
import { questionView } from './lessonAdditions';
import { sameLessonDocument } from './lessonChanges';
import {
  applyDocumentState,
  createInitialState,
  reducer,
  toDocumentState,
  toDraftHistoryRecord,
  type Action,
  type AppState,
} from './store';
import { explain, onBoard, run, stepIds, walking } from './walkthrough.testSupport';

/**
 * The walkthrough as the store keeps it (D-099): entering remembers the start, the reveal is
 * tracked with the question, a return is one undo step, and leaving offers what was built.
 */

const PRISM = LIBRARY.find((task) => task.id === 'school-prism3-quarter-edge')!;

function prism(open = 2): AppState {
  const state = walking(PRISM, undefined, open);
  if (!state) throw new Error('the prism task walks');
  return state;
}

const freePoint: Action = { type: 'add-derived-point', def: { kind: 'coords', x: '1/7', y: '2/7', z: '3/7' } };

function reveal(state: AppState) {
  return {
    solved: state.solved,
    solutionStale: state.solutionStale,
    revealed: state.revealed,
    revealedStage: state.revealedStage,
    activeStepId: state.activeStepId,
    hideAnswer: state.hideAnswer,
  };
}

describe('entering', () => {
  it('computes the solution hidden, selects the tool and remembers the start', () => {
    const board = run(onBoard(PRISM), { type: 'set-mode', mode: 'draw' }, { type: 'set-active-slot', key: 'point' });
    const entered = run(board, { type: 'enter-walkthrough', solve: true });
    expect(entered.walkthrough).toBe('card');
    expect(entered.solved).toBe(true);
    expect(entered.hideAnswer).toBe(true);
    expect(entered.revealed).toBe(0);
    expect(entered.mode).toBe('select');
    expect(entered.activeSlot).toBeNull();
    expect(entered.revision).toBe(board.revision);
    expect(entered.history).toBe(board.history);
    const checkpoint = entered.lessonCheckpoint!;
    expect(checkpoint.document.scene).toBe(board.scene);
    expect(checkpoint.reveal).toEqual(reveal(entered));
    expect(checkpoint.method).toBe(board.solutionMethod);
  });

  it('enters a solved task at the step it stands on', () => {
    const solved = run(onBoard(PRISM), { type: 'solve' });
    const ids = stepIds(solved);
    const there = run(solved, { type: 'reveal-next', stepIds: ids }, { type: 'reveal-next', stepIds: ids });
    const entered = run(there, { type: 'enter-walkthrough', solve: false });
    expect(entered.revealed).toBe(2);
    expect(entered.lessonCheckpoint!.reveal.revealed).toBe(2);
    expect(run(entered, { type: 'enter-walkthrough', solve: true })).toBe(entered);
  });

  it('settles a half-drawn segment before it begins', () => {
    const drawing = run(onBoard(PRISM), { type: 'set-mode', mode: 'draw' }, { type: 'pick-point', id: 'A' });
    expect(drawing.pendingSegmentStart).toBe('A');
    const entered = run(drawing, { type: 'enter-walkthrough', solve: true });
    expect(entered.pendingSegmentStart).toBeNull();
    expect(entered.lessonCheckpoint!.document.scene).toBe(drawing.scene);
  });

  it('folds and unfolds the card, and nothing else', () => {
    const state = prism();
    const folded = run(state, { type: 'set-walkthrough-view', view: 'collapsed' });
    expect(folded.walkthrough).toBe('collapsed');
    expect({ ...folded, walkthrough: 'card' }).toEqual(state);
    expect(run(onBoard(PRISM), { type: 'set-walkthrough-view', view: 'collapsed' }).walkthrough).toBeNull();
  });
});

describe('the checkpoint follows the reveal while the question is the start’s own', () => {
  it('tracks every step revealed on the untouched question', () => {
    const state = prism(0);
    const ids = stepIds(state);
    let now = state;
    for (let step = 1; step <= ids.length; step += 1) {
      now = run(now, { type: 'reveal-next', stepIds: ids });
      expect(now.lessonCheckpoint!.reveal.revealed).toBe(step);
      expect(now.lessonCheckpoint!.reveal.activeStepId).toBe(now.activeStepId);
    }
    now = run(now, { type: 'toggle-hide-answer' });
    expect(now.lessonCheckpoint!.reveal.hideAnswer).toBe(now.hideAnswer);
  });

  it('freezes after an edit of the question and brings the step back with the drawing', () => {
    const state = prism(3);
    const edited = run(state, { type: 'set-template-param', key: 'h', value: '16' });
    expect(edited.solved).toBe(false);
    expect(edited.revealed).toBe(0);
    expect(edited.lessonCheckpoint!.reveal.revealed).toBe(3);
    // The teacher goes on: the new solution is computed and walked a step.
    const again = run(edited, { type: 'solve' }, { type: 'reveal-next', stepIds: stepIds(run(edited, { type: 'solve' })) });
    expect(again.lessonCheckpoint!.reveal.revealed).toBe(3);

    const back = run(again, { type: 'return-to-walkthrough-start' });
    expect(back.scene).toBe(state.scene);
    expect(reveal(back)).toEqual(reveal(state));
    expect(back.walkthrough).toBe('card');
    expect(back.exploring).toBe(false);
    expect(back.stepPlaneId).toBeNull();
    expect(explain(back)).toEqual(explain(state));
  });

  it('is unmoved by a drawing the question does not name', () => {
    const state = prism(2);
    const drawn = run(state, freePoint, { type: 'add-segment', a: 'A', b: 'C1' });
    expect(drawn.scene).not.toBe(state.scene);
    expect(reveal(drawn)).toEqual(reveal(state));
    expect(drawn.lessonCheckpoint!.reveal).toEqual(state.lessonCheckpoint!.reveal);
    expect(drawn.revision).toBeGreaterThan(state.revision);
  });

  it('is not judged frame by frame while a point is dragged', () => {
    const state = prism(2);
    const dragging = run(state, { type: 'drag-start', id: 'M' }, { type: 'drag-move', id: 'M', at: [1, 2, 3] });
    expect(dragging.lessonCheckpoint).toBe(state.lessonCheckpoint);
  });
});

describe('returning the drawing to the start', () => {
  it('restores the document but keeps the title, the class variants and the preparation, in one undo step', () => {
    const state = prism(2);
    const titled = run(state, { type: 'set-scene-title', title: 'Моя задача' });
    const drawn = run(titled, freePoint, { type: 'set-flag', key: 'grid', value: true });
    const pasts = drawn.history.past.length;
    const back = run(drawn, { type: 'return-to-walkthrough-start' });
    expect(back.scene.title).toBe('Моя задача');
    expect(back.scene.points).toBe(state.scene.points);
    expect(back.classVariants).toBe(drawn.classVariants);
    expect(back.presentation.flags).toBe(drawn.presentation.flags);
    expect(back.history.past).toHaveLength(pasts + 1);
    expect(back.message).toMatchObject({ undo: true });
    expect(back.revision).toBe(drawn.revision + 1);
    const undone = run(back, { type: 'undo' });
    expect(undone.scene).toBe(drawn.scene);
    expect(reveal(undone)).toEqual(reveal(drawn));
  });

  it('clears a half-drawn segment and a drag on the way', () => {
    const drawn = run(prism(2), freePoint);
    const pending = run(drawn, { type: 'set-mode', mode: 'draw' }, { type: 'pick-point', id: 'A' });
    expect(pending.pendingSegmentStart).toBe('A');
    const back = run(pending, { type: 'return-to-walkthrough-start' });
    expect(back.pendingSegmentStart).toBeNull();
    expect(back.pendingSegmentPointIds).toEqual([]);
    const dragging = run(drawn, { type: 'drag-start', id: 'M' }, { type: 'drag-move', id: 'M', at: [1, 2, 3] });
    const released = run(dragging, { type: 'return-to-walkthrough-start' });
    expect(released.dragging).toBe(false);
    expect(released.scene.points).toEqual(prism(2).scene.points);
  });

  it('changes nothing when the drawing is the start', () => {
    const state = prism(2);
    expect(run(state, { type: 'return-to-walkthrough-start' })).toBe(state);
    expect(run(onBoard(PRISM), { type: 'return-to-walkthrough-start' }).history).toBe(onBoard(PRISM).history);
  });

  it('does not revert a method changed during the walkthrough, and shows the new solution from its start', () => {
    const state = prism(2);
    const other = state.solutionMethod === 'coordinate' ? 'synthetic' : 'coordinate';
    const switched = run(state, { type: 'set-solution-method', method: other }, freePoint);
    const back = run(switched, { type: 'return-to-walkthrough-start' });
    expect(back.solutionMethod).toBe(other);
    expect(back.solved).toBe(true);
    expect(back.revealed).toBe(0);
    expect(back.hideAnswer).toBe(true);
  });
});

describe('leaving', () => {
  it('drops the checkpoint when the drawing is the start, offers it when it is not', () => {
    const state = prism(2);
    const clean = run(state, { type: 'exit-walkthrough' });
    expect(clean.walkthrough).toBeNull();
    expect(clean.lessonCheckpoint).toBeNull();
    expect(reveal(clean)).toEqual(reveal(state));

    const left = run(state, { type: 'set-object-hidden', object: { kind: 'point', id: 'M' }, hidden: true }, { type: 'exit-walkthrough' });
    expect(left.walkthrough).toBeNull();
    expect(left.lessonCheckpoint).not.toBeNull();
    expect(sameLessonDocument(left.lessonCheckpoint!.document, state.lessonCheckpoint!.document)).toBe(true);
  });

  it('keeps the offer through preparation and drops it at the next change of the document', () => {
    const left = run(prism(2), freePoint, { type: 'exit-walkthrough' });
    expect(left.lessonCheckpoint).not.toBeNull();
    for (const action of [
      { type: 'set-flag', key: 'grid', value: true },
      { type: 'set-presentation', key: 'centerView', value: 'net' },
      { type: 'set-presentation', key: 'labelScale', value: 'large' },
      { type: 'set-solution-method', method: 'synthetic' },
      { type: 'set-scene-title', title: 'x' },
      { type: 'set-message', message: null },
    ] satisfies Action[]) {
      const after = run(left, action);
      expect(after.lessonCheckpoint, action.type).toBe(left.lessonCheckpoint);
    }
    expect(run(left, freePoint, { type: 'add-segment', a: 'A', b: 'C1' }).lessonCheckpoint).toBeNull();
    expect(run(left, { type: 'undo' }).lessonCheckpoint).toBeNull();
  });

  it('says the drawing made the solution stale when only objects were added, and the question when more changed', () => {
    const segment: Action = { type: 'add-segment', a: 'A', b: 'C1' };
    const left = run(prism(2), freePoint, segment, { type: 'exit-walkthrough' });
    expect(left.solutionStale).toBe(true);
    expect(left.solutionStaleCause).toBe('drawing');
    expect(run(left, { type: 'keep-walkthrough-changes' }).solutionStaleCause).toBe('drawing');
    const edited = run(left, { type: 'set-scale', scale: { kind: 'symbol' } } as Action);
    expect(edited.solutionStaleCause).toBe('question');
    // A question the solution was never computed for is not stale at all.
    expect(run(createInitialState(), freePoint).solutionStaleCause).toBeNull();
  });

  it('keeps the take-back after a return until the lesson changes or the walkthrough is left', () => {
    const walking = run(prism(2), freePoint);
    const returned = run(walking, { type: 'return-to-walkthrough-start' });
    expect(returned.message).toMatchObject({ undo: true, lasting: true });
    // Preparation and views are not the lesson: the notice stays.
    expect(run(returned, { type: 'set-presentation', key: 'centerView', value: 'net' }).message).toBe(returned.message);
    expect(run(returned, { type: 'set-flag', key: 'grid', value: true }).message).toBe(returned.message);
    // A change of the lesson ends it, and so does leaving the walkthrough.
    expect(run(returned, freePoint).message).toBeNull();
    expect(run(returned, { type: 'exit-walkthrough' }).message).toBeNull();
  });

  it('ends the offer by Keep, by a new entry and by Remove', () => {
    const left = run(prism(2), freePoint, { type: 'exit-walkthrough' });
    expect(run(left, { type: 'keep-walkthrough-changes' }).lessonCheckpoint).toBeNull();
    const again = run(left, { type: 'enter-walkthrough', solve: true });
    expect(again.lessonCheckpoint!.document.scene).toBe(left.scene);
    const removed = run(left, { type: 'return-to-walkthrough-start' });
    expect(removed.scene.points).toBe(left.lessonCheckpoint!.document.scene.points);
    expect(removed.lessonCheckpoint).toBeNull();
    // Keep means nothing while walking.
    const walkingState = prism(2);
    expect(run(walkingState, { type: 'keep-walkthrough-changes' })).toBe(walkingState);
  });
});

describe('a replaced document ends the walkthrough', () => {
  const replacing: [string, (state: AppState) => Action][] = [
    ['load-library-task', () => ({ type: 'load-library-task', task: LIBRARY[1] })],
    ['load-scene', (state) => ({ type: 'load-scene', scene: state.scene })],
    ['reset-figure', () => ({ type: 'reset-figure' })],
    ['apply-document', (state) => ({ type: 'apply-document', document: toDocumentState(state) })],
  ];
  for (const [name, make] of replacing) {
    it(`clears both on ${name}`, () => {
      const state = run(prism(2), freePoint);
      const after = run(state, make(state));
      expect(after.walkthrough).toBeNull();
      expect(after.lessonCheckpoint).toBeNull();
      const left = run(state, { type: 'exit-walkthrough' });
      expect(run(left, make(left)).lessonCheckpoint).toBeNull();
    });
  }

  it('never reaches a saved document, a snapshot, a history record or a reload', () => {
    const state = run(prism(2), freePoint);
    const plain = { ...state, walkthrough: null, lessonCheckpoint: null, reservedLabels: [] };
    expect(toDocumentState(state)).toEqual(toDocumentState(plain));
    expect(JSON.stringify(toDraftHistoryRecord(state))).not.toContain('lessonCheckpoint');
    expect(JSON.stringify(toDraftHistoryRecord(state))).toEqual(JSON.stringify(toDraftHistoryRecord(plain)));
    const reloaded = applyDocumentState(createInitialState(), toDocumentState(state));
    expect(reloaded.walkthrough).toBeNull();
    expect(reloaded.lessonCheckpoint).toBeNull();
    expect(questionView(state)).not.toBe(state.scene);
  });
});

describe('the walkthrough over the whole library', () => {
  it('returns to exactly the step reached, whatever step that was, after an edit of the question', () => {
    let checked = 0;
    for (const task of LIBRARY) {
      const solved = walking(task, undefined, 0);
      if (!solved) continue;
      const ids = stepIds(solved);
      const point = solved.scene.points.find((one) => one.role === 'vertex');
      if (!point) continue;
      for (let open = 0; open <= ids.length; open += 1) {
        let state = solved;
        for (let step = 0; step < open; step += 1) state = run(state, { type: 'reveal-next', stepIds: ids });
        const edited = run(state, { type: 'rename-point', id: point.id, name: 'Zq' });
        expect(edited.solved, `${task.id}: the edit restarts the steps`).toBe(false);
        const back = run(edited, { type: 'return-to-walkthrough-start' });
        expect(back.revealed, `${task.id}: ${open} steps`).toBe(open);
        expect(back.activeStepId, `${task.id}: ${open} steps`).toBe(state.activeStepId);
        expect(back.solved).toBe(true);
        expect(back.scene.points.map((one) => one.name)).toEqual(state.scene.points.map((one) => one.name));
      }
      checked += 1;
    }
    expect(checked).toBeGreaterThan(50);
  }, 120_000);
});

describe('the reducer is still the reducer outside the walkthrough', () => {
  it('lets a drawing hide the answer there, as ever', () => {
    const solved = run(onBoard(PRISM), { type: 'solve' });
    const drawn = run(solved, freePoint);
    expect(drawn.solved).toBe(false);
    expect(reducer(solved, { type: 'set-message', message: null }).solved).toBe(true);
  });
});
