import { describe, expect, it } from 'vitest';
import { resolveScene } from '../model/scene';
import { LIBRARY } from '../tasks/library';
import { validateSavedState } from './persist';
import { createInitialState, reducer, toSavedState, type Action, type AppState } from './store';

function run(state: AppState, ...actions: Action[]): AppState {
  return actions.reduce(reducer, state);
}

describe('состояние площадки', () => {
  it('стартует с готовым кубом и первой задачей', () => {
    const state = createInitialState();
    expect(state.scene.points).toHaveLength(8);
    expect(state.taskKind).toBe('angle-lines');
    expect(state.activeSlot).toBe('l1');
    expect(state.templateError).toBeNull();
  });

  it('перестраивает фигуру по параметрам шаблона', () => {
    const state = run(
      createInitialState(),
      { type: 'set-template', id: 'prism' },
      { type: 'set-template-param', key: 'n', value: '6' },
      { type: 'set-template-param', key: 'a', value: '2' },
      { type: 'apply-template' },
    );
    expect(state.templateError).toBeNull();
    expect(state.scene.points).toHaveLength(12);
    expect(resolveScene(state.scene).errors).toEqual([]);
  });

  it('сообщает об ошибке в параметрах и не ломает сцену', () => {
    const before = createInitialState();
    const state = run(before, { type: 'set-template-param', key: 'a', value: 'abc' }, { type: 'apply-template' });
    expect(state.templateError).not.toBeNull();
    expect(state.scene.points).toHaveLength(8);
  });

  it('заполняет слоты щелчками и сам переходит к следующему объекту', () => {
    const initial = createInitialState();
    const [a, b, c] = initial.scene.points;
    const state = run(
      initial,
      { type: 'pick-point', id: a.id },
      { type: 'pick-point', id: b.id },
    );
    expect(state.slots.l1).toEqual([a.id, b.id]);
    expect(state.activeSlot).toBe('l2');

    const next = reducer(state, { type: 'pick-point', id: c.id });
    expect(next.slots.l2).toEqual([c.id]);
  });

  it('повторный щелчок по точке убирает её из слота', () => {
    const initial = createInitialState();
    const [a] = initial.scene.points;
    const state = run(initial, { type: 'pick-point', id: a.id }, { type: 'pick-point', id: a.id });
    expect(state.slots.l1).toEqual([]);
  });

  it('слот работает как очередь: третья точка вытесняет первую', () => {
    const initial = createInitialState();
    const [a, b, c] = initial.scene.points;
    const state = run(
      initial,
      { type: 'pick-point', id: a.id },
      { type: 'pick-point', id: b.id },
      { type: 'set-active-slot', key: 'l1' },
      { type: 'pick-point', id: c.id },
    );
    expect(state.slots.l1).toEqual([b.id, c.id]);
  });

  it('щелчок по ребру задаёт прямую целиком', () => {
    const initial = createInitialState();
    const [a, b] = initial.scene.points;
    const state = reducer(initial, { type: 'pick-segment', ids: [a.id, b.id] });
    expect(state.slots.l1).toEqual([a.id, b.id]);
    expect(state.activeSlot).toBe('l2');
  });

  it('щелчок по грани заполняет плоскость тремя точками', () => {
    const initial = run(createInitialState(), { type: 'set-task-kind', kind: 'plane-equation' });
    const ids = initial.scene.points.slice(0, 4).map((p) => p.id);
    const state = reducer(initial, { type: 'pick-face', ids });
    expect(state.slots.plane).toEqual(ids.slice(0, 3));
  });

  it('в режиме построения соединяет две вершины отрезком', () => {
    const initial = createInitialState();
    const [a, , c] = initial.scene.points;
    const state = run(
      initial,
      { type: 'set-mode', mode: 'draw' },
      { type: 'pick-point', id: a.id },
      { type: 'pick-point', id: c.id },
    );
    const drawn = state.scene.segments.filter((s) => s.kind === 'drawn');
    expect(drawn).toHaveLength(1);
    expect([drawn[0].a, drawn[0].b].sort()).toEqual([a.id, c.id].sort());
    expect(state.pendingSegmentStart).toBeNull();
  });

  it('удаление вершины убирает зависимые точки, отрезки и ссылки в условии', () => {
    const initial = createInitialState();
    const [a, b] = initial.scene.points;
    const withMidpoint = reducer(initial, {
      type: 'add-derived-point',
      def: { kind: 'midpoint', a: a.id, b: b.id },
      name: 'M',
    });
    const midpoint = withMidpoint.scene.points.find((p) => p.name === 'M');
    expect(midpoint).toBeDefined();

    const selected = run(
      withMidpoint,
      { type: 'pick-point', id: a.id },
      { type: 'pick-point', id: midpoint!.id },
    );
    expect(selected.slots.l1).toHaveLength(2);

    const removed = reducer(selected, { type: 'remove-point', id: a.id });
    expect(removed.scene.points.find((p) => p.name === 'M')).toBeUndefined();
    expect(removed.scene.segments.some((s) => s.a === a.id || s.b === a.id)).toBe(false);
    expect(removed.slots.l1).toEqual([]);
  });

  it('не допускает повторяющихся имён точек', () => {
    const initial = createInitialState();
    const [a, b] = initial.scene.points;
    const state = reducer(initial, { type: 'rename-point', id: b.id, name: a.name });
    expect(state.message).toContain('занято');
    expect(state.scene.points.find((p) => p.id === b.id)?.name).toBe(b.name);
  });

  it('загружает задачу из задачника вместе с условием', () => {
    const task = LIBRARY.find((t) => t.id === 'cube-section-hexagon');
    expect(task).toBeDefined();
    const state = reducer(createInitialState(), { type: 'load-library-task', task: task! });
    expect(state.statement).toBe(task!.statement);
    expect(state.taskKind).toBe('section');
    expect(state.slots.plane).toHaveLength(3);
    expect(state.scene.points.filter((p) => p.role === 'aux')).toHaveLength(3);
  });

  it('смена типа задачи очищает условие и решение', () => {
    const initial = createInitialState();
    const [a, b] = initial.scene.points;
    const state = run(
      initial,
      { type: 'pick-point', id: a.id },
      { type: 'pick-point', id: b.id },
      { type: 'solve' },
      { type: 'set-task-kind', kind: 'triangle-area' },
    );
    expect(state.solved).toBe(false);
    expect(state.slots.tri).toEqual([]);
  });
});

describe('сохранение и восстановление', () => {
  it('переживает круг «сохранить — прочитать»', () => {
    const state = run(createInitialState(), { type: 'load-library-task', task: LIBRARY[0] });
    const saved = toSavedState(state);
    const parsed = validateSavedState(JSON.parse(JSON.stringify(saved)));
    expect(parsed).not.toBeNull();
    const restored = reducer(createInitialState(), { type: 'apply-saved', saved: parsed! });
    expect(restored.scene.points).toHaveLength(state.scene.points.length);
    expect(restored.taskKind).toBe(state.taskKind);
    expect(restored.slots.l1).toEqual(state.slots.l1);
    expect(resolveScene(restored.scene).errors).toEqual([]);
  });

  it('отбраковывает мусор вместо сохранённой задачи', () => {
    expect(validateSavedState(null)).toBeNull();
    expect(validateSavedState({ scene: { points: 'нет' } })).toBeNull();
    expect(validateSavedState({ scene: { points: [{ id: 1 }], segments: [] } })).toBeNull();
  });

  it('выбрасывает отрезки и грани со ссылками на несуществующие точки', () => {
    const parsed = validateSavedState({
      scene: {
        title: 'Проверка',
        points: [{ id: 'p1', name: 'A', role: 'vertex', def: { kind: 'coords', x: '0', y: '0', z: '0' } }],
        segments: [{ id: 's1', a: 'p1', b: 'нет-такой', kind: 'drawn' }],
        faces: [['p1', 'нет-такой', 'p3']],
      },
      taskKind: 'нет-такой-задачи',
      slots: { l1: ['p1', 'нет-такой'] },
    });
    expect(parsed).not.toBeNull();
    expect(parsed!.scene.segments).toEqual([]);
    expect(parsed!.scene.faces).toBeNull();
    expect(parsed!.taskKind).toBe('angle-lines');
  });
});
