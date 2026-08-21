import { describe, expect, it } from 'vitest';
import { computeFigure } from '../model/figure';
import { faceName, findPointByDefinition, resolveScene } from '../model/scene';
import { createInitialState, reducer, type AppState } from './store';
import { selectionContextStatus } from './contextStatus';
import type { SceneObjectSelection } from './selection';

function context(state: AppState) {
  const faces = computeFigure(state.scene, resolveScene(state.scene)).faces;
  return { state, faces };
}

describe('contextual next-step status', () => {
  it('names a selected face and takes its next construction from object actions', () => {
    let state = createInitialState();
    const first = context(state);
    const face = first.faces[0];
    const selection: SceneObjectSelection = { kind: 'face', ids: [...face.ids] };
    expect(selectionContextStatus(first, [selection])).toEqual({
      mode: null,
      message: `Выбрана грань ${faceName(state.scene, face.ids)} — можно построить центр`,
    });

    state = reducer(state, {
      type: 'add-derived-point',
      def: { kind: 'face-center', refs: [...face.ids], definition: 'parallelogram-diagonals' },
    });
    expect(findPointByDefinition(state.scene, {
      kind: 'face-center', refs: [...face.ids], definition: 'parallelogram-diagonals',
    })).not.toBeNull();
    expect(selectionContextStatus(context(state), [selection])?.message)
      .toContain('можно построить вписанную окружность');
  });

  it('uses the one pair-task rule for a direct question', () => {
    const state = createInitialState();
    const [one, two] = context(state).faces[0].ids;
    const [three, four] = context(state).faces[1].ids;
    const first: SceneObjectSelection = { kind: 'edge', key: `${one}|${two}`, pointIds: [one, two] };
    const second: SceneObjectSelection = { kind: 'edge', key: `${three}|${four}`, pointIds: [three, four] };
    const status = selectionContextStatus(context(state), [first, second]);
    expect(status?.mode).toBe('Пара объектов');
    expect(status?.message).toContain('можно найти угол между прямыми');
  });

  it('agrees grammatically with a selected topology edge', () => {
    const state = createInitialState();
    const [one, two] = context(state).faces[0].ids;
    const status = selectionContextStatus(context(state), [{
      kind: 'edge', key: `${one}|${two}`, pointIds: [one, two],
    }]);
    expect(status?.message).toMatch(/^Выбрано ребро .+ — можно построить середину$/);
  });

  it('honestly explains an unsupported pair while keeping both mathematical names', () => {
    const state = createInitialState();
    const [a, b] = state.scene.points;
    const status = selectionContextStatus(context(state), [
      { kind: 'point', id: a.id },
      { kind: 'point', id: b.id },
    ]);
    expect(status?.message).toContain(`вершина ${a.name} и вершина ${b.name}`);
    expect(status?.message).toContain('прямой вопрос не поддерживается');
  });
});
