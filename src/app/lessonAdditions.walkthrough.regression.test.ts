import { describe, expect, it } from 'vitest';

import { type SolveInput } from '../solve/types';

import { questionShape, questionScene } from './questionScene';
import { questionView } from './lessonAdditions';
import { buildSolveInput } from './solveInput';
import { assembleSolveInput } from '../tasks/taskSolveInput';

import { METHODS, onBoard, run, walking } from './walkthrough.testSupport';

import { BOOK, floorFor, tasksFor, coverageFloor, additions, revealOf, explanationInput } from './lessonAdditions.testSupport';

/**
 * The rule of D-024 for the walkthrough, checked over the whole library: what the teacher
 * draws after the walkthrough began and nothing in the question names is drawing; everything
 * else is the question as it always was.
 */

describe('outside the walkthrough, and inside it with no additions, nothing changes', () => {
  describe('reads the very scene object and builds the input the workspace always built', () => {
    let checked = 0;
    it.each(BOOK)('$id', (task) => {
      const board = onBoard(task);
      if (board.scene.points.length === 0) return;
      const entered = run(board, { type: 'enter-walkthrough', solve: false });
      expect(entered.walkthrough, task.id).toBe('card');
      for (const state of [board, entered]) {
        expect(questionView(state), `${task.id}: the scene itself`).toBe(state.scene);
        expect(questionScene(questionView(state)), task.id).toBe(questionScene(state.scene));
        expect(buildSolveInput(state), `${task.id}: the input`).toEqual(assembleSolveInput(state));
      }
      checked += 1;
    });
    it('retains coverage across the task book', () => expect(checked).toBeGreaterThan(floorFor(100)));
  });
});

// The default tier solves the first method for every task of the sample and the others for four; `DEEP=1` all methods for the whole book.
describe('what is drawn during the walkthrough and not named is drawing', () => {
  const casesFor = (method: string) =>
    tasksFor(method).flatMap((task) =>
      additions(onBoard(task)).map((addition) => [task.id, addition.label, task, addition.action] as const),
    );
  for (const method of METHODS) {
    const total = { tasks: 0, drawn: 0, kinds: new Set<string>() };
    const prepared = new Map<string, { state: ReturnType<typeof walking>; input?: SolveInput }>();
    it.each(casesFor(method))(
      `%s: %s preserves the ${method} argument and reveal`,
      (_id, label, task, action) => {
        let cached = prepared.get(task.id);
        if (!cached) {
          const state = walking(task, method);
          cached = { state, input: state ? explanationInput(state) : undefined };
          prepared.set(task.id, cached);
          if (state) total.tasks += 1;
        }
        const { state, input } = cached;
        if (!state || !input) return;
        const after = run(state, action);
        if (after.scene === state.scene) return;
        // A circle may refine a point the question already names; this is a question edit.
        if (
          state.scene.points.some(
            (point) => JSON.stringify(after.scene.points.find((one) => one.id === point.id)?.def) !== JSON.stringify(point.def),
          )
        ) {
          expect(after.solved, `${task.id}: ${label} redefines a point of the question`).toBe(false);
          return;
        }
        total.drawn += 1;
        total.kinds.add(label);
        const trail = `${task.id}/${method}: ${label}`;
        expect(questionView(after), `${trail}: the question is read without it`).not.toBe(after.scene);
        expect(questionScene(questionView(after)), `${trail}: the key`).toBe(questionScene(state.scene));
        expect(questionShape(questionView(after)), `${trail}: the shape`).toBe(questionShape(state.scene));
        expect(revealOf(after), `${trail}: the reveal`).toEqual(revealOf(state));
        expect(after.lessonCheckpoint, `${trail}: the start of the walkthrough`).not.toBeNull();
        // walking() already obtains a real checked solution. Every addition must preserve the
        // complete next request, rather than ask the same proof search to validate the reducer.
        expect(after.taskKind, `${trail}: the task kind`).toBe(state.taskKind);
        expect(explanationInput(after), `${trail}: the complete solver input`).toStrictEqual(input);
      },
      180_000,
    );
    it(`${method} retains meaningful coverage of additions`, () => {
      const floor = coverageFloor(method);
      expect(total.tasks).toBeGreaterThan(floor);
      expect(total.drawn).toBeGreaterThan(floor);
      expect(total.kinds.has('a free point')).toBe(true);
    });
  }
});
