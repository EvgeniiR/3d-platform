import { describe, expect, it } from 'vitest';
import { computeFigure, faceBoundaryEdges, type FigureFace } from '../model/figure';
import { canonicalEdgeKey, resolveScene } from '../model/scene';
import { acceptsOperand, objectActions, type ObjectAction, type ObjectActionContext } from './objectActions';
import { multiObjectActions, collectingAction } from './multiObjectActions';
import { operandKind, type SceneObjectSelection } from './selection';
import { createInitialState, reducer, type Action, type AppState } from './store';

function run(state: AppState, ...actions: Action[]): AppState {
  return actions.reduce(reducer, state);
}

const cube = (): AppState => run(createInitialState(), { type: 'set-template', id: 'cube' });

function facesOf(state: AppState): FigureFace[] {
  return computeFigure(state.scene, resolveScene(state.scene)).faces;
}

function context(state: AppState): ObjectActionContext {
  return { state, faces: facesOf(state) };
}

function named(state: AppState, name: string): string {
  const point = state.scene.points.find((candidate) => candidate.name === name);
  if (!point) throw new Error(`there is no point ${name}`);
  return point.id;
}

function edge(state: AppState, one: string, two: string): SceneObjectSelection {
  const ids: [string, string] = [named(state, one), named(state, two)];
  return { kind: 'edge', key: canonicalEdgeKey(ids[0], ids[1]), pointIds: ids };
}

const ids = (actions: readonly ObjectAction[]): string[] => actions.map((action) => action.id);

/**
 * Every object of the scene, so a property is checked over the whole space rather than
 * over the one example that happened to be picked: every vertex, every topology edge,
 * every face, and every circle that has been built.
 */
function everyObject(state: AppState): SceneObjectSelection[] {
  const faces = facesOf(state);
  return [
    ...state.scene.points.map((point): SceneObjectSelection => ({ kind: 'point', id: point.id })),
    ...faceBoundaryEdges(faces).map(([a, b]): SceneObjectSelection => ({
      kind: 'edge',
      key: canonicalEdgeKey(a, b),
      pointIds: [a, b],
    })),
    ...faces.map((face): SceneObjectSelection => ({ kind: 'face', ids: [...face.ids] })),
    ...state.scene.circles.map((circle): SceneObjectSelection => ({ kind: 'circle', id: circle.id })),
    ...state.scene.segments
      .filter((segment) => segment.kind === 'drawn')
      .map((segment): SceneObjectSelection => ({
        kind: 'segment',
        id: segment.id,
        pointIds: [segment.a, segment.b],
      })),
  ];
}

/** Fill a started request greedily, taking the first objects the waiting step accepts. */
function complete(
  state: AppState,
  anchor: SceneObjectSelection,
  action: ObjectAction,
): SceneObjectSelection[] {
  if (action.effect.kind !== 'collect') throw new Error(`${action.id} asks for nothing`);
  const chosen = [anchor];
  const pool = everyObject(state);
  while (chosen.length < action.effect.request.total) {
    const request = collectingAction(context(state), action.id, chosen)?.request;
    if (!request) break;
    const next = pool.find((candidate) =>
      acceptsOperand(request, candidate)
      && !chosen.some((taken) => JSON.stringify(taken) === JSON.stringify(candidate)));
    if (!next) break;
    chosen.push(next);
  }
  return chosen;
}

describe('an action over several objects can always be started from one', () => {
  /**
   * The rule the whole module exists for. A new action that only appeared once the right
   * objects happened to be selected together would fail here — which is the point: the
   * platform used to have exactly such actions, behind a button called «Выбрать второй
   * объект», and nobody found them.
   */
  it('every action of a chosen set is also offered on the object it starts from', () => {
    const state = run(
      cube(),
      { type: 'add-face-circle', kind: 'face-incircle', refs: facesOf(cube())[0].ids },
    );
    const objects = everyObject(state);
    let checked = 0;
    for (const first of objects) {
      for (const second of objects) {
        if (JSON.stringify(first) === JSON.stringify(second)) continue;
        for (const action of multiObjectActions(context(state), [first, second])) {
          checked += 1;
          const started = multiObjectActions(context(state), [first]);
          expect(ids(started), `${action.id} on ${first.kind}+${second.kind}`).toContain(action.id);
        }
      }
    }
    expect(checked).toBeGreaterThan(0);
  });

  it('every started request can be finished, and finishes as the same action', () => {
    const state = run(
      cube(),
      { type: 'add-face-circle', kind: 'face-incircle', refs: facesOf(cube())[0].ids },
    );
    for (const anchor of everyObject(state)) {
      for (const action of multiObjectActions(context(state), [anchor])) {
        expect(action.effect.kind, action.id).toBe('collect');
        if (action.effect.kind !== 'collect') continue;
        expect(action.effect.request.total).toBeGreaterThan(1);
        expect(action.effect.request.accepts.length).toBeGreaterThan(0);
        const chosen = complete(state, anchor, action);
        // The offer is never a dead end: the objects it asks for exist in this scene.
        expect(chosen, `${action.id} from ${anchor.kind}`).toHaveLength(action.effect.request.total);
        const finished = multiObjectActions(context(state), chosen)
          .find((candidate) => candidate.id === action.id);
        expect(finished, `${action.id} from ${anchor.kind}`).toBeDefined();
        expect(finished?.effect.kind).toBe('dispatch');
      }
    }
  });

  it('a started action lights its own button and asks for one kind of object at a time', () => {
    const state = cube();
    const line = edge(state, 'A', 'B');
    const started = multiObjectActions(context(state), [line])
      .find((action) => action.id === 'intersect-lines');
    if (started?.effect.kind !== 'collect') throw new Error('the intersection must ask for a line');
    expect(started.effect.request.title).toBe('Точка пересечения прямых');
    expect(started.effect.request.total).toBe(2);
    expect(started.effect.request.accepts).toEqual(['line']);
    expect(acceptsOperand(started.effect.request, edge(state, 'B', 'C'))).toBe(true);
    expect(acceptsOperand(started.effect.request, { kind: 'point', id: named(state, 'C') })).toBe(false);
    expect(started.effect.request.refusal).toContain('прямая');
  });
});

describe('what is offered, and what is not', () => {
  it('an action whose object does not exist in the scene is not offered at all', () => {
    // No circle has been built: «пересечение с окружностью» would open a request that
    // could only be cancelled.
    const bare = cube();
    expect(ids(multiObjectActions(context(bare), [edge(bare, 'A', 'B')]))).not.toContain('intersect-circle');

    const withCircle = run(bare, { type: 'add-face-circle', kind: 'face-incircle', refs: facesOf(bare)[0].ids });
    expect(ids(multiObjectActions(context(withCircle), [edge(withCircle, 'A', 'B')]))).toContain('intersect-circle');
  });

  it('a set that fits no action is answered with an empty list, not a wrong one', () => {
    const state = cube();
    const faces = facesOf(state);
    const two: SceneObjectSelection[] = [
      { kind: 'face', ids: [...faces[0].ids] },
      { kind: 'face', ids: [...faces[1].ids] },
    ];
    expect(multiObjectActions(context(state), two)).toEqual([]);
  });

  it('a section and a round solid take part in no action over several objects', () => {
    const state = run(createInitialState(), { type: 'set-template', id: 'cube' });
    const body: SceneObjectSelection = { kind: 'body', id: 'нет такого' };
    expect(operandKind(body)).toBeNull();
    expect(multiObjectActions(context(state), [body])).toEqual([]);
  });
});

describe('the wording and the refusals come from the planners', () => {
  it('two edges through one vertex name that vertex instead of building a second point', () => {
    const state = cube();
    const intersection = multiObjectActions(context(state), [edge(state, 'A', 'B'), edge(state, 'B', 'C')])
      .find((action) => action.id === 'intersect-lines');
    expect(intersection?.disabled).toBe(true);
    expect(intersection?.hint).toContain('вершине B');
  });

  it('skew lines are refused for a plane, in the planner’s own words', () => {
    const state = cube();
    const plane = multiObjectActions(context(state), [edge(state, 'A', 'B'), edge(state, 'C', 'C1')])
      .find((action) => action.id === 'section-pair');
    expect(plane?.disabled).toBe(true);
    expect(plane?.hint).toContain('скрещива');
  });

  it('three points name the very section they fix, and refuse a second copy of it', () => {
    const state = cube();
    const three: SceneObjectSelection[] = [
      { kind: 'point', id: named(state, 'A') },
      { kind: 'point', id: named(state, 'B') },
      { kind: 'point', id: named(state, 'C1') },
    ];
    const build = multiObjectActions(context(state), three).find((action) => action.id === 'section-points');
    expect(build?.label).toBe('Построить сечение плоскостью ABC₁');
    expect(build?.disabled).toBeFalsy();
    if (build?.effect.kind !== 'dispatch') throw new Error('a full set builds');

    const after = build.effect.actions.reduce(reducer, state);
    expect(after.scene.sections).toHaveLength(1);
    const again = multiObjectActions(context(after), three).find((action) => action.id === 'section-points');
    expect(again?.disabled).toBe(true);
    expect(again?.hint).toContain('уже построено');
  });

  it('a projection is the definition the «+ Добавить объект» form writes, and is built once', () => {
    const state = cube();
    const faces = facesOf(state);
    const pair: SceneObjectSelection[] = [
      { kind: 'point', id: named(state, 'A1') },
      { kind: 'face', ids: [...faces[0].ids] },
    ];
    const foot = multiObjectActions(context(state), pair).find((action) => action.id === 'foot-plane');
    if (foot?.effect.kind !== 'dispatch') throw new Error('a full set builds');
    const built = foot.effect.actions[0];
    expect(built.type).toBe('add-derived-point');
    if (built.type !== 'add-derived-point') return;
    expect(built.def.kind).toBe('foot-plane');

    // The foot of A₁ on the base is the vertex A, which already stands there: the platform
    // says so instead of putting a second point on top of it (D-039).
    const after = reducer(state, built);
    expect(after.scene.points).toHaveLength(state.scene.points.length);
    expect(after.message?.text).toMatch(/уже (есть|построена)/);
  });
});

describe('the list the inspector and the menu both draw', () => {
  it('a point offers its constructions first and the two questions last', () => {
    const state = cube();
    const actions = multiObjectActions(context(state), [{ kind: 'point', id: named(state, 'A') }]);
    expect(ids(actions)).toEqual([
      'section-points',
      'section-pair',
      'foot-plane',
      'foot-line',
      'reflect-point',
      'reflect-plane',
      'task-distance-point-plane',
    ]);
    expect(actions.every((action) => action.several)).toBe(true);
    // The two sections are in the context menu as well; the rest live in the inspector's
    // group, which is where these actions are meant to be found — a menu carrying all of
    // them stood taller than the drawing (see `ENTRIES`).
    expect(actions.filter((action) => action.menu).map((action) => action.id))
      .toEqual(['section-points', 'section-pair']);
  });

  it('the object’s own list carries the group, in the same order', () => {
    const state = cube();
    const selection: SceneObjectSelection = { kind: 'point', id: named(state, 'A') };
    const own = objectActions(context(state), selection);
    const several = own.filter((action) => action.several);
    expect(ids(several)).toEqual(ids(multiObjectActions(context(state), [selection])));
    // The group stands after what the object can do alone and before its removal.
    const first = own.findIndex((action) => action.several);
    expect(own.slice(0, first).some((action) => action.several)).toBe(false);
    expect(own.slice(first, first + several.length).every((action) => action.several)).toBe(true);
  });
});
