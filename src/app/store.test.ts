import { describe, expect, it } from 'vitest';
import { vApprox } from '../math/vec3';
import { resolveScene } from '../model/scene';
import { LIBRARY } from '../tasks/library';
import { validateSavedState } from './persist';
import { createInitialState, reducer, toSavedState, type Action, type AppState } from './store';

function run(state: AppState, ...actions: Action[]): AppState {
  return actions.reduce(reducer, state);
}

/** Грань куба и координаты её вершин — то, что сцена отдаёт при щелчке. */
function firstFace(state: AppState): { ids: string[]; corners: [number, number, number][] } {
  const face = state.scene.faces?.[0];
  if (!face) throw new Error('у куба должны быть грани');
  const resolved = resolveScene(state.scene);
  const corners = face.map((id) => {
    const position = resolved.byId.get(id)?.position;
    if (!position) throw new Error('вершина грани не вычислилась');
    return vApprox(position);
  });
  return { ids: face, corners };
}

/** Щелчок по грани в указанной точке (в мировых координатах). */
function clickFace(state: AppState, at: [number, number, number]): Action {
  const { ids, corners } = firstFace(state);
  return { type: 'pick-face', ids, hit: { corners, at } };
}

/** Середина грани — по ней удобно щёлкать в тестах. */
function faceCentre(state: AppState): [number, number, number] {
  const { corners } = firstFace(state);
  const sum = corners.reduce((acc, c) => [acc[0] + c[0], acc[1] + c[1], acc[2] + c[2]] as [number, number, number]);
  return [sum[0] / corners.length, sum[1] / corners.length, sum[2] / corners.length];
}

/** Точка на грани, заведомо далёкая от вершин, середин рёбер и центра. */
function faceQuarterSpot(state: AppState): [number, number, number] {
  const { corners } = firstFace(state);
  const origin = corners[0];
  const legA = corners[1];
  const legB = corners[corners.length - 1];
  const u = 0.27;
  const v = 0.72;
  return [0, 1, 2].map(
    (axis) => origin[axis] + u * (legA[axis] - origin[axis]) + v * (legB[axis] - origin[axis]),
  ) as [number, number, number];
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
    const state = reducer(initial, clickFace(initial, faceCentre(initial)));
    expect(state.slots.plane).toEqual(firstFace(initial).ids.slice(0, 3));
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

  it('точка по координатам не трогает грани и не становится вершиной', () => {
    const initial = createInitialState();
    const state = reducer(initial, {
      type: 'add-derived-point',
      def: { kind: 'coords', x: '2', y: '-1', z: '3/2' },
    });
    expect(state.scene.faces).toEqual(initial.scene.faces);
    expect(state.scene.points.filter((p) => p.role === 'vertex')).toHaveLength(8);
    const added = state.scene.points.at(-1)!;
    expect(added.role).toBe('aux');
    expect(resolveScene(state.scene).errors).toEqual([]);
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

describe('точки щелчком по грани', () => {
  it('в середине грани ставит её центр', () => {
    const initial = run(createInitialState(), { type: 'set-mode', mode: 'points' });
    const state = reducer(initial, clickFace(initial, faceCentre(initial)));
    const added = state.scene.points.filter((p) => p.role === 'aux');
    expect(added).toHaveLength(1);
    expect(added[0].def.kind).toBe('centroid');
    expect(resolveScene(state.scene).errors).toEqual([]);
  });

  it('в стороне от узлов ставит точку на грани с параметрами по четвертям', () => {
    const initial = run(createInitialState(), { type: 'set-mode', mode: 'points' });
    const state = reducer(initial, clickFace(initial, faceQuarterSpot(initial)));
    const added = state.scene.points.filter((p) => p.role === 'aux');
    expect(added).toHaveLength(1);
    expect(added[0].def).toMatchObject({ kind: 'on-face', u: '1/4', v: '3/4' });
    expect(resolveScene(state.scene).errors).toEqual([]);
  });

  it('без привязки сохраняет место щелчка как есть', () => {
    const initial = run(
      createInitialState(),
      { type: 'set-mode', mode: 'points' },
      { type: 'set-face-snap', value: false },
    );
    const state = reducer(initial, clickFace(initial, faceQuarterSpot(initial)));
    expect(state.scene.points.at(-1)!.def).toMatchObject({ kind: 'on-face', u: '0.27', v: '0.72' });
  });

  it('повторный щелчок по тому же месту не плодит дубли', () => {
    const initial = run(createInitialState(), { type: 'set-mode', mode: 'points' });
    const at = faceCentre(initial);
    const state = run(initial, clickFace(initial, at), clickFace(initial, at));
    expect(state.scene.points.filter((p) => p.role === 'aux')).toHaveLength(1);
    expect(state.message).toContain('уже есть точка');
  });

  it('щелчок у вершины отдаёт саму вершину, а не новую точку', () => {
    const initial = run(createInitialState(), { type: 'set-mode', mode: 'points' });
    const { corners } = firstFace(initial);
    const state = reducer(initial, clickFace(initial, corners[0]));
    expect(state.scene.points.filter((p) => p.role === 'aux')).toHaveLength(0);
    expect(state.message).toContain('уже есть точка');
  });

  it('в режиме отрезков щелчок по грани начинает отрезок', () => {
    const initial = run(createInitialState(), { type: 'set-mode', mode: 'draw' });
    const started = reducer(initial, clickFace(initial, faceQuarterSpot(initial)));
    expect(started.pendingSegmentStart).not.toBeNull();
    expect(started.scene.segments.filter((s) => s.kind === 'drawn')).toHaveLength(0);

    const finished = reducer(started, { type: 'finish-segment-at', x: '0', y: '0', z: '6' });
    const drawn = finished.scene.segments.filter((s) => s.kind === 'drawn');
    expect(drawn).toHaveLength(1);
    expect(finished.pendingSegmentStart).toBeNull();

    const ends = [drawn[0].a, drawn[0].b];
    expect(ends).toContain(started.pendingSegmentStart);
    const other = finished.scene.points.find((p) => p.id === ends.find((id) => id !== started.pendingSegmentStart));
    expect(other?.def).toEqual({ kind: 'coords', x: '0', y: '0', z: '6' });
    expect(resolveScene(finished.scene).errors).toEqual([]);
  });

  it('конец по координатам без начатого отрезка ничего не делает', () => {
    const initial = run(createInitialState(), { type: 'set-mode', mode: 'draw' });
    const state = reducer(initial, { type: 'finish-segment-at', x: '0', y: '0', z: '6' });
    expect(state).toBe(initial);
  });

  it('в режиме постановки точек условие задачи не заполняется', () => {
    const initial = run(createInitialState(), { type: 'set-mode', mode: 'points' });
    const state = reducer(initial, { type: 'pick-point', id: initial.scene.points[0].id });
    expect(state.slots.l1).toEqual([]);
  });

  it('правка u и v двигает точку по грани', () => {
    const initial = run(createInitialState(), { type: 'set-mode', mode: 'points' });
    const placed = reducer(initial, clickFace(initial, faceQuarterSpot(initial)));
    const point = placed.scene.points.at(-1)!;
    const moved = reducer(placed, { type: 'set-point-param', id: point.id, key: 'u', value: '1/2' });
    expect(moved.scene.points.at(-1)!.def).toMatchObject({ kind: 'on-face', u: '1/2', v: '3/4' });
    expect(resolveScene(moved.scene).errors).toEqual([]);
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

  it('сохраняет и возвращает точки на гранях', () => {
    const placed = run(createInitialState(), { type: 'set-mode', mode: 'points' });
    const state = reducer(placed, clickFace(placed, faceQuarterSpot(placed)));
    const parsed = validateSavedState(JSON.parse(JSON.stringify(toSavedState(state))));
    expect(parsed).not.toBeNull();

    const restored = reducer(createInitialState(), { type: 'apply-saved', saved: parsed! });
    expect(restored.scene.points.at(-1)!.def).toMatchObject({ kind: 'on-face', u: '1/4', v: '3/4' });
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
