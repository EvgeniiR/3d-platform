import { describe, expect, it } from 'vitest';
import { faceName } from '../model/sceneNames';
import { canonicalEdgeKey, findPointByDefinition } from '../model/sceneObjects';
import { createInitialState, reducer } from './store';
import { selectionContextStatus } from './contextStatus';
import { multiObjectActions } from './multiObjectActions';
import type { SceneObjectSelection } from './selection';
import { run, objectContext } from '../test/storeHarness';

describe('contextual next-step status', () => {
  it('names a selected face and takes its next construction from object actions', () => {
    let state = createInitialState();
    const first = objectContext(state);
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
    expect(
      findPointByDefinition(state.scene, {
        kind: 'face-center',
        refs: [...face.ids],
        definition: 'parallelogram-diagonals',
      }),
    ).not.toBeNull();
    expect(selectionContextStatus(objectContext(state), [selection])?.message).toContain('можно построить вписанную окружность');
  });

  it('names a chosen set and quotes a button the column really offers', () => {
    const state = createInitialState();
    const [one, two, three] = objectContext(state).faces[0].ids;
    const first: SceneObjectSelection = { kind: 'edge', key: `${one}|${two}`, pointIds: [one, two] };
    const second: SceneObjectSelection = { kind: 'edge', key: `${two}|${three}`, pointIds: [two, three] };
    const status = selectionContextStatus(objectContext(state), [first, second]);
    expect(status?.mode).toBe('Два объекта');
    // The strip quotes the button instead of retelling it, so what it promises can be
    // found in the column by the very words it used.
    const quoted = status?.message.match(/«([^»]+)»$/)?.[1];
    const offered = multiObjectActions(objectContext(state), [first, second])
      .filter((action) => !action.disabled)
      .map((action) => action.label);
    expect(offered).toContain(quoted);
  });

  it('never sends the teacher to a closed column: it names the control that opens it', () => {
    const state = createInitialState();
    const [one, two, three] = objectContext(state).faces[0].ids;
    const first: SceneObjectSelection = { kind: 'edge', key: `${one}|${two}`, pointIds: [one, two] };
    const second: SceneObjectSelection = { kind: 'edge', key: `${two}|${three}`, pointIds: [two, three] };
    const closed = { open: false, entry: 'Построение' };
    const pair = selectionContextStatus(objectContext(state), [first, second], closed)!.message;
    expect(pair).toContain('откройте «Построение» → «');
    expect(pair).not.toContain('колонк');
    const single = selectionContextStatus(objectContext(state), [first], closed)!.message;
    expect(single).not.toContain('колонк');
    const opened = selectionContextStatus(objectContext(state), [first, second])!.message;
    expect(opened).toContain('в панели «Построение» — «');
  });

  it('recommends no button for two skew edges whose own construction is refused', () => {
    const base = run(createInitialState(), { type: 'set-template', id: 'tetrahedron' });
    const named = (name: string) => base.scene.points.find((point) => point.name === name)!.id;
    const edge = (one: string, two: string): SceneObjectSelection => ({
      kind: 'edge',
      key: canonicalEdgeKey(named(one), named(two)),
      pointIds: [named(one), named(two)],
    });
    // Opposite edges of a tetrahedron: the pair of parallel sections only touches it, and
    // «Спроектировать отрезок…» is not what such a pair is for.
    const opposite = selectionContextStatus(objectContext(base), [edge('A', 'B'), edge('C', 'D')]);
    expect(opposite?.message).toMatch(/— выберите действие в панели «Построение»$/);
    expect(opposite?.message).not.toContain('Спроектировать');
  });

  it('quotes the section a pair of skew lines carries', () => {
    const base = run(createInitialState(), { type: 'set-template', id: 'cube' });
    const named = (name: string) => base.scene.points.find((point) => point.name === name)!.id;
    const edge = (one: string, two: string): SceneObjectSelection => ({
      kind: 'edge',
      key: canonicalEdgeKey(named(one), named(two)),
      pointIds: [named(one), named(two)],
    });
    const pair = [edge('A', 'C'), edge('B1', 'D1')];
    const status = selectionContextStatus(objectContext(base), pair);
    expect(status?.message).toContain('в панели «Построение» — «Построить сечение плоскостью');
    expect(status?.message).toContain(
      multiObjectActions(objectContext(base), pair).find((action) => action.id === 'section-line-parallel')!.label,
    );
  });

  it('agrees grammatically with a selected topology edge', () => {
    const state = createInitialState();
    const [one, two] = objectContext(state).faces[0].ids;
    const status = selectionContextStatus(objectContext(state), [
      {
        kind: 'edge',
        key: `${one}|${two}`,
        pointIds: [one, two],
      },
    ]);
    expect(status?.message).toMatch(/^Выбрано ребро .+ — можно построить середину$/);
  });

  it('honestly explains a set with no common action while keeping both mathematical names', () => {
    const initial = createInitialState();
    const [face] = objectContext(initial).faces;
    const state = run(initial, { type: 'add-face-circle', kind: 'face-incircle', refs: [...face.ids] });
    const point: SceneObjectSelection = { kind: 'point', id: 'A' };
    const circle: SceneObjectSelection = { kind: 'circle', id: state.scene.circles[0].id };
    const status = selectionContextStatus(objectContext(state), [point, circle]);
    expect(status?.message).toMatch(/вершина A.*вписанная окружность/);
    expect(status?.message).toContain('общего действия для них нет');
  });

  it('counts three chosen objects and offers the section they fix', () => {
    const state = createInitialState();
    const [a, b, c] = state.scene.points;
    const status = selectionContextStatus(objectContext(state), [
      { kind: 'point', id: a.id },
      { kind: 'point', id: b.id },
      { kind: 'point', id: c.id },
    ]);
    expect(status?.mode).toBe('Три объекта');
    expect(status?.message).toContain('Построить сечение плоскостью');
  });

  /**
   * «Нет общего действия» and «действие есть, но выполнено» look identical from the strip
   * and mean opposite things. The section that is already on the drawing must therefore
   * be reported as built, not as impossible.
   */
  it('says a refused set is refused, and why, instead of denying the action exists', () => {
    const state = createInitialState();
    const [a, b, c] = state.scene.points;
    const three: SceneObjectSelection[] = [
      { kind: 'point', id: a.id },
      { kind: 'point', id: b.id },
      { kind: 'point', id: c.id },
    ];
    const built = reducer(state, { type: 'add-section', plane: { refs: [a.id, b.id, c.id] } });
    const status = selectionContextStatus(objectContext(built), three);
    expect(status?.message).not.toContain('общего действия');
    expect(status?.message).toContain('уже построено');
  });
});
