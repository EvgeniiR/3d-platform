import { describe, expect, it } from 'vitest';
import { computeFigure } from '../model/figure';
import { polyhedronId, withPolyhedron } from '../model/polyhedra';
import { resolveScene } from '../model/scene';
import { objectActions, selectionDescription, visibilityAction } from './objectActions';
import { liveSelection } from './selection';
import { createInitialState, reducer, type Action, type AppState } from './store';
import { hasHiddenObjects, hiddenObjects, hideableRef, withEverythingShown } from './visibility';

const run = (state: AppState, ...actions: Action[]): AppState => actions.reduce(reducer, state);

/** The cube with a point at the middle of every face, and the polyhedron on those six. */
function withCentres(): { state: AppState; ids: string[]; id: string } {
  let state = createInitialState();
  const faces = computeFigure(state.scene, resolveScene(state.scene)).faces;
  const before = state.scene.points.length;
  for (const face of faces) {
    state = run(state, { type: 'add-derived-point', def: { kind: 'midpoint', a: face.ids[0], b: face.ids[2] } });
  }
  const ids = state.scene.points.slice(before).map((point) => point.id);
  const id = polyhedronId(ids);
  return { state: { ...state, scene: withPolyhedron(state.scene, ids) }, ids, id };
}

describe('the polyhedron on points as an object of the scene', () => {
  it('is selected, named and hidden like any construction, and is not a topology object', () => {
    const { state, id } = withCentres();
    const selection = { kind: 'polyhedron', id } as const;
    expect(liveSelection(selection, state.scene, [])).toEqual(selection);
    expect(liveSelection({ kind: 'polyhedron', id: 'polyhedron-none' }, state.scene, [])).toBeNull();
    expect(selectionDescription(state.scene, [], selection)?.label).toMatch(/^многогранник /);
    expect(hideableRef(state.scene, selection)).toEqual({ kind: 'polyhedron', id });

    const hidden = run(state, { type: 'set-object-hidden', object: { kind: 'polyhedron', id }, hidden: true });
    expect(hidden.scene.polyhedra[0].hidden).toBe(true);
    expect(hiddenObjects(hidden).polyhedra.has(id)).toBe(true);
    expect(hasHiddenObjects(hidden)).toBe(true);
    expect(visibilityAction(hidden, selection)?.label).toBe('Показать многогранник');
    expect(withEverythingShown(hidden.scene).polyhedra[0].hidden).toBeUndefined();
    expect(hiddenObjects(state).polyhedra.size).toBe(0);
  });

  it('changes colour and weight, and the removal is one undo step', () => {
    const { state, id } = withCentres();
    const styled = run(state,
      { type: 'set-polyhedron-color', id, color: 'red' },
      { type: 'toggle-polyhedron-bold', id });
    expect(styled.scene.polyhedra[0]).toMatchObject({ color: 'red', bold: true });
    const removed = run(styled, { type: 'remove-polyhedron', id });
    expect(removed.scene.polyhedra).toEqual([]);
    expect(reducer(removed, { type: 'undo' }).scene.polyhedra).toEqual(styled.scene.polyhedra);
    // The points it stood on are not its own: they stay.
    expect(removed.scene.points).toEqual(styled.scene.points);
  });

  it('offers the weight, hiding and the removal', () => {
    const { state, id } = withCentres();
    const ids = objectActions({ state, faces: [] }, { kind: 'polyhedron', id }).map((action) => action.id);
    expect(ids).toContain('bold');
    expect(ids).toContain('hidden');
    expect(ids).toContain('remove-polyhedron');
  });

  it('asks its kind, volume and surface as tasks, each filling the body field with the object', () => {
    const { state, id } = withCentres();
    const actions = objectActions({ state, faces: [] }, { kind: 'polyhedron', id });
    const entries: [string, string, string][] = [
      ['polyhedron-kind-task', 'Определить вид этого многогранника', 'polyhedron-kind'],
      ['polyhedron-volume-task', 'Найти объём этого многогранника', 'solid-volume'],
      ['polyhedron-surface-task', 'Найти площадь поверхности этого многогранника', 'solid-surface-area'],
    ];
    for (const [entry, label, kind] of entries) {
      const action = actions.find((candidate) => candidate.id === entry);
      expect(action?.label).toBe(label);
      expect(action?.menu).toBe(true);
      // A fresh board holds no prepared work, so nothing is asked before replacing it.
      expect(action?.confirm).toBeUndefined();
      const effect = action?.effect;
      if (effect?.kind !== 'dispatch') throw new Error('expected a dispatch');
      const asked = run(state, ...effect.actions);
      expect(asked.taskKind).toBe(kind);
      expect(asked.slots.body).toEqual([id]);
      expect(asked.solved).toBe(false);
      expect(asked.statement.mode === 'scene' && asked.statement.nodes.some((node) =>
        node.kind === 'reference' && node.reference.kind === 'taskField' && node.reference.key === 'body')).toBe(true);
    }
    // Replacing a task the teacher already prepared asks first, in the words of every route into a task.
    const prepared = run(state, { type: 'set-task-kind', kind: 'solid-volume' }, { type: 'set-slot-target', key: 'body', value: id });
    const again = objectActions({ state: prepared, faces: [] }, { kind: 'polyhedron', id }).find((candidate) => candidate.id === 'polyhedron-kind-task');
    expect(again?.confirm?.title).toBe('Изменить тип задачи?');
  });

  it('is named among the losses when one of its points is deleted', () => {
    const { state, ids } = withCentres();
    const actions = objectActions({ state, faces: [] }, { kind: 'point', id: ids[0] });
    const removal = actions.find((action) => action.danger);
    expect(removal?.confirm?.consequence).toContain('многогранник');
    const gone = run(state, { type: 'remove-point', id: ids[0] });
    expect(gone.scene.polyhedra).toEqual([]);
  });
});
