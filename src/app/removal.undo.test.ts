import { describe, expect, it } from 'vitest';
import { LIBRARY } from '../tasks/library';
import { SKETCH_PRESETS } from '../model/sketchPresets';
import { canUndo, createInitialState, reducer, type Action, type AppState } from './store';

function stateOf(taskIndex: number): AppState {
  return reducer(createInitialState(), { type: 'load-library-task', task: LIBRARY[taskIndex] });
}
function run(state: AppState, ...actions: Action[]): AppState {
  return actions.reduce(reducer, state);
}

describe('a dialog that promises «Отменить» under the drawing leaves one', () => {
  it('a task set over prepared work', () => {
    const prepared = stateOf(0);
    const replaced = reducer(prepared, { type: 'set-task-kind', kind: prepared.taskKind === 'section' ? 'angle-lines' : 'section' });
    expect(replaced.message?.undo).toBe(true);
    expect(canUndo(replaced)).toBe(true);
    // Over nothing there is nothing to take back, and nothing is announced.
    const blank = reducer(createInitialState(), { type: 'set-task-kind', kind: 'section' });
    expect(blank.message).toBeNull();
  });

  it('a scheme put over a sketch that is not empty', () => {
    const withLine = reducer(createInitialState(), { type: 'add-sketch-point', x: 1, y: 1 });
    const replaced = reducer(withLine, { type: 'insert-sketch-preset', id: SKETCH_PRESETS[0].id });
    expect(replaced.message?.undo).toBe(true);
    expect(reducer(createInitialState(), { type: 'insert-sketch-preset', id: SKETCH_PRESETS[0].id }).message).toBeNull();
  });
});

describe('taking back a replacement of the figure', () => {
  it('returns the template chooser and its sizes with the scene, and redo takes them forward again', () => {
    const cylinder = run(createInitialState(), { type: 'set-template', id: 'cylinder' });
    const replaced = reducer(cylinder, { type: 'set-template', id: 'cone' });
    expect(replaced.templateId).toBe('cone');

    const undone = reducer(replaced, { type: 'undo' });
    expect(undone.scene.template?.id).toBe('cylinder');
    expect(undone.templateId).toBe('cylinder');
    expect(undone.templateParams).toEqual(cylinder.scene.template?.params);

    const redone = reducer(undone, { type: 'redo' });
    expect(redone.templateId).toBe('cone');
    expect(redone.templateParams).toEqual(replaced.scene.template?.params);
  });
});
