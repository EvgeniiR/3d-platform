import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { figureFollowsTemplate } from '../model/scene';
import { LIBRARY } from '../tasks/library';
import { statementParts } from '../tasks/statement';
import { createInitialState, reducer, type Action, type AppState } from './store';

/** Coordinates are typed one at a time, a moment apart: each number is a step of its own in the history. */
beforeEach(() => vi.useFakeTimers({ toFake: ['Date'] }));
afterEach(() => vi.useRealTimers());

function typed(state: AppState, ...actions: Action[]): AppState {
  let current = state;
  for (const action of actions) {
    vi.setSystemTime(Date.now() + 5_000);
    current = reducer(current, action);
  }
  return current;
}

const coordinate = (id: string, axis: 'x' | 'y' | 'z', value: string): Action => ({ type: 'set-point-coord', id, axis, value });

function parameterReference(state: AppState) {
  return statementParts(state).find((part) => part.kind === 'reference' && part.type === 'parameter');
}

describe('«Вернуть как было» takes back the whole editing session of the vertices', () => {
  it('restores the cube after three coordinates of one vertex were typed', () => {
    const start = createInitialState();
    const broken = typed(start, coordinate('A1', 'x', '2'), coordinate('A1', 'y', '2'), coordinate('A1', 'z', '2'));
    expect(broken.history.past.length).toBeGreaterThanOrEqual(3);
    expect(figureFollowsTemplate(broken.scene)).toBe(false);

    // One plain undo is the old behaviour: only the last number goes, the cube stays broken.
    expect(figureFollowsTemplate(reducer(broken, { type: 'undo' }).scene)).toBe(false);

    const restored = reducer(broken, { type: 'undo-figure-edits' });
    expect(restored.scene).toEqual(start.scene);
    expect(figureFollowsTemplate(restored.scene)).toBe(true);
    expect(restored.figureEdited).toBe(false);
    // The steps went back together and come back together.
    expect(reducer(restored, { type: 'redo' }).scene).toEqual(broken.scene);
    expect(reducer(reducer(restored, { type: 'redo' }), { type: 'redo' }).scene).toEqual(broken.scene);
  });

  it('holds for any vertex and any run of coordinates, and keeps the work done before the session', () => {
    const start = createInitialState();
    const vertices = start.scene.points.filter((point) => point.role === 'vertex').map((point) => point.id);
    // Something built before the session is not part of it.
    const withPoint = typed(start, { type: 'add-derived-point', def: { kind: 'midpoint', a: 'A', b: 'B' } });
    for (const base of [start, withPoint]) {
      for (const id of vertices) {
        for (let length = 1; length <= 3; length += 1) {
          const axes = (['x', 'y', 'z'] as const).slice(0, length);
          const broken = typed(base, ...axes.map((axis, index) => coordinate(id, axis, String(7 + index))));
          const restored = reducer(broken, { type: 'undo-figure-edits' });
          expect(restored.scene, `${id} ${length}`).toEqual(base.scene);
        }
      }
    }
  });

  it('goes through edits of several vertices and stops at the first step that was not one', () => {
    const start = createInitialState();
    const named = typed(start, { type: 'rename-point', id: 'B', name: 'B' }, { type: 'add-derived-point', def: { kind: 'midpoint', a: 'A', b: 'B' } });
    const broken = typed(named, coordinate('A1', 'x', '2'), coordinate('B1', 'y', '3'), coordinate('C1', 'z', '5'));
    const restored = reducer(broken, { type: 'undo-figure-edits' });
    expect(restored.scene).toEqual(named.scene);
    // A step that changed something else ends the run: the button never swallows it.
    const after = typed(broken, { type: 'add-derived-point', def: { kind: 'midpoint', a: 'C', b: 'D' } });
    expect(reducer(after, { type: 'undo-figure-edits' }).scene).toEqual(broken.scene);
  });

  it('does what plain undo does where the latest step was not a vertex edit', () => {
    const start = createInitialState();
    const built = typed(start, { type: 'add-derived-point', def: { kind: 'midpoint', a: 'A', b: 'B' } });
    expect(reducer(built, { type: 'undo-figure-edits' }).scene).toEqual(reducer(built, { type: 'undo' }).scene);
    expect(reducer(start, { type: 'undo-figure-edits' })).toBe(start);
  });
});

describe('«Вернуть заготовку» while the size field holds a refused value', () => {
  it('works instead of refusing again: the vertices return and the refusal goes with the text that caused it', () => {
    const start = createInitialState();
    const broken = typed(start, coordinate('A1', 'z', '9'), { type: 'set-template-param', key: 'a', value: '-3' });
    expect(broken.templateError).not.toBeNull();
    expect(broken.figureEdited).toBe(true);

    const restored = reducer(broken, { type: 'restore-template' });
    expect(restored.templateError).toBeNull();
    expect(restored.templateParams.a).toBe('4');
    expect(restored.figureEdited).toBe(false);
    expect(restored.scene.points).toEqual(start.scene.points);
  });
});

describe('the linked statement and the figure cannot silently disagree', () => {
  it('every library figure follows its template as it was opened', () => {
    for (const task of LIBRARY) {
      const state = reducer(createInitialState(), { type: 'load-library-task', task });
      expect(figureFollowsTemplate(state.scene), task.id).toBe(true);
    }
  });

  it('a moved vertex makes the size the statement names unavailable, and the template brings it back', () => {
    const start = createInitialState();
    expect(parameterReference(start)).toMatchObject({ valid: true, text: '4' });

    const moved = typed(start, coordinate('A1', 'x', '2'), coordinate('A1', 'y', '2'), coordinate('A1', 'z', '2'));
    expect(parameterReference(moved)).toMatchObject({ valid: false, broken: true, text: 'размер изменён вручную' });

    // A coordinate typed as an expression that equals the template's own number changes nothing.
    const same = typed(start, coordinate('A1', 'z', '2*2'));
    expect(parameterReference(same)).toMatchObject({ valid: true, text: '4' });

    const restored = reducer(moved, { type: 'restore-template' });
    expect(parameterReference(restored)).toMatchObject({ valid: true, text: '4' });
    expect(parameterReference(reducer(moved, { type: 'undo-figure-edits' }))).toMatchObject({ valid: true, text: '4' });
  });
});
