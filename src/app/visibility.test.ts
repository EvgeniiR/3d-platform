import { describe, expect, it } from 'vitest';
import { computeFigure, type FigureFace } from '../model/figure';
import { resolveScene } from '../model/scene';
import type { SceneObjectSelection } from './selection';
import { visibilityAction, objectActions, type ObjectActionContext } from './objectActions';
import { createInitialState, reducer, type Action, type AppState } from './store';
import { hasHiddenObjects, hiddenObjects, hideableRef, withHidden } from './visibility';

function run(state: AppState, ...actions: Action[]): AppState {
  return actions.reduce(reducer, state);
}

function facesOf(state: AppState): FigureFace[] {
  return computeFigure(state.scene, resolveScene(state.scene)).faces;
}

function context(state: AppState): ObjectActionContext {
  return { state, faces: facesOf(state) };
}

/** A cube with the midpoint of CC₁ and the segment A–M drawn to it. */
function drawing(): { state: AppState; point: string; segment: string } {
  const start = createInitialState();
  const c = start.scene.points.find((point) => point.name === 'C')?.id ?? '';
  const c1 = start.scene.points.find((point) => point.name === 'C1')?.id ?? '';
  const a = start.scene.points.find((point) => point.name === 'A')?.id ?? '';
  const withPoint = run(start, { type: 'add-derived-point', def: { kind: 'midpoint', a: c, b: c1 } });
  const point = withPoint.scene.points[withPoint.scene.points.length - 1].id;
  const state = run(withPoint, { type: 'add-segment', a, b: point });
  return { state, point, segment: state.scene.segments[state.scene.segments.length - 1].id };
}

const hide = (id: string, kind: 'point' | 'segment' | 'circle' | 'section' | 'body'): Action =>
  ({ type: 'set-object-hidden', object: { kind, id }, hidden: true });

describe('что можно скрыть', () => {
  it('построение — да, вершина, ребро и грань многогранника — нет', () => {
    const { state, point, segment } = drawing();
    const face = facesOf(state)[0];
    const vertexId = state.scene.points.find((candidate) => candidate.name === 'A')?.id ?? '';
    expect(hideableRef(state.scene, { kind: 'point', id: point })).toEqual({ kind: 'point', id: point });
    expect(hideableRef(state.scene, { kind: 'segment', id: segment, pointIds: [vertexId, point] }))
      .toEqual({ kind: 'segment', id: segment });
    expect(hideableRef(state.scene, { kind: 'point', id: vertexId })).toBeNull();
    expect(hideableRef(state.scene, { kind: 'face', ids: [...face.ids] })).toBeNull();
    expect(hideableRef(state.scene, {
      kind: 'edge',
      key: [face.ids[0], face.ids[1]].sort().join('|'),
      pointIds: [face.ids[0], face.ids[1]],
    })).toBeNull();
  });

  it('у вершины действия «Скрыть» не появляется вовсе', () => {
    const state = createInitialState();
    const vertexId = state.scene.points.find((point) => point.name === 'A')?.id ?? '';
    expect(visibilityAction(state, { kind: 'point', id: vertexId })).toBeNull();
    expect(objectActions(context(state), { kind: 'point', id: vertexId }).map((action) => action.id))
      .not.toContain('hidden');
  });

  it('tracks all four construction kinds independently', () => {
    const start = createInitialState();
    const face = facesOf(start)[0];
    const withCircle = run(start, { type: 'add-face-circle', kind: 'face-incircle', refs: [...face.ids] });
    const circle = withCircle.scene.circles[0];
    if (!circle) throw new Error('The face circle was not created');
    const hiddenCircle = run(withCircle, hide(circle.id, 'circle'));
    expect(hiddenObjects(hiddenCircle).circles).toEqual(new Set([circle.id]));

    const cube = createInitialState();
    const centre = cube.scene.points.find((point) => point.name === 'A');
    if (!centre) throw new Error('The cube centre anchor is missing');
    const withBody = run(cube, {
      type: 'add-body',
      body: { kind: 'sphere', center: centre.id, radius: { kind: 'expr', value: '1' } },
    });
    const body = withBody.scene.bodies[0];
    if (!body) throw new Error('The sphere body was not created');
    const hiddenBody = run(withBody, hide(body.id, 'body'));
    expect(hiddenObjects(hiddenBody).bodies).toEqual(new Set([body.id]));
    expect(hiddenObjects(hiddenBody).points.size).toBe(0);
  });
});

describe('сечение скрывается наравне с остальными построениями', () => {
  /** A cube cut by the plane through A, B and C₁ — a genuine quadrilateral. */
  function cut(): { state: AppState; id: string } {
    const start = createInitialState();
    const idOf = (name: string) => start.scene.points.find((point) => point.name === name)?.id ?? '';
    const state = run(start, { type: 'add-section', plane: { refs: [idOf('A'), idOf('B'), idOf('C1')] } });
    const section = state.scene.sections[0];
    if (!section) throw new Error('The section was not created');
    return { state, id: section.id };
  }

  it('leaves the drawings and the hit test together', () => {
    const { state, id } = cut();
    expect(hiddenObjects(state).sections.size).toBe(0);
    expect(hideableRef(state.scene, { kind: 'section', id })).toEqual({ kind: 'section', id });

    const hiddenState = run(state, hide(id, 'section'));
    expect(hiddenObjects(hiddenState).sections).toEqual(new Set([id]));
    expect(hasHiddenObjects(hiddenState)).toBe(true);
    // Hiding never spreads: the three points of the plane stay on the drawing.
    expect(hiddenObjects(hiddenState).points.size).toBe(0);

    const shown = run(hiddenState, { type: 'show-all-objects' });
    expect(hiddenObjects(shown).sections.size).toBe(0);
  });

  it('names itself the way the inspector, the menu and the catalogue do', () => {
    const { state, id } = cut();
    const action = visibilityAction(state, { kind: 'section', id });
    expect(action?.label).toBe('Скрыть сечение');
    const after = run(state, hide(id, 'section'));
    expect(visibilityAction(after, { kind: 'section', id })?.label).toBe('Показать сечение');
  });
});

describe('скрытие никуда не распространяется', () => {
  it('отрезок остаётся на чертеже, когда скрыт его конец', () => {
    const { state, point, segment } = drawing();
    const after = run(state, hide(point, 'point'));
    const hidden = hiddenObjects(after);
    expect(hidden.points.has(point)).toBe(true);
    expect(hidden.segments.has(segment)).toBe(false);
  });

  it('подсказка называет то, что останется, когда на объект опираются', () => {
    const { state, point } = drawing();
    const entry = visibilityAction(state, { kind: 'point', id: point });
    expect(entry?.hint).toContain('остаётся на чертеже');
    expect(entry?.hint).toContain('отрезок');
    // Одинокой точке объяснять нечего: на неё ничто не опирается.
    const alone = run(createInitialState(), {
      type: 'add-derived-point',
      def: { kind: 'coords', x: '9', y: '9', z: '9' },
    });
    const lonely = alone.scene.points[alone.scene.points.length - 1].id;
    expect(visibilityAction(alone, { kind: 'point', id: lonely })?.hint).toBeUndefined();
  });

  it('тело остаётся на чертеже, когда скрыт его центр', () => {
    const start = run(createInitialState(), { type: 'set-template', id: 'sphere' });
    const body = start.scene.bodies[0];
    const centre = body.kind === 'sphere' ? body.center : '';
    const after = run(start, hide(centre, 'point'));
    const hidden = hiddenObjects(after);
    expect(hidden.points.has(centre)).toBe(true);
    expect(hidden.bodies.has(body.id)).toBe(false);
  });

  it('rejects topology and preserves identity when the requested state is already set', () => {
    const { state, point } = drawing();
    const vertex = state.scene.points.find((candidate) => candidate.role === 'vertex');
    if (!vertex) throw new Error('The cube has no vertex');

    expect(withHidden(state.scene, { kind: 'point', id: vertex.id }, true)).toBe(state.scene);
    const hidden = withHidden(state.scene, { kind: 'point', id: point }, true);
    expect(hidden).not.toBe(state.scene);
    expect(withHidden(hidden, { kind: 'point', id: point }, true)).toBe(hidden);
    expect(withHidden(hidden, { kind: 'point', id: 'missing' }, false)).toBe(hidden);
  });
});

describe('условие задачи перевешивает уборку чертежа', () => {
  it('точка, попавшая в поле задачи, рисуется, хотя помечена скрытой', () => {
    const { state, point } = drawing();
    const a = state.scene.points.find((candidate) => candidate.name === 'A')?.id ?? '';
    const hiddenFirst = run(state, hide(point, 'point'));
    expect(hiddenObjects(hiddenFirst).points.has(point)).toBe(true);

    const inTask = run(
      hiddenFirst,
      { type: 'set-active-slot', key: 'l1' },
      { type: 'pick-point', id: a },
      { type: 'pick-point', id: point },
    );
    expect(Object.values(inTask.slots).flat()).toContain(point);
    expect(hiddenObjects(inTask).points.has(point)).toBe(false);
    // И «Показать всё» больше нечего показывать: скрытого на чертеже не осталось.
    expect(hasHiddenObjects(inTask)).toBe(false);
  });

  it('скрыть такой объект нельзя, и действие объясняет почему', () => {
    const { state, point } = drawing();
    const a = state.scene.points.find((candidate) => candidate.name === 'A')?.id ?? '';
    const inTask = run(
      state,
      { type: 'set-active-slot', key: 'l1' },
      { type: 'pick-point', id: a },
      { type: 'pick-point', id: point },
    );
    const entry = visibilityAction(inTask, { kind: 'point', id: point });
    expect(entry?.disabled).toBe(true);
    expect(entry?.hint).toContain('условии задачи');
  });

  it('keeps a drawn segment visible when that segment supplied a task field', () => {
    const { state, segment } = drawing();
    const drawn = state.scene.segments.find((candidate) => candidate.id === segment);
    if (!drawn) throw new Error('The test segment is missing');
    const hiddenFirst = run(state, hide(segment, 'segment'));
    expect(hiddenObjects(hiddenFirst).segments.has(segment)).toBe(true);

    const inTask = run(
      hiddenFirst,
      { type: 'set-active-slot', key: 'l1' },
      { type: 'pick-segment', ids: [drawn.a, drawn.b] },
    );
    expect(hiddenObjects(inTask).segments.has(segment)).toBe(false);
    expect(visibilityAction(inTask, {
      kind: 'segment',
      id: segment,
      pointIds: [drawn.a, drawn.b],
    })?.disabled).toBe(false);
  });

  it('keeps point and line constructions visible when the linked statement names them', () => {
    const { state, point, segment } = drawing();
    const drawn = state.scene.segments.find((candidate) => candidate.id === segment);
    if (!drawn) throw new Error('The test segment is missing');
    const hidden = run(state, hide(point, 'point'), hide(segment, 'segment'));
    const linked: AppState = {
      ...hidden,
      statement: {
        mode: 'scene',
        edited: true,
        nodes: [
          { id: 'point-ref', kind: 'reference', reference: { kind: 'point', pointId: point } },
          { id: 'line-ref', kind: 'reference', reference: { kind: 'line', a: drawn.a, b: drawn.b } },
        ],
      },
    };

    expect(hiddenObjects(linked).points.has(point)).toBe(false);
    expect(hiddenObjects(linked).segments.has(segment)).toBe(false);
    expect(visibilityAction({ ...state, statement: linked.statement }, { kind: 'point', id: point })?.disabled)
      .toBe(true);
  });
});

describe('скрытие живёт в документе', () => {
  it('Ctrl+Z возвращает объект, а «Показать всё» возвращает все сразу', () => {
    const { state, point, segment } = drawing();
    const hiddenBoth = run(state, hide(point, 'point'), hide(segment, 'segment'));
    expect(hasHiddenObjects(hiddenBoth)).toBe(true);

    const undone = run(hiddenBoth, { type: 'undo' });
    expect(hiddenObjects(undone).segments.has(segment)).toBe(false);
    expect(hiddenObjects(undone).points.has(point)).toBe(true);

    const shown = run(hiddenBoth, { type: 'show-all-objects' });
    expect(hasHiddenObjects(shown)).toBe(false);
    expect(shown.scene.points.some((item) => item.hidden)).toBe(false);
    expect(run(shown, { type: 'undo' }).scene).toEqual(hiddenBoth.scene);
  });

  it('скрытие меняет чертёж, но не задачу: готовое решение остаётся', () => {
    const { state, point } = drawing();
    const solved = { ...state, solved: true, revealed: 2 };
    const after = run(solved, hide(point, 'point'));
    expect(after.solved).toBe(true);
    expect(after.revealed).toBe(2);
    // Документ при этом изменился: автосохранение обязано это заметить.
    expect(after.revision).toBe(solved.revision + 1);
  });

  it('undo and redo of visibility preserve the computed solution', () => {
    const { state, point } = drawing();
    const solved = { ...state, solved: true, revealed: 2, activeStepId: 'answer' };
    const hidden = run(solved, hide(point, 'point'));
    const undone = run(hidden, { type: 'undo' });
    expect(undone.solved).toBe(true);
    expect(undone.revealed).toBe(2);
    expect(undone.activeStepId).toBe('answer');

    const redone = run(undone, { type: 'redo' });
    expect(redone.solved).toBe(true);
    expect(redone.revealed).toBe(2);
    expect(redone.activeStepId).toBe('answer');
  });

  it('show all and its undo preserve the computed solution', () => {
    const { state, point, segment } = drawing();
    const hidden = run(state, hide(point, 'point'), hide(segment, 'segment'));
    const solved = { ...hidden, solved: true, revealed: 1, activeStepId: 'work' };
    const shown = run(solved, { type: 'show-all-objects' });
    expect(shown.solved).toBe(true);
    expect(run(shown, { type: 'undo' })).toMatchObject({
      solved: true,
      revealed: 1,
      activeStepId: 'work',
    });
  });

  it('a repeated or invalid visibility action does not create a revision', () => {
    const { state, point } = drawing();
    const once = run(state, hide(point, 'point'));
    expect(run(once, hide(point, 'point'))).toBe(once);
    const vertex = state.scene.points.find((candidate) => candidate.role === 'vertex');
    if (!vertex) throw new Error('The cube has no vertex');
    expect(run(state, hide(vertex.id, 'point'))).toBe(state);
  });

  it('template resizing preserves hidden auxiliary anchors and round solids', () => {
    const sphere = run(
      createInitialState(),
      { type: 'set-template', id: 'sphere' },
      { type: 'set-task-kind', kind: 'angle-lines' },
    );
    const body = sphere.scene.bodies[0];
    const centre = sphere.scene.points.find((point) => point.id === (body.kind === 'sphere' ? body.center : ''));
    if (!body || !centre) throw new Error('The sphere template is incomplete');
    const hidden = run(
      sphere,
      { type: 'set-body-color', id: body.id, color: 'violet' },
      { type: 'toggle-body-bold', id: body.id },
      hide(centre.id, 'point'),
      hide(body.id, 'body'),
    );
    const resized = run(hidden, { type: 'set-template-param', key: 'r', value: '4' });

    expect(resized.scene.points.find((point) => point.id === centre.id)?.hidden).toBe(true);
    expect(resized.scene.bodies.find((candidate) => candidate.id === body.id)).toMatchObject({
      color: 'violet',
      bold: true,
      hidden: true,
    });
  });
});

describe('слова у скрытия одни на инспектор, меню и каталог', () => {
  it('действие называет объект и переключается в обе стороны', () => {
    const { state, point } = drawing();
    const selection: SceneObjectSelection = { kind: 'point', id: point };
    expect(visibilityAction(state, selection)?.label).toBe('Скрыть точку');
    const after = run(state, hide(point, 'point'));
    const entry = visibilityAction(after, selection);
    expect(entry?.label).toBe('Показать точку');
    expect(entry?.active).toBe(true);
    expect(run(after, ...(entry?.effect.kind === 'dispatch' ? entry.effect.actions : [])).scene.points
      .find((candidate) => candidate.id === point)?.hidden).toBeUndefined();
  });

  it('у круглого тела действие зовётся его собственным словом', () => {
    const state = run(createInitialState(), { type: 'set-template', id: 'cylinder' });
    const body = state.scene.bodies[0];
    expect(visibilityAction(state, { kind: 'body', id: body.id })?.label).toBe('Скрыть цилиндр');
  });
});
