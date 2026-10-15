import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { resolveScene } from '../model/resolveScene';
import { figureFollowsTemplate } from '../model/sceneTemplate';
import { computeFigure } from '../model/figure';
import { TEMPLATES } from '../model/templates';
import { LIBRARY } from '../tasks/library';
import { statementParts } from '../tasks/statement';
import { createInitialState, describeLoss, rebuildLoss, reducer, type Action, type AppState } from './store';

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
    const named = typed(
      start,
      { type: 'rename-point', id: 'B', name: 'B' },
      { type: 'add-derived-point', def: { kind: 'midpoint', a: 'A', b: 'B' } },
    );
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

describe('restoring the template vertex set', () => {
  it('removes added vertices at coincident, interior and exterior positions in every polyhedral template', () => {
    const positions = [
      [0, 0, 0],
      [1, 1, 1],
      ...[0, 1, 2].flatMap((axis) =>
        [-99, 99].map((value) => {
          const position = [0, 0, 0];
          position[axis] = value;
          return position;
        }),
      ),
    ];
    for (const template of TEMPLATES) {
      const start = reducer(createInitialState(), { type: 'set-template', id: template.id });
      if (!start.scene.points.some((point) => point.role === 'vertex')) continue;
      const [a, b] = start.scene.points;
      const prepared = reducer(start, { type: 'add-derived-point', name: 'Kept', def: { kind: 'midpoint', a: a.id, b: b.id } });
      for (const position of positions) {
        let changed = reducer(prepared, { type: 'add-vertex' });
        const id = changed.scene.points.at(-1)!.id;
        changed = typed(changed, ...(['x', 'y', 'z'] as const).map((axis, index) => coordinate(id, axis, String(position[index]))));
        expect(figureFollowsTemplate(changed.scene)).toBe(false);
        const restored = reducer(changed, { type: 'restore-template' });
        expect(restored.scene.points, `${template.id}/${position}`).toEqual(prepared.scene.points);
        expect(restored.figureEdited).toBe(false);
        expect(figureFollowsTemplate(restored.scene)).toBe(true);
        expect(computeFigure(restored.scene, resolveScene(restored.scene)).analysis.issues).toEqual([]);
        expect(reducer(restored, { type: 'undo' }).scene).toEqual(changed.scene);
        expect(reducer(reducer(restored, { type: 'undo' }), { type: 'redo' }).scene).toEqual(restored.scene);
      }
    }
  });

  it('previews and removes dependent constructions and task references while keeping independent work', () => {
    let changed = typed(
      createInitialState(),
      { type: 'add-derived-point', name: 'Kept', def: { kind: 'midpoint', a: 'A', b: 'B' } },
      { type: 'add-vertex' },
    );
    const id = changed.scene.points.at(-1)!.id;
    changed = typed(
      changed,
      coordinate(id, 'x', '9'),
      { type: 'add-derived-point', name: 'M', def: { kind: 'midpoint', a: id, b: 'B' } },
      { type: 'add-derived-point', name: 'N', def: { kind: 'midpoint', a: 'M', b: 'C' } },
      { type: 'add-segment', a: 'M', b: 'C' },
      { type: 'add-segment', a: 'Kept', b: 'D' },
      { type: 'add-body', body: { kind: 'sphere', center: 'N', radius: { kind: 'expr', value: '1' } } },
      { type: 'add-section', plane: { refs: [id, 'B', 'C'] } },
    );
    changed = { ...changed, slots: { l1: [id, 'B'], l2: ['Kept', 'D'] } };
    const loss = rebuildLoss(changed, changed.templateId, changed.scene.template!.params)!;
    expect(loss.scene.points.map((point) => point.id)).toEqual([id, 'M', 'N']);
    expect(loss.scene.segments).toHaveLength(1);
    expect(loss.scene.bodies).toHaveLength(1);
    expect(loss.scene.sections).toHaveLength(1);
    expect(loss.taskFields).toBe(1);

    const restored = reducer(changed, { type: 'restore-template' });
    expect(restored.scene.points.map((point) => point.id)).toEqual(['A', 'B', 'C', 'D', 'A1', 'B1', 'C1', 'D1', 'Kept']);
    expect(restored.scene.segments.map((segment) => [segment.a, segment.b])).toEqual([['Kept', 'D']]);
    expect(restored.scene.bodies).toEqual([]);
    expect(restored.scene.sections).toEqual([]);
    expect(restored.slots).toEqual({ l1: ['B'], l2: ['Kept', 'D'] });
    expect(restored.message?.text).toContain(describeLoss(loss));
    expect(figureFollowsTemplate(restored.scene)).toBe(true);
    expect(reducer(restored, { type: 'undo' }).scene).toEqual(changed.scene);
    expect(reducer(restored, { type: 'undo' }).slots).toEqual(changed.slots);
  });

  it('uses the same vertex-set restoration when dimensions change', () => {
    const changed = typed(createInitialState(), { type: 'add-vertex' });
    const loss = rebuildLoss(changed, 'cube', { a: '5' })!;
    expect(loss.scene.points).toHaveLength(1);
    const resized = reducer(changed, { type: 'set-template-param', key: 'a', value: '5' });
    expect(resized.scene.points).toHaveLength(8);
    expect(figureFollowsTemplate(resized.scene)).toBe(true);
    expect(resized.figureEdited).toBe(false);
  });

  it('preserves a separate polyhedron beside a round or empty template', () => {
    for (const id of ['empty', 'sphere', 'cylinder', 'cone']) {
      const start = reducer(createInitialState(), { type: 'set-template', id });
      const changed = typed(start, { type: 'add-vertex' }, { type: 'add-vertex' });
      const restored = reducer(changed, { type: 'restore-template' });
      expect(restored.scene.points).toEqual(changed.scene.points);
    }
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
    const fullGiven = { valid: true, text: 'длина ребра = 4', reference: { kind: 'parameter', key: 'a', clause: true } };
    expect(parameterReference(start)).toMatchObject(fullGiven);

    const moved = typed(start, coordinate('A1', 'x', '2'), coordinate('A1', 'y', '2'), coordinate('A1', 'z', '2'));
    expect(parameterReference(moved)).toMatchObject({ valid: false, broken: true, text: 'размер изменён вручную' });

    // A coordinate typed as an expression that equals the template's own number changes nothing.
    const same = typed(start, coordinate('A1', 'z', '2*2'));
    expect(parameterReference(same)).toMatchObject(fullGiven);

    const restored = reducer(moved, { type: 'restore-template' });
    expect(parameterReference(restored)).toMatchObject(fullGiven);
    expect(parameterReference(reducer(moved, { type: 'undo-figure-edits' }))).toMatchObject(fullGiven);
  });
});
