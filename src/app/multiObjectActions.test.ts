import { describe, expect, it } from 'vitest';
import { faceBoundaryEdges } from '../model/figure';
import { canonicalEdgeKey } from '../model/sceneObjects';
import { acceptsOperand, objectActions, type ObjectAction } from './objectActions';
import { multiObjectActions, collectingAction } from './multiObjectActions';
import { operandKind, type SceneObjectSelection } from './selection';
import { createInitialState, reducer, type AppState } from './store';
import { facesOf } from '../test/scenes';
import { run, objectContext } from '../test/storeHarness';

const cube = (): AppState => run(createInitialState(), { type: 'set-template', id: 'cube' });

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
    ...state.scene.sections.map((section): SceneObjectSelection => ({ kind: 'section', id: section.id })),
    ...state.scene.polyhedra.map((polyhedron): SceneObjectSelection => ({ kind: 'polyhedron', id: polyhedron.id })),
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
function complete(state: AppState, anchor: SceneObjectSelection, action: ObjectAction): SceneObjectSelection[] {
  if (action.effect.kind !== 'collect') throw new Error(`${action.id} asks for nothing`);
  const chosen = [anchor];
  const pool = everyObject(state);
  while (chosen.length < action.effect.request.total) {
    const request = collectingAction(objectContext(state), action.id, chosen)?.request;
    if (!request) break;
    const next = pool.find(
      (candidate) => acceptsOperand(request, candidate) && !chosen.some((taken) => JSON.stringify(taken) === JSON.stringify(candidate)),
    );
    if (!next) break;
    chosen.push(next);
  }
  return chosen;
}

/**
 * A cube with a circle, a section through three points and a section parallel to a line —
 * every kind of object an action takes, sections of both constructions among them.
 */
function richCube(): AppState {
  const start = run(cube(), { type: 'add-face-circle', kind: 'face-incircle', refs: facesOf(cube())[0].ids });
  const at = (name: string): string => named(start, name);
  return run(
    start,
    { type: 'add-section', plane: { refs: [at('A'), at('C'), at('B1')] } },
    {
      type: 'add-section',
      plane: { refs: [at('A1'), at('C1'), at('B'), at('D')], form: 'parallel-line' },
    },
  );
}

describe('an action over several objects can always be started from one', () => {
  /**
   * The rule the whole module exists for. A new action that only appeared once the right
   * objects happened to be selected together would fail here — which is the point: the
   * platform used to have exactly such actions, behind a button called «Выбрать второй
   * объект», and nobody found them.
   */
  it('every action of a chosen set is also offered on the object it starts from', () => {
    const state = richCube();
    expect(state.scene.sections).toHaveLength(2);
    const objects = everyObject(state);
    let checked = 0;
    for (const first of objects) {
      for (const second of objects) {
        if (JSON.stringify(first) === JSON.stringify(second)) continue;
        for (const action of multiObjectActions(objectContext(state), [first, second])) {
          checked += 1;
          const started = multiObjectActions(objectContext(state), [first]);
          expect(ids(started), `${action.id} on ${first.kind}+${second.kind}`).toContain(action.id);
        }
      }
    }
    expect(checked).toBeGreaterThan(0);
  });

  it('every started request can be finished, and finishes as the same action', () => {
    const state = richCube();
    for (const anchor of everyObject(state)) {
      for (const action of multiObjectActions(objectContext(state), [anchor])) {
        expect(action.effect.kind, action.id).toBe('collect');
        if (action.effect.kind !== 'collect') continue;
        expect(action.effect.request.total).toBeGreaterThan(1);
        expect(action.effect.request.accepts.length).toBeGreaterThan(0);
        const chosen = complete(state, anchor, action);
        // The offer is never a dead end: the objects it asks for exist in this scene. An
        // open-ended request is finished by as many as it needs at least, not by its ceiling.
        const { atLeast, total } = action.effect.request;
        if (atLeast === undefined) expect(chosen, `${action.id} from ${anchor.kind}`).toHaveLength(total);
        else expect(chosen.length, `${action.id} from ${anchor.kind}`).toBeGreaterThanOrEqual(atLeast);
        const finished = multiObjectActions(objectContext(state), chosen).find((candidate) => candidate.id === action.id);
        expect(finished, `${action.id} from ${anchor.kind}`).toBeDefined();
        expect(['dispatch', 'select']).toContain(finished?.effect.kind);
      }
    }
  });

  it('a started action lights its own button and asks for one kind of object at a time', () => {
    const state = cube();
    const line = edge(state, 'A', 'B');
    const started = multiObjectActions(objectContext(state), [line]).find((action) => action.id === 'intersect-lines');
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
    expect(ids(multiObjectActions(objectContext(bare), [edge(bare, 'A', 'B')]))).not.toContain('intersect-circle');

    const withCircle = run(bare, { type: 'add-face-circle', kind: 'face-incircle', refs: facesOf(bare)[0].ids });
    expect(ids(multiObjectActions(objectContext(withCircle), [edge(withCircle, 'A', 'B')]))).toContain('intersect-circle');
  });

  it('a set that fits no action is answered with an empty list, not a wrong one', () => {
    const state = cube();
    const faces = facesOf(state);
    const two: SceneObjectSelection[] = [
      { kind: 'face', ids: [...faces[0].ids] },
      { kind: 'face', ids: [...faces[1].ids] },
    ];
    expect(multiObjectActions(objectContext(state), two)).toEqual([]);
  });

  it('keeps body form operands separate from unsupported contextual actions', () => {
    const state = run(createInitialState(), { type: 'set-template', id: 'cube' });
    const body: SceneObjectSelection = { kind: 'body', id: 'missing-body' };
    expect(operandKind(body)).toBe('body');
    expect(multiObjectActions(objectContext(state), [body])).toEqual([]);
    const cylinder = run(createInitialState(), { type: 'set-template', id: 'cylinder' });
    const round: SceneObjectSelection = { kind: 'body', id: cylinder.scene.bodies[0].id };
    expect(operandKind(round)).toBe('body');
    expect(multiObjectActions(objectContext(cylinder), [round])).toEqual([]);
  });

  it('a section is an operand: it starts the parallel section and answers a request for a plane', () => {
    const state = richCube();
    const [cut] = state.scene.sections;
    const section: SceneObjectSelection = { kind: 'section', id: cut.id };
    expect(operandKind(section)).toBe('section');
    const started = multiObjectActions(objectContext(state), [section]);
    expect(ids(started)).toEqual(['section-parallel-plane', 'project-along']);
    const action = started[0];
    if (action.effect.kind !== 'collect') throw new Error('a section starts a request');
    expect(action.label).toBe('Построить сечение параллельно этому через точку…');
    expect(action.effect.request.accepts).toEqual(['point']);
    // And from a point it is one of the objects the request for a plane takes.
    const fromPoint = multiObjectActions(objectContext(state), [{ kind: 'point', id: named(state, 'D1') }]).find(
      (candidate) => candidate.id === 'section-parallel-plane',
    );
    if (fromPoint?.effect.kind !== 'collect') throw new Error('a point starts a request');
    expect(fromPoint.effect.request.accepts).toEqual(['face', 'section']);
    expect(acceptsOperand(fromPoint.effect.request, section)).toBe(true);
    expect(fromPoint.effect.request.refusal).toContain('Нужно сечение');
    // A scene without any section does not offer a request no section could answer... but
    // the face still can, so the offer stays.
    expect(ids(multiObjectActions(objectContext(cube()), [{ kind: 'point', id: named(cube(), 'A') }]))).toContain('section-parallel-plane');
  });
});

describe('the wording and the refusals come from the planners', () => {
  it('two edges through one vertex name that vertex instead of building a second point', () => {
    const state = cube();
    const intersection = multiObjectActions(objectContext(state), [edge(state, 'A', 'B'), edge(state, 'B', 'C')]).find(
      (action) => action.id === 'intersect-lines',
    );
    expect(intersection?.disabled).toBe(true);
    expect(intersection?.hint).toContain('вершине B');
  });

  it('skew lines are refused for a plane, in the planner’s own words', () => {
    const state = cube();
    const plane = multiObjectActions(objectContext(state), [edge(state, 'A', 'B'), edge(state, 'C', 'C1')]).find(
      (action) => action.id === 'section-pair',
    );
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
    const build = multiObjectActions(objectContext(state), three).find((action) => action.id === 'section-points');
    expect(build?.label).toBe('Построить сечение плоскостью ABC₁');
    expect(build?.disabled).toBeFalsy();
    if (build?.effect.kind !== 'dispatch') throw new Error('a full set builds');

    const after = build.effect.actions.reduce(reducer, state);
    expect(after.scene.sections).toHaveLength(1);
    const again = multiObjectActions(objectContext(after), three).find((action) => action.id === 'section-points');
    expect(again?.disabled).toBe(true);
    expect(again?.hint).toContain('уже построено');
  });

  it('a projection is the definition the “+ Add an object” form writes, and is built once', () => {
    const state = cube();
    const faces = facesOf(state);
    const pair: SceneObjectSelection[] = [
      { kind: 'point', id: named(state, 'A1') },
      { kind: 'face', ids: [...faces[0].ids] },
    ];
    const foot = multiObjectActions(objectContext(state), pair).find((action) => action.id === 'foot-plane');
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
    const actions = multiObjectActions(objectContext(state), [{ kind: 'point', id: named(state, 'A') }]);
    expect(ids(actions)).toEqual([
      'section-points',
      'section-pair',
      'section-parallel-line',
      'section-parallel-plane',
      'parallel-line',
      'project-along',
      'foot-plane',
      'foot-line',
      'reflect-point',
      'reflect-plane',
      'polyhedron-points',
      'task-distance-point-plane',
    ]);
    expect(actions.every((action) => action.several)).toBe(true);
    // The menu carries the constructions of a section by a point — through points, a point
    // and a line, parallel to a line or a plane — and the polyhedron on points; the rest live in the inspector's group only,
    // a menu carrying all of them stood taller than the drawing (see `ENTRIES`).
    expect(actions.filter((action) => action.menu).map((action) => action.id)).toEqual([
      'section-points',
      'section-pair',
      'section-parallel-line',
      'section-parallel-plane',
      'polyhedron-points',
    ]);
  });

  it('a line offers, in the menu too, every section and every construction between lines', () => {
    const state = cube();
    const actions = multiObjectActions(objectContext(state), [edge(state, 'A', 'B')]);
    expect(actions.filter((action) => action.menu).map((action) => action.id)).toEqual(
      [
        'section-pair',
        'section-line-parallel',
        'section-pair-skew',
        'intersect-lines',
        'intersect-circle',
        'parallel-line',
        'project-along',
        'segment-along',
      ].filter((id) => ids(actions).includes(id)),
    );
    // Every action that starts a section, an intersection or a construction between lines
    // from a line is in the menu; what is not there is asked of a face, a section or a circle.
    for (const id of ['section-line-parallel', 'section-pair-skew', 'parallel-line', 'project-along', 'segment-along']) {
      expect(actions.find((action) => action.id === id)?.menu, id).toBe(true);
    }
  });

  it("every action the menu offers on a point or a line is one of the inspector's, in its order", () => {
    const state = cube();
    for (const selection of [{ kind: 'point', id: named(state, 'A') } as SceneObjectSelection, edge(state, 'A', 'B')]) {
      const own = objectActions(objectContext(state), selection);
      const several = own.filter((action) => action.several);
      const inMenu = several.filter((action) => action.menu).map((action) => action.id);
      expect(inMenu).toEqual(ids(multiObjectActions(objectContext(state), [selection])).filter((id) => inMenu.includes(id)));
    }
  });

  it('the object’s own list carries the group, in the same order', () => {
    const state = cube();
    const selection: SceneObjectSelection = { kind: 'point', id: named(state, 'A') };
    const own = objectActions(objectContext(state), selection);
    const several = own.filter((action) => action.several);
    expect(ids(several)).toEqual(ids(multiObjectActions(objectContext(state), [selection])));
    // The group stands after what the object can do alone and before its removal.
    const first = own.findIndex((action) => action.several);
    expect(own.slice(0, first).some((action) => action.several)).toBe(false);
    expect(own.slice(first, first + several.length).every((action) => action.several)).toBe(true);
  });
});

describe('the parallel sections', () => {
  const asText = (state: AppState, ...names: string[]) => names.map((name) => named(state, name));
  const points = (state: AppState, ...names: string[]): SceneObjectSelection[] =>
    asText(state, ...names).map((id) => ({ kind: 'point', id }));

  function press(state: AppState, selections: SceneObjectSelection[], id: string): AppState {
    const action = multiObjectActions(objectContext(state), selections).find((candidate) => candidate.id === id);
    if (action?.effect.kind !== 'dispatch') throw new Error(`${id} does not build over ${selections.length} objects`);
    expect(action.disabled, action.hint).toBeFalsy();
    return action.effect.actions.reduce(reducer, state);
  }

  it('two points and a line build “through K and L ∥ SC” in the order they were named', () => {
    const state = cube();
    const built = press(state, [...points(state, 'A', 'C'), edge(state, 'B', 'B1')], 'section-parallel-line');
    expect(built.scene.sections).toHaveLength(1);
    expect(built.scene.sections[0]).toMatchObject({ form: 'parallel-line' });
    expect(built.message?.text).toContain('ечение через A и C ∥ BB₁');
    expect(built.created).toEqual({ kind: 'section', id: built.scene.sections[0].id });
    // The same plane again is refused where it is offered, not silently rebuilt.
    const again = multiObjectActions(objectContext(built), [...points(state, 'A', 'C'), edge(state, 'B', 'B1')]).find(
      (action) => action.id === 'section-parallel-line',
    );
    expect(again?.disabled).toBe(true);
    expect(again?.hint).toBe('Такое сечение уже построено.');
  });

  it('a point and two lines build a plane parallel to both', () => {
    const state = cube();
    const built = press(state, [...points(state, 'A1'), edge(state, 'B', 'C'), edge(state, 'B', 'B1')], 'section-parallel-line');
    expect(built.scene.sections[0]).toMatchObject({ form: 'parallel-lines' });
  });

  it('the request in the middle asks for a line after two points, and for either after a line', () => {
    const state = cube();
    const start = multiObjectActions(objectContext(state), points(state, 'A')).find((action) => action.id === 'section-parallel-line');
    if (start?.effect.kind !== 'collect') throw new Error('a point starts it');
    expect(start.effect.request.total).toBe(3);
    const afterPoint = collectingAction(objectContext(state), 'section-parallel-line', points(state, 'A', 'C'))?.request;
    expect(afterPoint?.accepts).toEqual(['line']);
    expect(afterPoint?.prompt).toBe('Укажите прямую, которой параллельна плоскость');
    const afterLine = collectingAction(objectContext(state), 'section-parallel-line', [
      ...points(state, 'A'),
      edge(state, 'B', 'B1'),
    ])?.request;
    expect(afterLine?.accepts).toEqual(['point', 'line']);
    // Three points are the business of «по трём точкам».
    expect(
      multiObjectActions(objectContext(state), points(state, 'A', 'C', 'B1')).some((action) => action.id === 'section-parallel-line'),
    ).toBe(false);
  });

  it('a line through a line: skew lines build, meeting and parallel lines are refused in words', () => {
    const state = cube();
    const skew = press(state, [edge(state, 'A', 'B'), edge(state, 'C', 'C1')], 'section-line-parallel');
    expect(skew.scene.sections[0]).toMatchObject({ form: 'parallel-line' });

    const meeting = multiObjectActions(objectContext(state), [edge(state, 'A', 'B'), edge(state, 'B', 'C')]).find(
      (action) => action.id === 'section-line-parallel',
    );
    expect(meeting?.disabled).toBe(true);
    expect(meeting?.hint).toBe('Прямые пересекаются: сечение через них строится кнопкой «Построить сечение через эту прямую и точку…».');

    const parallel = multiObjectActions(objectContext(state), [edge(state, 'A', 'B'), edge(state, 'D', 'C')]).find(
      (action) => action.id === 'section-line-parallel',
    );
    expect(parallel?.disabled).toBe(true);
    expect(parallel?.hint).toContain('параллельны');
  });

  it('a face and a point build the plane parallel to the face; the point in the face is refused', () => {
    const state = cube();
    const base = facesOf(state).find(
      (face) =>
        face.ids
          .map((id) => state.scene.points.find((p) => p.id === id)?.name)
          .sort()
          .join('') === 'ABCD',
    );
    if (!base) throw new Error('no base');
    const face: SceneObjectSelection = { kind: 'face', ids: [...base.ids] };
    const built = press(state, [{ kind: 'point', id: named(state, 'B1') }, face], 'section-parallel-plane');
    expect(built.scene.sections[0]).toMatchObject({ form: 'parallel-plane' });
    // The same, started from the face, is the same object.
    const fromFace = press(state, [face, { kind: 'point', id: named(state, 'B1') }], 'section-parallel-plane');
    expect(fromFace.scene.sections[0].id).toBe(built.scene.sections[0].id);

    const inside = multiObjectActions(objectContext(state), [{ kind: 'point', id: named(state, 'A') }, face]).find(
      (action) => action.id === 'section-parallel-plane',
    );
    expect(inside?.disabled).toBe(true);
    expect(inside?.hint).toContain('не должна лежать среди точек');
  });

  it('a section and a point build a parallel plane without nesting, and a moved section is refused', () => {
    const start = cube();
    const withCut = run(start, { type: 'add-section', plane: { refs: asText(start, 'A', 'C', 'B1') } });
    const cut: SceneObjectSelection = { kind: 'section', id: withCut.scene.sections[0].id };
    const built = press(withCut, [cut, { kind: 'point', id: named(withCut, 'A1') }], 'section-parallel-plane');
    const parallel = built.scene.sections.find((section) => section.id !== cut.id);
    expect(parallel).toMatchObject({ form: 'parallel-plane' });
    // No nested planes: the refs are points of the figure, never another section's id.
    expect(parallel?.plane.every((id) => withCut.scene.points.some((point) => point.id === id))).toBe(true);

    const moved = run(withCut, { type: 'set-section-shift', id: cut.id, shift: '1/12' });
    if (moved.scene.sections[0].shift === undefined) throw new Error('the fixture did not move the section');
    const refused = multiObjectActions(objectContext(moved), [cut, { kind: 'point', id: named(moved, 'A1') }]).find(
      (action) => action.id === 'section-parallel-plane',
    );
    expect(refused?.disabled).toBe(true);
    expect(refused?.hint).toBe('Сечение перенесено: сначала верните плоскость кнопкой «Вернуть».');
  });

  it('names a refused plane through a point parallel to two lines by the two lines', () => {
    const state = cube();
    // AB and AD both pass through A, so the plane through A parallel to them is the base.
    const refused = multiObjectActions(objectContext(state), [
      { kind: 'point', id: named(state, 'A') },
      edge(state, 'A', 'B'),
      edge(state, 'A', 'D'),
    ]).find((action) => action.id === 'section-parallel-line');
    expect(refused?.disabled).toBe(true);
    expect(refused?.label).toBe('Построить сечение параллельно двум прямым');
    const oneLine = multiObjectActions(objectContext(state), [
      { kind: 'point', id: named(state, 'A') },
      { kind: 'point', id: named(state, 'B') },
      edge(state, 'A', 'D'),
    ]).find((action) => action.id === 'section-parallel-line');
    expect(oneLine?.disabled).toBe(true);
    expect(oneLine?.label).toBe('Построить сечение параллельно прямой');
  });

  it('a pair of skew lines builds two sections, then only the missing one, then nothing', () => {
    const state = cube();
    const pair = [edge(state, 'A', 'C'), edge(state, 'B1', 'D1')];
    const both = press(state, pair, 'section-pair-skew');
    expect(both.scene.sections).toHaveLength(2);
    expect(both.scene.sections.every((section) => section.form === 'parallel-line')).toBe(true);
    const done = multiObjectActions(objectContext(both), pair).find((action) => action.id === 'section-pair-skew');
    expect(done?.disabled).toBe(true);
    expect(done?.hint).toBe('Оба сечения уже построены');

    const one = run(state, {
      type: 'add-section',
      plane: { refs: [...asText(state, 'A', 'C', 'B1', 'D1')], form: 'parallel-line' },
    });
    expect(one.scene.sections).toHaveLength(1);
    const rest = press(one, pair, 'section-pair-skew');
    expect(rest.scene.sections).toHaveLength(2);
    // Pressed by a dispatch that ignores the button, the reducer still says the same.
    expect(
      reducer(both, {
        type: 'add-parallel-section-pair',
        a: [named(both, 'A'), named(both, 'C')],
        b: [named(both, 'B1'), named(both, 'D1')],
      }).scene.sections,
    ).toHaveLength(2);
  });

  it('lines that are not skew are refused for the pair, in the planner’s words', () => {
    const state = cube();
    const meeting = multiObjectActions(objectContext(state), [edge(state, 'A', 'B'), edge(state, 'B', 'C')]).find(
      (action) => action.id === 'section-pair-skew',
    );
    expect(meeting?.disabled).toBe(true);
    expect(meeting?.hint).toBe('Прямые не скрещиваются: пара параллельных плоскостей через них не единственна.');
  });

  // One test per anchor object keeps each test short; the completions are counted across
  // them and the total is asserted last (tests of a describe run in declaration order).
  describe('every three-object completion is a build or a refusal with a hint — never a missing entry', () => {
    const state = richCube();
    const objects = everyObject(state);
    let completions = 0;
    let anchorsRun = 0;
    it.each(objects.map((anchor, index) => [index, anchor.kind] as const))('anchor %i (%s)', (index) => {
      const anchor = objects[index];
      anchorsRun += 1;
      for (const action of multiObjectActions(objectContext(state), [anchor])) {
        if (action.effect.kind !== 'collect' || action.effect.request.total !== 3) continue;
        // Every way of naming the two objects the request still wants, not only the first.
        const second = objects.filter((candidate) => {
          if (JSON.stringify(candidate) === JSON.stringify(anchor)) return false;
          const request = collectingAction(objectContext(state), action.id, [anchor])?.request;
          return request !== undefined && acceptsOperand(request, candidate);
        });
        for (const two of second) {
          const request = collectingAction(objectContext(state), action.id, [anchor, two])?.request;
          if (!request) continue;
          for (const three of objects) {
            if ([anchor, two].some((taken) => JSON.stringify(taken) === JSON.stringify(three))) continue;
            if (!acceptsOperand(request, three)) continue;
            completions += 1;
            const finished = multiObjectActions(objectContext(state), [anchor, two, three]).find((candidate) => candidate.id === action.id);
            expect(finished, `${action.id}: ${anchor.kind} ${two.kind} ${three.kind}`).toBeDefined();
            expect(finished?.effect.kind).toBe('dispatch');
            if (finished?.disabled) expect(finished.hint, `${action.id} disabled without a reason`).toBeTruthy();
          }
        }
      }
    });
    it('has tried every anchor and found enough completions', () => {
      expect(anchorsRun).toBe(objects.length);
      expect(completions).toBeGreaterThan(50);
    });
  });
});

describe('lines and projections along a direction', () => {
  const face = (state: AppState, names: string[]): SceneObjectSelection => {
    const found = facesOf(state).find((candidate) => names.every((name) => candidate.ids.includes(named(state, name))));
    if (!found) throw new Error(`no face ${names}`);
    return { kind: 'face', ids: found.ids };
  };
  const find = (state: AppState, selections: SceneObjectSelection[], id: string): ObjectAction => {
    const action = multiObjectActions(objectContext(state), selections).find((candidate) => candidate.id === id);
    if (!action) throw new Error(`no ${id}`);
    return action;
  };

  it('a line through a point is started from either object and asks for the other', () => {
    const state = cube();
    const fromPoint = find(state, [{ kind: 'point', id: named(state, 'A') }], 'parallel-line');
    expect(fromPoint.label).toBe('Провести через эту точку прямую, параллельную…');
    if (fromPoint.effect.kind !== 'collect') throw new Error('asks for a line');
    expect(fromPoint.effect.request).toMatchObject({ total: 2, accepts: ['line'] });
    const fromLine = find(state, [edge(state, 'A', 'B')], 'parallel-line');
    expect(fromLine.label).toBe('Провести через точку прямую, параллельную этой…');
    if (fromLine.effect.kind !== 'collect') throw new Error('asks for a point');
    expect(fromLine.effect.request.accepts).toEqual(['point']);
    // A line through a point is offered in the menu from a line, beside the intersection of two
    // lines; from a point the menu already carries the sections.
    expect(fromLine.menu).toBe(true);
    expect(fromPoint.menu).toBeUndefined();
  });

  it('a finished pair builds, or is refused with the planner’s sentence', () => {
    const state = cube();
    const onLine = find(state, [{ kind: 'point', id: named(state, 'A') }, edge(state, 'A', 'B')], 'parallel-line');
    expect(onLine.disabled).toBe(true);
    expect(onLine.hint).toContain('лежит на прямой AB');
    const anEdge = find(state, [{ kind: 'point', id: named(state, 'A') }, edge(state, 'D', 'C')], 'parallel-line');
    expect(anEdge.disabled).toBe(true);
    expect(anEdge.hint).toBe('Эта прямая — ребро AB');
    const built = find(
      state,
      [
        { kind: 'point', id: named(state, 'A') },
        { kind: 'segment', id: 'x', pointIds: [named(state, 'B1'), named(state, 'D')] },
      ],
      'parallel-line',
    );
    expect(built.effect.kind).toBe('dispatch');
  });

  it('a projection asks for the direction, then the plane, and answers with what stands there', () => {
    const state = cube();
    const start = find(state, [{ kind: 'point', id: named(state, 'A1') }], 'project-along');
    expect(start.label).toBe('Спроектировать точку на плоскость вдоль прямой…');
    if (start.effect.kind !== 'collect') throw new Error('asks for a line');
    expect(start.effect.request).toMatchObject({ total: 3, prompt: 'Укажите прямую, вдоль которой проектируем', accepts: ['line'] });
    const second = find(state, [{ kind: 'point', id: named(state, 'A1') }, edge(state, 'A', 'B')], 'project-along');
    if (second.effect.kind !== 'collect') throw new Error('asks for a plane');
    expect(second.effect.request).toMatchObject({ prompt: 'Укажите грань или сечение — плоскость проекции', accepts: ['face', 'section'] });
    const done = find(
      state,
      [{ kind: 'point', id: named(state, 'A1') }, edge(state, 'A', 'B'), face(state, ['B', 'C', 'C1'])],
      'project-along',
    );
    expect(done.effect.kind).toBe('dispatch');
    // The image is the vertex B₁, which stands there already: nothing to build, and it is said.
    expect(done.disabled).toBe(true);
    expect(done.hint).toContain('B₁');
    const parallel = find(
      state,
      [{ kind: 'point', id: named(state, 'A1') }, edge(state, 'A', 'B'), face(state, ['A', 'B', 'A1'])],
      'project-along',
    );
    expect(parallel.disabled).toBe(true);
    expect(parallel.hint).toMatch(/параллельна плоскости .+: проекции вдоль неё нет$/);
  });

  it('an edge, and a section, are projected the same way and the words say what', () => {
    const state = richCube();
    expect(find(state, [edge(state, 'A', 'B')], 'project-along').label).toBe('Спроектировать отрезок на плоскость вдоль прямой…');
    const [cut] = state.scene.sections;
    expect(find(state, [{ kind: 'section', id: cut.id }], 'project-along').label).toBe('Спроектировать сечение на плоскость вдоль прямой…');
  });

  it('a segment between two lines asks for the second line, then for the direction', () => {
    const state = cube();
    const first = find(state, [edge(state, 'A', 'B')], 'segment-along');
    if (first.effect.kind !== 'collect') throw new Error('asks for a line');
    expect(first.effect.request).toMatchObject({ total: 3, prompt: 'Укажите вторую прямую' });
    const second = find(state, [edge(state, 'A', 'B'), edge(state, 'C', 'C1')], 'segment-along');
    if (second.effect.kind !== 'collect') throw new Error('asks for a line');
    expect(second.effect.request.prompt).toBe('Укажите прямую, которой параллелен отрезок');
    // AB and CC₁ are skew and the direction AD is parallel to neither: the segment is a real one.
    const done = find(state, [edge(state, 'A', 'B'), edge(state, 'C', 'C1'), edge(state, 'A', 'D')], 'segment-along');
    expect(done.effect.kind).toBe('dispatch');
  });
});

describe('a polyhedron on chosen points', () => {
  const cubeWithCentres = (): { state: AppState; centres: string[] } => {
    let state = cube();
    const before = state.scene.points.length;
    for (const face of facesOf(state)) {
      state = run(state, { type: 'add-derived-point', def: { kind: 'midpoint', a: face.ids[0], b: face.ids[2] } });
    }
    return { state, centres: state.scene.points.slice(before).map((point) => point.id) };
  };
  const point = (id: string): SceneObjectSelection => ({ kind: 'point', id });

  it('is started from one point and asks for points without a fixed number', () => {
    const { state, centres } = cubeWithCentres();
    const started = multiObjectActions(objectContext(state), [point(centres[0])]).find((action) => action.id === 'polyhedron-points');
    if (started?.effect.kind !== 'collect') throw new Error('one point starts a request');
    expect(started.label).toBe('Построить многогранник на точках…');
    expect(started.effect.request).toMatchObject({ atLeast: 4, total: 40, accepts: ['point'] });
    // Three points are still short of a body: the request stays a request.
    const three = multiObjectActions(objectContext(state), centres.slice(0, 3).map(point)).find(
      (action) => action.id === 'polyhedron-points',
    );
    expect(three?.effect.kind).toBe('collect');
  });

  it('is complete from four points on, keeps the request open, and builds in one undo step', () => {
    const { state, centres } = cubeWithCentres();
    const named = centres.map(point);
    const ready = multiObjectActions(objectContext(state), named).find((action) => action.id === 'polyhedron-points');
    expect(ready?.label).toBe('Построить многогранник на этих точках');
    expect(ready?.disabled).toBe(false);
    expect(ready?.more).toMatchObject({ atLeast: 4, total: 40 });
    // The workspace keeps collecting while the set can still grow.
    expect(collectingAction(objectContext(state), 'polyhedron-points', named)?.request.atLeast).toBe(4);
    if (ready?.effect.kind !== 'dispatch') throw new Error('a complete set builds');
    const built = run(state, ...ready.effect.actions);
    expect(built.scene.polyhedra).toHaveLength(1);
    expect(built.scene.polyhedra[0].refs).toEqual(centres);
    expect(built.created).toEqual({ kind: 'polyhedron', id: built.scene.polyhedra[0].id });
    expect(reducer(built, { type: 'undo' }).scene.polyhedra).toEqual([]);
  });

  it('chooses the existing object for the same set, in any order, instead of building a second', () => {
    const { state, centres } = cubeWithCentres();
    const built = run(state, { type: 'add-polyhedron', refs: centres });
    const again = multiObjectActions(objectContext(built), [...centres].reverse().map(point)).find(
      (action) => action.id === 'polyhedron-points',
    );
    expect(again?.effect).toEqual({ kind: 'select', selection: { kind: 'polyhedron', id: built.scene.polyhedra[0].id } });
    expect(again?.hint).toContain('уже построен');
    const twice = run(built, { type: 'add-polyhedron', refs: [...centres].reverse() });
    expect(twice.scene.polyhedra).toHaveLength(1);
    expect(twice.created).toEqual({ kind: 'polyhedron', id: built.scene.polyhedra[0].id });
  });

  it('is refused in words for a flat set, a point inside, and a repeated point', () => {
    const { state, centres } = cubeWithCentres();
    const base = facesOf(state)[0].ids;
    const flat = multiObjectActions(objectContext(state), base.map(point)).find((action) => action.id === 'polyhedron-points');
    expect(flat?.disabled).toBe(true);
    expect(flat?.hint).toBe('Точки лежат в одной плоскости: многогранника нет');
    const centre = run(state, { type: 'add-derived-point', def: { kind: 'midpoint', a: centres[0], b: centres[1] } });
    const inside = centre.scene.points[centre.scene.points.length - 1].id;
    const withInner = multiObjectActions(objectContext(centre), [...centres.slice(0, 5), inside].map(point)).find(
      (action) => action.id === 'polyhedron-points',
    );
    expect(withInner?.disabled).toBe(true);
    expect(withInner?.hint).toContain('лежит внутри многогранника');
    expect(reducer(state, { type: 'add-polyhedron', refs: [centres[0], centres[0], ...centres.slice(1, 4)] }).scene.polyhedra).toEqual([]);
  });

  it('is not offered where there are fewer than four points to name', () => {
    const state = run(createInitialState(), { type: 'set-template', id: 'tetrahedron' });
    const [a] = state.scene.points;
    const three: typeof state = { ...state, scene: { ...state.scene, points: state.scene.points.slice(0, 3) } };
    expect(ids(multiObjectActions(objectContext(three), [point(a.id)]))).not.toContain('polyhedron-points');
  });
});
