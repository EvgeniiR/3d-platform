import { describe, expect, it } from 'vitest';
import { computeFigure } from '../model/figure';
import { resolveScene } from '../model/resolveScene';
import { segmentId } from '../model/sceneObjects';
import { getTaskSpec, isPlaneSlotValue, slotIds } from '../solve/types';
import { solutionPointLabels } from '../solve/solutionLabels';
import { LIBRARY } from '../tasks/library';

import { questionScene } from './questionScene';
import { excludedLessonAdditions, questionView, withoutLessonAdditions } from './lessonAdditions';

import { statementReferenceNode, statementTextNode, type StatementNode } from './document';
import { toDocumentState, type Action, type AppState } from './store';
import { explain, METHODS, onBoard, run, walking } from './walkthrough.testSupport';

import { BOOK, floorFor, tasksFor, coverageFloor, revealOf, taskPoint } from './lessonAdditions.testSupport';

/**
 * The rule of D-024 for the walkthrough, checked over the whole library: what the teacher
 * draws after the walkthrough began and nothing in the question names is drawing; everything
 * else is the question as it always was.
 */

describe('what the question names is still the question', () => {
  const statementWith = (state: AppState, id: string): Action => {
    if (state.statement.mode !== 'scene') throw new Error('a library statement is a scene statement');
    return {
      type: 'set-scene-statement',
      nodes: [...state.statement.nodes, statementTextNode(' и '), statementReferenceNode({ kind: 'point', pointId: id })],
    };
  };

  describe('hides the answer when a point of the question is moved, renamed, resized, or a vertex is added', () => {
    let tasks = 0;
    it.each(BOOK)('$id', (task) => {
      const state = walking(task);
      const id = state && taskPoint(state);
      const point = id ? state.scene.points.find((one) => one.id === id) : undefined;
      if (!state || !point) return;
      tasks += 1;
      const before = questionScene(questionView(state));
      const edits: [string, Action | null][] = [
        ['a renamed point', { type: 'rename-point', id: point.id, name: 'Zq' }],
        [
          'a coordinate typed',
          point.def.kind === 'coords' ? { type: 'set-point-coord', id: point.id, axis: 'y', value: `${point.def.y}+1/3` } : null,
        ],
        [
          'a ratio typed',
          point.def.kind === 'ratio' ? { type: 'set-point-param', id: point.id, key: 'm', value: `${point.def.m}+1/3` } : null,
        ],
        [
          'a template parameter',
          state.scene.template
            ? {
                type: 'set-template-param',
                key: Object.keys(state.scene.template.params)[0],
                value: `${state.scene.template.params[Object.keys(state.scene.template.params)[0]]}0`,
              }
            : null,
        ],
        ['a vertex added', state.scene.template ? { type: 'add-vertex' } : null],
      ];
      for (const [label, action] of edits) {
        if (!action) continue;
        const after = run(state, action);
        if (after.scene === state.scene) continue;
        const trail = `${task.id}: ${label}`;
        expect(questionScene(questionView(after)), `${trail}: the key`).not.toBe(before);
        expect(after.solved, `${trail}: the solution`).toBe(false);
        expect(after.revealed, `${trail}: the steps`).toBe(0);
        expect(after.solved && !after.hideAnswer, `${trail}: no answer on show`).toBe(false);
      }
    });
    it('retains coverage across the task book', () => expect(tasks).toBeGreaterThan(floorFor(50)));
  });

  describe('takes an addition into the question as soon as the statement or the task data name it', () => {
    let checked = 0;
    it.each(BOOK)('$id', (task) => {
      const state = walking(task);
      if (!state || state.statement.mode !== 'scene') return;
      const drawn = run(state, { type: 'add-derived-point', def: { kind: 'coords', x: '1/7', y: '2/7', z: '3/7' } });
      const added = drawn.scene.points.find((point) => !state.scene.points.some((one) => one.id === point.id));
      if (!added || drawn.solved !== state.solved) return;
      expect(
        excludedLessonAdditions(
          drawn.scene,
          state.lessonCheckpoint!.document.scene,
          drawn.taskKind,
          drawn.slots,
          drawn.statement,
        ).points.has(added.id),
        task.id,
      ).toBe(true);

      // A text edit of the statement names nothing: the answer stays.
      const worded = run(drawn, {
        type: 'set-scene-statement',
        nodes: [...(drawn.statement as { nodes: StatementNode[] }).nodes, statementTextNode(' (рис.)')],
      });
      expect(worded.statement, `${task.id}: the statement was edited`).not.toBe(drawn.statement);
      expect(revealOf(worded), `${task.id}: a word names nothing`).toEqual(revealOf(drawn));

      // A token that names it makes it part of the question.
      const named = run(drawn, statementWith(drawn, added.id));
      expect(named.solved, `${task.id}: named by the statement`).toBe(false);
      expect(named.revealed).toBe(0);
      expect(
        excludedLessonAdditions(
          named.scene,
          state.lessonCheckpoint!.document.scene,
          named.taskKind,
          named.slots,
          named.statement,
        ).points.has(added.id),
      ).toBe(false);

      // So does a task field: the same holds for the data, whichever field it fills.
      const key = Object.keys(drawn.slots).find(
        (one) =>
          !isPlaneSlotValue(drawn.slots[one]) &&
          slotIds(drawn.slots[one]).length > 0 &&
          !getTaskSpec(drawn.taskKind).slots.find((slot) => slot.key === one)?.target,
      );
      if (key) {
        const filled = { ...drawn.slots, [key]: [added.id, ...slotIds(drawn.slots[key]).slice(1)] };
        expect(
          excludedLessonAdditions(drawn.scene, state.lessonCheckpoint!.document.scene, drawn.taskKind, filled, drawn.statement).points.has(
            added.id,
          ),
          `${task.id}: held by a field`,
        ).toBe(false);
        const replaced = run(drawn, { type: 'slot-remove-point', key, index: 0 }, { type: 'slot-add-point', key, id: added.id });
        expect(replaced.solved, `${task.id}: a field changed`).toBe(false);
      }
      checked += 1;
    });
    it('retains coverage across the task book', () => expect(checked).toBeGreaterThan(floorFor(50)));
  });

  it('keeps an addition in the question when an object of the checkpoint is built from it', () => {
    const task = LIBRARY.find((one) => one.id === 'school-prism3-quarter-edge')!;
    const state = walking(task)!;
    const drawn = run(state, { type: 'add-derived-point', def: { kind: 'coords', x: '1', y: '1', z: '1' } });
    const added = drawn.scene.points.find((point) => !state.scene.points.some((one) => one.id === point.id))!;
    const target = drawn.scene.points.find((point) => point.def.kind === 'ratio')!;
    const attached = {
      ...drawn.scene,
      points: drawn.scene.points.map((point) =>
        point.id === target.id
          ? { ...point, def: { kind: 'ratio' as const, a: added.id, b: (point.def as { b: string }).b, m: '1', n: '1' } }
          : point,
      ),
    };
    const excluded = excludedLessonAdditions(
      attached,
      state.lessonCheckpoint!.document.scene,
      drawn.taskKind,
      drawn.slots,
      drawn.statement,
    );
    expect(excluded.points.has(added.id)).toBe(false);
    expect(withoutLessonAdditions(attached, excluded)).toBe(attached);
  });
});

describe('leaving the walkthrough', () => {
  describe('keeps the solution and the steps when nothing the question reads was added', () => {
    let tasks = 0;
    it.each(BOOK)('$id', (task) => {
      const state = walking(task);
      if (!state) return;
      tasks += 1;
      const left = run(state, { type: 'exit-walkthrough' });
      expect(left.walkthrough, task.id).toBeNull();
      expect(revealOf(left), `${task.id}: progress kept`).toEqual(revealOf(state));
      expect(left.lessonCheckpoint, `${task.id}: nothing built, nothing to offer`).toBeNull();
      // Hiding a construction is looks: the drawing differs from the start, the question does not.
      const hideable = state.scene.points.find((point) => point.role === 'aux');
      if (hideable) {
        const hidden = run(state, { type: 'set-object-hidden', object: { kind: 'point', id: hideable.id }, hidden: true });
        const gone = run(hidden, { type: 'exit-walkthrough' });
        expect(revealOf(gone), `${task.id}: hiding keeps the solution`).toEqual(revealOf(state));
        expect(gone.lessonCheckpoint, `${task.id}: the difference is offered`).not.toBeNull();
      }
    });
    it('retains coverage across the task book', () => expect(tasks).toBeGreaterThan(floorFor(50)));
  });

  describe('computes the solution again when the additions change the question as read outside', () => {
    let tasks = 0;
    it.each(BOOK)('$id', (task) => {
      const state = walking(task);
      if (!state) return;
      const drawn = run(state, { type: 'add-derived-point', def: { kind: 'coords', x: '1/7', y: '2/7', z: '3/7' } });
      if (drawn.scene === state.scene || !drawn.solved) return;
      tasks += 1;
      const left = run(drawn, { type: 'exit-walkthrough' });
      expect(left.walkthrough, task.id).toBeNull();
      expect(left.solved, `${task.id}: another question outside`).toBe(false);
      expect(left.solutionStale, task.id).toBe(true);
      expect(left.revealed).toBe(0);
      expect(left.hideAnswer).toBe(true);
      expect(left.lessonCheckpoint, `${task.id}: the checkpoint holds the progress`).not.toBeNull();
      expect(left.lessonCheckpoint!.reveal.revealed).toBe(state.revealed);
      // Removing what was built brings the drawing and the progress back.
      const removed = run(left, { type: 'return-to-walkthrough-start' });
      expect(removed.scene.points, task.id).toEqual(state.scene.points);
      expect(removed.solved).toBe(true);
      expect(removed.revealed).toBe(state.revealed);
      expect(removed.activeStepId).toBe(state.activeStepId);
      expect(removed.hideAnswer).toBe(state.hideAnswer);
    });
    it('retains coverage across the task book', () => expect(tasks).toBeGreaterThan(floorFor(50)));
  });
});

describe('a new point never takes a label the shown solution writes', () => {
  /**
   * Every way a point gets its letter, repeated until the alphabet has run out of fresh names.
   * Only names given while a solution is shown count: an edit of the question ends the
   * solution, and with it the reservation.
   */
  function created(start: AppState, count: number): string[] {
    const names: string[] = [];
    let now = start;
    const step = (...actions: Action[]): void => {
      for (const action of actions) {
        const before = now;
        now = run(before, action);
        if (!before.solved) continue;
        for (const point of now.scene.points) {
          if (!before.scene.points.some((one) => one.id === point.id) && !names.includes(point.name)) names.push(point.name);
        }
      }
    };
    const geometry = computeFigure(start.scene, resolveScene(start.scene));
    const face = geometry.faces.find((candidate) => candidate.ids.length >= 3);
    const vertices = start.scene.points.filter((point) => point.role === 'vertex');
    for (let index = 1; index <= count; index += 1) {
      step({ type: 'add-derived-point', def: { kind: 'coords', x: `${index}/31`, y: `${index}/37`, z: `${index}/41` } });
      if (face) step({ type: 'add-derived-point', def: { kind: 'on-face', refs: face.ids, u: `${index}/33`, v: `${index}/47` } });
    }
    for (const a of vertices) {
      for (const b of vertices) {
        if (a.id < b.id) step({ type: 'add-derived-point', def: { kind: 'midpoint', a: a.id, b: b.id } });
      }
    }
    for (const candidate of geometry.faces) step({ type: 'add-face-circle', kind: 'face-circumcircle', refs: candidate.ids });
    // An intersection: the two diagonals of a quadrilateral face, drawn first.
    const quad = geometry.faces.find((candidate) => candidate.ids.length === 4);
    if (quad) {
      const [a, b, c, d] = quad.ids;
      step(
        { type: 'add-segment', a, b: c },
        { type: 'add-segment', a: b, b: d },
        {
          type: 'intersect-lines',
          selections: [
            { kind: 'segment', id: segmentId(a, c), pointIds: [a, c] },
            { kind: 'segment', id: segmentId(b, d), pointIds: [b, d] },
          ],
        },
      );
    }
    return names;
  }

  // The default tier solves the first method for every task of the sample and the others for four; `DEEP=1` all methods for the whole book.
  for (const method of METHODS) {
    const total = { tasks: 0, reserved: 0 };
    it.each(tasksFor(method))(
      `$id leaves the letters of the ${method} solution alone`,
      (task) => {
        let board = onBoard(task);
        if (board.scene.points.length === 0) return;
        board = run(board, { type: 'set-solution-method', method });
        const outcome = explain(board);
        if (!outcome.ok) return;
        const labels = solutionPointLabels(outcome.solution);
        const solved = run(board, { type: 'enter-walkthrough', solve: true }, { type: 'sync-solution-labels', labels: [...labels] });
        const names = created(solved, 10);
        total.tasks += 1;
        if (labels.size > 0) total.reserved += 1;
        expect(names.length, `${task.id}: some points were made`).toBeGreaterThanOrEqual(10);
        for (const name of names) expect(labels.has(name), `${task.id}/${method}: a new point took ${name}`).toBe(false);
      },
      180_000,
    );
    it(`${method} reserves names across the task book`, () => {
      expect(total.tasks).toBeGreaterThan(coverageFloor(method));
      expect(total.reserved).toBeGreaterThan(0);
    });
  }

  it('reserves nothing without a solution: the names are what they always were', () => {
    const board = onBoard(LIBRARY.find((task) => task.id === 'school-prism3-quarter-edge')!);
    const named = (state: AppState) =>
      run(state, { type: 'add-derived-point', def: { kind: 'coords', x: '1/9', y: '1/9', z: '1/9' } }).scene.points.at(-1)!.name;
    const free = named(board);
    expect(named(run(board, { type: 'sync-solution-labels', labels: [free] }))).toBe(free);
    expect(named(run(board, { type: 'solve' }, { type: 'sync-solution-labels', labels: [free] }))).not.toBe(free);
  });

  it('keeps the report out of the document, the history and the drag', () => {
    const board = onBoard(LIBRARY.find((task) => task.id === 'school-prism3-quarter-edge')!);
    const reported = run(board, { type: 'sync-solution-labels', labels: ['M'] });
    expect(reported.revision).toBe(board.revision);
    expect(reported.history).toBe(board.history);
    expect(toDocumentState(reported)).toEqual(toDocumentState(board));
    const dragging = run(board, { type: 'drag-start', id: 'M' });
    expect(run(dragging, { type: 'sync-solution-labels', labels: ['M'] }).reservedLabels).toEqual(['M']);
  });
});
