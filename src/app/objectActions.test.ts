import { describe, expect, it } from 'vitest';
import { vApprox } from '../math/vec3';
import { resolveScene } from '../model/resolveScene';
import { faceRefsForDisplay, pointName } from '../model/sceneNames';
import type { ScenePickHit } from '../scene/renderFigure';
import type { SceneObjectSelection } from './selection';
import type { ProjectionBase } from '../geometry/project';
import { sectionPartSegments } from './sectionConstructions';
import {
  describeSelection,
  figureBodyActions,
  objectActions,
  objectMenuActions,
  runObjectAction,
  sceneMenuActions,
  type ObjectAction,
  type ObjectActionContext,
} from './objectActions';
import { createInitialState, reducer, toDocumentState, type Action, type AppState } from './store';
import { facesOf, templateScene } from '../test/scenes';
import { run, objectContext } from '../test/storeHarness';

/** The face vertices in world coordinates — carried along by a ray hit. */
function cornersOf(state: AppState, ids: readonly string[]): [number, number, number][] {
  const resolved = resolveScene(state.scene);
  return ids.map((id) => {
    const position = resolved.byId.get(id)?.position;
    if (!position) throw new Error('the face vertex was not computed');
    return vApprox(position);
  });
}

/** A hit on the middle of the cube's first face. */
function faceHit(state: AppState): ScenePickHit {
  const face = facesOf(state)[0];
  const ids = faceRefsForDisplay(state.scene, face.ids);
  const corners = cornersOf(state, ids);
  const sum = corners.reduce((a, c) => [a[0] + c[0], a[1] + c[1], a[2] + c[2]] as [number, number, number]);
  return { kind: 'face', ids, corners, at: [sum[0] / 4, sum[1] / 4, sum[2] / 4] };
}

function ids(actions: readonly ObjectAction[]): string[] {
  return actions.map((action) => action.id);
}

function labels(actions: readonly ObjectAction[]): string[] {
  return actions.map((action) => action.label);
}

function actionOf(actions: readonly ObjectAction[], id: string): ObjectAction {
  const found = actions.find((action) => action.id === id);
  if (!found) throw new Error(`no action ${id}; the list holds ${ids(actions).join(', ')}`);
  return found;
}

/** Reduce an action to the store actions it performs. */
function effectActions(action: ObjectAction): readonly Action[] {
  if (action.effect.kind !== 'dispatch') throw new Error(`${action.id} is a command, not a store action`);
  return action.effect.actions;
}

function apply(state: AppState, action: ObjectAction): AppState {
  return run(state, ...effectActions(action));
}

/** Invoke an entry through the UI runner, including its transient repeat memory. */
function invoke(state: AppState, action: ObjectAction): AppState {
  let current = state;
  runObjectAction(
    action.effect,
    (next) => {
      current = reducer(current, next);
    },
    action.repeatable,
  );
  return current;
}

/** The cube's first face, in the traversal its labels are named by. */
function firstFace(state: AppState): SceneObjectSelection {
  const face = facesOf(state)[0];
  return { kind: 'face', ids: faceRefsForDisplay(state.scene, face.ids) };
}

function faceAt(state: AppState, index: number): SceneObjectSelection {
  const face = facesOf(state)[index];
  if (!face) throw new Error(`no face at index ${index}`);
  return { kind: 'face', ids: faceRefsForDisplay(state.scene, face.ids) };
}

/** A point's name as the interface writes it, for a label compared against one. */
function nameOf(state: AppState, id: string): string {
  return pointName(state.scene, id);
}

/** A topology edge of the cube, keyed the way the drawings key it. */
function edge(state: AppState): SceneObjectSelection {
  const face = facesOf(state)[0];
  const [a, b] = [face.ids[0], face.ids[1]];
  return { kind: 'edge', key: [a, b].sort().join('|'), pointIds: [a, b] };
}

function vertex(state: AppState, name: string): SceneObjectSelection {
  const point = state.scene.points.find((candidate) => candidate.name === name);
  if (!point) throw new Error(`no vertex named ${name}`);
  return { kind: 'point', id: point.id };
}

const cube = () => createInitialState();
/** Another kind of task: it also moves the waiting field to the first one. */
const taskAction = (kind: AppState['taskKind']): Action => ({ type: 'set-task-kind', kind });
/**
 * The scene holds one solid, and the field «какое тело» takes it by itself. To look at
 * that field unfilled it has to be freed — the way a teacher frees it with the list.
 */
const clearBody: Action = { type: 'set-slot-target', key: 'body', value: '' };
const solid = (id: 'cylinder' | 'cone' | 'sphere') => run(createInitialState(), { type: 'set-template', id });

const bodySelection = (state: AppState): SceneObjectSelection => ({
  kind: 'body',
  id: state.scene.bodies[0].id,
});

describe('actions over a point', () => {
  it('a vertex offers a segment and asks before it rebuilds the figure', () => {
    const state = cube();
    const actions = objectActions(objectContext(state), vertex(state, 'A'));
    // A template vertex is given by coordinates, so it can be dragged as well.
    expect(ids(actions)).toEqual([
      'start-segment',
      'move-point',
      'view-from-here',
      // A stands at the origin: the box of the origin and itself is nothing, and is not offered.
      'radius-vector',
      'project-xy',
      'project-yz',
      'project-zx',
      'project-x',
      'project-y',
      'project-z',
      'plane-through-xy',
      'plane-through-yz',
      'plane-through-zx',
      'ray-length-form',
      'triangle-lengths-form',
      'section-points',
      'section-pair',
      'section-parallel-line',
      'section-parallel-plane',
      'plane-points',
      'plane-pair',
      'plane-parallel-plane',
      'plane-perpendicular-line',
      'plane-bisector',
      'parallel-line',
      'project-along',
      'foot-plane',
      'foot-line',
      'reflect-point',
      'reflect-plane',
      'plane-projection',
      'triangle-centroid',
      'triangle-incentre',
      'triangle-circumcentre',
      'triangle-orthocentre',
      'bisector-foot',
      'polygon-points',
      'polyhedron-points',
      'coordinate-box-diagonal',
      'mark-angle',
      'mark-right-angle',
      'task-distance-point-plane',
      'remove-point',
    ]);
    const remove = actionOf(actions, 'remove-point');
    expect(remove.label).toBe('Удалить вершину');
    expect(remove.danger).toBe(true);
    // A vertex always asks: it changes the figure itself.
    expect(remove.confirm?.title).toBe('Удалить вершину A?');
    expect(remove.confirm?.consequence).toContain('перестроится');
  });

  it('a lone free point is deleted without a question: nothing goes with it', () => {
    const state = run(cube(), { type: 'add-derived-point', def: { kind: 'coords', x: '2', y: '2', z: '2' } });
    const point = state.scene.points[state.scene.points.length - 1];
    const actions = objectActions(objectContext(state), { kind: 'point', id: point.id });
    expect(ids(actions)).toEqual([
      'start-segment',
      'move-point',
      'hidden',
      'coordinate-box',
      'radius-vector',
      'project-xy',
      'project-yz',
      'project-zx',
      'project-x',
      'project-y',
      'project-z',
      'plane-through-xy',
      'plane-through-yz',
      'plane-through-zx',
      'ray-length-form',
      'triangle-lengths-form',
      'section-points',
      'section-pair',
      'section-parallel-line',
      'section-parallel-plane',
      'plane-points',
      'plane-pair',
      'plane-parallel-plane',
      'plane-perpendicular-line',
      'plane-bisector',
      'parallel-line',
      'project-along',
      'foot-plane',
      'foot-line',
      'reflect-point',
      'reflect-plane',
      'plane-projection',
      'triangle-centroid',
      'triangle-incentre',
      'triangle-circumcentre',
      'triangle-orthocentre',
      'bisector-foot',
      'polygon-points',
      'polyhedron-points',
      'coordinate-box-diagonal',
      'mark-angle',
      'mark-right-angle',
      'task-distance-point-plane',
      'remove-point',
    ]);
    expect(actionOf(actions, 'remove-point').label).toBe('Удалить точку');
    expect(actionOf(actions, 'remove-point').confirm).toBeUndefined();
  });

  it('a point that carries a construction names the loss before deleting', () => {
    const state = solid('cylinder');
    const centre = state.scene.points.find((point) => point.name === 'O');
    if (!centre) throw new Error('a cylinder must have a base centre');
    const remove = actionOf(objectActions(objectContext(state), { kind: 'point', id: centre.id }), 'remove-point');
    expect(remove.confirm?.consequence).toContain('цилиндр');
  });

  it('a point on a sphere offers its antipode and can take it back', () => {
    const start = solid('sphere');
    const sphereId = start.scene.bodies[0].id;
    const state = run(start, {
      type: 'add-derived-point',
      def: { kind: 'on-body', bodyId: sphereId, surface: 'sphere', chart: 'positive', u: '0', v: '0' },
    });
    const pole = state.scene.points[state.scene.points.length - 1];
    const selection: SceneObjectSelection = { kind: 'point', id: pole.id };
    const add = actionOf(objectActions(objectContext(state), selection), 'antipode');
    expect(add.label).toBe('Добавить диаметрально противоположную');
    expect(add.active).toBeFalsy();

    const after = apply(state, add);
    const remove = actionOf(objectActions(objectContext(after), selection), 'antipode');
    expect(remove.active).toBe(true);
    expect(remove.label).toMatch(/^Убрать диаметрально противоположную \(/);
  });

  it('the menu drops the move entry once the move tool is already on', () => {
    const built = run(cube(), { type: 'add-derived-point', def: { kind: 'coords', x: '2', y: '2', z: '2' } });
    const point = built.scene.points[built.scene.points.length - 1];
    const selection: SceneObjectSelection = { kind: 'point', id: point.id };
    expect(ids(objectMenuActions(objectContext(built), selection))).toContain('move-point');

    const moving = run(built, { type: 'set-mode', mode: 'move' });
    const move = actionOf(objectActions(objectContext(moving), selection), 'move-point');
    expect(move.menu).toBe(false);
    expect(ids(objectMenuActions(objectContext(moving), selection))).not.toContain('move-point');
  });
});

describe('actions over lines', () => {
  it('an edge offers its midpoint, its continuation and its thickness, and cannot be deleted', () => {
    const state = cube();
    const selection = edge(state);
    const actions = objectActions(objectContext(state), selection);
    expect(ids(actions)).toEqual([
      'midpoint',
      'extend',
      'bold',
      // An edge of the cube is parallel to an axis: no box, no rectangle, no entry.
      'ray-length-form',
      'ray-length-source-form',
      'triangle-lengths-form',
      'section-pair',
      'section-line-parallel',
      'section-pair-skew',
      'plane-pair',
      'plane-perpendicular-line',
      'intersect-lines',
      'parallel-line',
      'project-along',
      'segment-along',
      'foot-line',
      'line-plane-point',
      'common-perpendicular',
      'vector-sum',
      'vector-difference',
      'dihedral-angle',
      'mark-angle',
      'mark-right-angle',
      'mark-equal',
      'mark-parallel',
      'task-angle-lines',
    ]);
    expect(actions.some((action) => action.danger)).toBe(false);
    // The menu carries the constructions a lesson is built from, with an ellipsis: pressed,
    // each asks for the object it is missing instead of building at once. The angle question
    // and the projection of a point on a line are in the inspector's group and not here — see
    // `ENTRIES`.
    expect(labels(objectMenuActions(objectContext(state), selection))).toEqual([
      'В условие: Первая прямая (0/2)',
      'В условие: Вторая прямая (0/2)',
      'Добавить середину',
      'Продолжить прямую',
      'Сделать ребро жирным',
      'Построить сечение через эту прямую и точку…',
      'Построить сечение через эту прямую параллельно другой прямой…',
      'Построить пару параллельных сечений через эту и скрещивающуюся с ней прямую…',
      'Построить точку пересечения с другой прямой…',
      'Провести через точку прямую, параллельную этой…',
      'Спроектировать отрезок на плоскость вдоль прямой…',
      'Построить отрезок между этой и другой прямой параллельно прямой…',
      'Свойства…',
    ]);
  });

  /**
   * The design decision this feature carries out (D-030): an edge is not a construction
   * and never becomes one, but everything a line's *presentation* can say, it can say
   * about an edge too. So the two lists are compared with each other rather than with a
   * list written out here — an action added to one kind of line and forgotten on the
   * other is exactly what this catches.
   */
  it('offers a drawn segment and an edge the same line actions, each under its own noun', () => {
    const start = cube();
    const [a, , c] = start.scene.points;
    const state = run(start, { type: 'add-segment', a: a.id, b: c.id });
    const drawn: SceneObjectSelection = {
      kind: 'segment',
      id: state.scene.segments[state.scene.segments.length - 1].id,
      pointIds: [a.id, c.id],
    };
    const line = edge(state);
    // Hiding and deleting belong to a construction alone (D-055); everything else is the
    // line's own presentation and belongs to both. The rectangle on a diagonal is offered by the
    // diagonal alone: the edge is parallel to an axis and spans no figure.
    const own = (selection: SceneObjectSelection): string[] =>
      ids(objectActions(objectContext(state), selection)).filter(
        (id) => id !== 'hidden' && id !== 'remove-segment' && id !== 'coordinate-box-diagonal',
      );
    expect(own(line)).toEqual(own(drawn));
    expect(ids(objectActions(objectContext(state), line))).not.toContain('coordinate-box-diagonal');
    expect(actionOf(objectActions(objectContext(state), drawn), 'coordinate-box-diagonal').label).toBe(
      'Достроить прямоугольник с диагональю AC',
    );

    expect(actionOf(objectActions(objectContext(state), line), 'bold').label).toBe('Сделать ребро жирным');
    expect(actionOf(objectActions(objectContext(state), drawn), 'bold').label).toBe('Сделать отрезок жирным');

    // Continued, both are «прямая» — and the thickness entry above them says so too.
    const both = run(
      state,
      ...effectActions(actionOf(objectActions(objectContext(state), line), 'extend')),
      ...effectActions(actionOf(objectActions(objectContext(state), drawn), 'extend')),
    );
    for (const selection of [line, drawn]) {
      const extended = objectActions(objectContext(both), selection);
      expect(actionOf(extended, 'extend').label).toBe('Убрать продолжение');
      expect(actionOf(extended, 'extend').active).toBe(true);
      expect(actionOf(extended, 'bold').label).toBe('Сделать прямую жирной');
      expect(describeSelection(both.scene, facesOf(both), selection)).toMatch(/^Прямая /);
    }
  });

  it('continues an edge and takes the continuation back with the same entry', () => {
    const state = cube();
    const selection = edge(state);
    const key = selection.kind === 'edge' ? selection.key : '';
    const extend = actionOf(objectActions(objectContext(state), selection), 'extend');
    expect(extend.label).toBe('Продолжить прямую');
    expect(extend.active).toBe(false);
    expect(extend.menu).toBe(true);
    expect(extend.hint).toMatch(/штриховой линией за оба конца/i);

    const extended = apply(state, extend);
    expect(extended.scene.edgeStyles.find((style) => style.key === key)?.extend).toBe(true);
    const back = actionOf(objectActions(objectContext(extended), selection), 'extend');
    expect(back.label).toBe('Убрать продолжение');
    expect(apply(extended, back).scene.edgeStyles.find((style) => style.key === key)?.extend).toBeUndefined();
  });

  /**
   * An edge stores the end its arrow stands on, because the key is sorted by id and says
   * nothing about direction. Reversing it therefore moves the arrow to the other end, and
   * renames the object as it does — this is the other vector.
   */
  it('turns an edge into a vector and reverses it', () => {
    const state = cube();
    const selection = edge(state);
    const [first, second] = selection.kind === 'edge' ? selection.pointIds : ['', ''];
    const key = selection.kind === 'edge' ? selection.key : '';
    expect(ids(objectActions(objectContext(state), selection))).not.toContain('reverse-segment');

    const vector = run(state, { type: 'set-edge-arrow', key, to: second });
    const named = describeSelection(vector.scene, facesOf(vector), selection);
    expect(named).toMatch(/^Вектор /);
    const reverse = actionOf(objectActions(objectContext(vector), selection), 'reverse-segment');
    // The label offers the arrow the edge would have *after* the press, so it names the
    // ends the other way round from the arrow it carries now.
    expect(reverse.label).toBe(`Обратить вектор: ${nameOf(vector, second)} → ${nameOf(vector, first)}`);

    const back = apply(vector, reverse);
    expect(back.scene.edgeStyles.find((style) => style.key === key)?.arrowTo).toBe(first);
    expect(describeSelection(back.scene, facesOf(back), selection)).not.toBe(named);

    // A vector ends at its arrowhead: continuing it takes the arrow off rather than
    // drawing past it, and the entry says so before it is pressed.
    const extend = actionOf(objectActions(objectContext(vector), selection), 'extend');
    expect(extend.hint).toMatch(/Стрелка при этом снимется/);
    const continued = apply(vector, extend);
    const style = continued.scene.edgeStyles.find((candidate) => candidate.key === key);
    expect(style?.arrowTo).toBeUndefined();
    expect(style?.extend).toBe(true);
  });

  it('the edge thickness entry says what the next press will do', () => {
    const state = cube();
    const selection = edge(state);
    const raise = actionOf(objectActions(objectContext(state), selection), 'bold');
    expect(raise.label).toBe('Сделать ребро жирным');
    expect(raise.active).toBe(false);

    const bold = apply(state, raise);
    const back = actionOf(objectActions(objectContext(bold), selection), 'bold');
    expect(back.label).toBe('Обычная толщина ребра');
    expect(back.active).toBe(true);
    expect(apply(bold, back).scene.edgeStyles.some((style) => style.bold)).toBe(false);
  });

  it('the midpoint is built and taken back by the same entry', () => {
    const state = cube();
    const selection = edge(state);
    const add = actionOf(objectActions(objectContext(state), selection), 'midpoint');
    expect(add.label).toBe('Добавить середину');
    expect(add.active).toBe(false);

    const built = apply(state, add);
    expect(built.scene.points.some((point) => point.def.kind === 'midpoint')).toBe(true);
    const remove = actionOf(objectActions(objectContext(built), selection), 'midpoint');
    expect(remove.active).toBe(true);
    expect(remove.label).toMatch(/^Убрать середину \(.+\)$/);
    expect(apply(built, remove).scene.points.some((point) => point.def.kind === 'midpoint')).toBe(false);
  });

  it('a stranger standing in the middle is named, not deleted', () => {
    const start = cube();
    const selection = edge(start);
    const [a, b] = selection.kind === 'edge' ? selection.pointIds : ['', ''];
    // The same point by position, but given as the ratio 1:1 — a different definition.
    const state = run(start, { type: 'add-derived-point', def: { kind: 'ratio', a, b, m: '1', n: '1' } });
    const midpoint = actionOf(objectActions(objectContext(state), selection), 'midpoint');
    expect(midpoint.disabled).toBe(true);
    expect(midpoint.label).toBe('Добавить середину');
    expect(midpoint.hint).toMatch(/^Здесь уже стоит точка .+\.$/);
  });

  it('a drawn segment adds a deletion, and a vector adds a reversal', () => {
    const start = cube();
    // A face diagonal, not an edge: a polyhedron edge is never drawn as a construction.
    const [a, , b] = start.scene.points;
    const state = run(start, { type: 'add-segment', a: a.id, b: b.id });
    const segment = state.scene.segments[state.scene.segments.length - 1];
    const selection: SceneObjectSelection = { kind: 'segment', id: segment.id, pointIds: [a.id, b.id] };
    expect(ids(objectActions(objectContext(state), selection))).toEqual([
      'midpoint',
      'extend',
      'bold',
      'hidden',
      'coordinate-box-diagonal',
      'ray-length-form',
      'ray-length-source-form',
      'triangle-lengths-form',
      'section-pair',
      'section-line-parallel',
      'section-pair-skew',
      'plane-pair',
      'plane-perpendicular-line',
      'intersect-lines',
      'parallel-line',
      'project-along',
      'segment-along',
      'foot-line',
      'line-plane-point',
      'common-perpendicular',
      'vector-sum',
      'vector-difference',
      'dihedral-angle',
      'mark-angle',
      'mark-right-angle',
      'mark-equal',
      'mark-parallel',
      'task-angle-lines',
      'remove-segment',
    ]);
    expect(actionOf(objectActions(objectContext(state), selection), 'bold').label).toBe('Сделать отрезок жирным');

    const arrowed = run(state, { type: 'toggle-segment-arrow', id: segment.id });
    const actions = objectActions(objectContext(arrowed), selection);
    expect(ids(actions)).toEqual([
      'midpoint',
      'reverse-segment',
      'extend',
      'bold',
      'hidden',
      'coordinate-box-diagonal',
      'ray-length-form',
      'ray-length-source-form',
      'triangle-lengths-form',
      'section-pair',
      'section-line-parallel',
      'section-pair-skew',
      'plane-pair',
      'plane-perpendicular-line',
      'intersect-lines',
      'parallel-line',
      'project-along',
      'segment-along',
      'foot-line',
      'line-plane-point',
      'common-perpendicular',
      'vector-sum',
      'vector-difference',
      'dihedral-angle',
      'mark-angle',
      'mark-right-angle',
      'mark-equal',
      'mark-parallel',
      'task-angle-lines',
      'remove-segment',
    ]);
    expect(actionOf(actions, 'reverse-segment').label).toBe(`Обратить вектор: ${b.name} → ${a.name}`);
  });
});

describe('actions over a face', () => {
  it('the actions of a cube face, in the order the inspector shows them', () => {
    const state = cube();
    // No tool switch among them: turning «Поставить точку» on says nothing about this
    // face. What the face itself offers is what stands here.
    expect(ids(objectActions(objectContext(state), firstFace(state)))).toEqual([
      'face-center',
      'face-incircle',
      'face-circumcircle',
      'face-spot',
      'inscribe-cylinder',
      'circumscribe-cylinder',
      'view-from-here',
      'triangle-lengths-form',
      'section-parallel-plane',
      'plane-parallel-plane',
      'foot-plane',
      'reflect-plane',
      'plane-projection',
      'line-plane-point',
      'surface-route-form',
      'plane-plane-line',
      'task-distance-point-plane',
      'compare-areas',
    ]);
  });

  it('an existing circle turns “construct” into “remove”', () => {
    const state = cube();
    const selection = firstFace(state);
    const build = actionOf(objectActions(objectContext(state), selection), 'face-incircle');
    expect(build.label).toBe('Построить вписанную окружность');
    expect(build.active).toBeFalsy();

    const after = apply(state, build);
    const remove = actionOf(objectActions(objectContext(after), selection), 'face-incircle');
    expect(remove.label).toBe('Убрать вписанную окружность');
    expect(remove.active).toBe(true);
    expect(apply(after, remove).scene.circles).toHaveLength(0);
  });

  it('the face centre names the point it built and leaves a stranger alone', () => {
    const state = cube();
    const selection = firstFace(state);
    const add = actionOf(objectActions(objectContext(state), selection), 'face-center');
    expect(add.hint).toBe('пересечение диагоналей');

    const after = apply(state, add);
    const remove = actionOf(objectActions(objectContext(after), selection), 'face-center');
    expect(remove.label).toMatch(/^Убрать центр грани \(.+\)$/);
  });

  it('a face menu is its menu-marked actions plus the door to the inspector', () => {
    const state = cube();
    expect(ids(objectMenuActions(objectContext(state), firstFace(state)))).toEqual([
      'face-center',
      'face-incircle',
      'face-circumcircle',
      'view-from-here',
      'properties',
    ]);
  });
});

describe('actions over a circle', () => {
  it('a circle hands over its centre and can be deleted', () => {
    const start = cube();
    const face = firstFace(start);
    const state = apply(start, actionOf(objectActions(objectContext(start), face), 'face-incircle'));
    const selection: SceneObjectSelection = { kind: 'circle', id: state.scene.circles[0].id };
    const actions = objectActions(objectContext(state), selection);
    expect(ids(actions)).toEqual([
      'circle-centre',
      'circle-contacts',
      'circle-radii',
      'circle-point',
      'bold',
      'hidden',
      'intersect-circle',
      'compare-areas',
      'remove-circle',
    ]);
    // The centre arrived with the circle, so the entry offers to remove it right away.
    expect(actionOf(actions, 'circle-centre').active).toBe(true);
    expect(actionOf(actions, 'remove-circle').danger).toBe(true);
  });

  it('the thickness of a circle is an action, in its own gender', () => {
    const start = cube();
    const face = firstFace(start);
    const state = apply(start, actionOf(objectActions(objectContext(start), face), 'face-incircle'));
    const selection: SceneObjectSelection = { kind: 'circle', id: state.scene.circles[0].id };
    const raise = actionOf(objectActions(objectContext(state), selection), 'bold');
    expect(raise.label).toBe('Сделать окружность жирной');
    expect(raise.menu).toBe(true);

    const bold = apply(state, raise);
    expect(bold.scene.circles[0].bold).toBe(true);
    const back = actionOf(objectActions(objectContext(bold), selection), 'bold');
    expect(back.label).toBe('Обычная толщина окружности');
    expect(back.active).toBe(true);
    expect(apply(bold, back).scene.circles[0].bold).toBeFalsy();
  });
});

describe('actions over a round solid', () => {
  it('a cylinder has an axis, both sections, base points and a deletion', () => {
    const state = solid('cylinder');
    expect(ids(objectActions(objectContext(state), bodySelection(state)))).toEqual([
      'body-axis',
      'axial-section',
      'transverse-section',
      'pour-liquid',
      'rim',
      'rim-opposite',
      'inscribe-sphere',
      'circumscribe-sphere',
      'inscribe-cone',
      'bold',
      'hidden',
      'tangent-plane-at',
      'remove-body',
    ]);
  });

  it('a sphere has neither axis nor sections: no single axis is singled out', () => {
    const state = solid('sphere');
    expect(ids(objectActions(objectContext(state), bodySelection(state)))).toEqual([
      'north',
      'south',
      'equator',
      'bold',
      'hidden',
      'tangent-plane-at',
      'remove-body',
    ]);
  });

  it('the thickness of a solid is an action, named by the solid itself', () => {
    const state = solid('cylinder');
    const selection = bodySelection(state);
    const raise = actionOf(objectActions(objectContext(state), selection), 'bold');
    expect(raise.label).toBe('Сделать цилиндр жирным');

    const bold = apply(state, raise);
    expect(bold.scene.bodies[0].bold).toBe(true);
    expect(actionOf(objectActions(objectContext(bold), selection), 'bold').label).toBe('Обычная толщина цилиндра');

    const sphere = solid('sphere');
    expect(actionOf(objectActions(objectContext(sphere), bodySelection(sphere)), 'bold').label).toBe('Сделать шар жирным');
  });

  it('a drawn axis turns “draw” into “remove”', () => {
    const state = solid('cone');
    const selection = bodySelection(state);
    const draw = actionOf(objectActions(objectContext(state), selection), 'body-axis');
    expect(draw.label).toMatch(/^Провести ось /);

    const after = apply(state, draw);
    expect(actionOf(objectActions(objectContext(after), selection), 'body-axis').label).toBe('Убрать ось');
  });

  it('deleting a solid names what disappears together with it', () => {
    const start = solid('cylinder');
    const selection = bodySelection(start);
    const state = apply(start, actionOf(objectActions(objectContext(start), selection), 'rim'));
    expect(state.scene.points.at(-1)?.def).toMatchObject({ kind: 'rim-angle', angle: '0' });
    const remove = actionOf(objectActions(objectContext(state), selection), 'remove-body');
    expect(remove.confirm?.title).toBe('Удалить цилиндр?');
    expect(remove.confirm?.consequence).toContain('Вместе с ним исчезнет');
  });

  it('a solid menu carries the two cuts that draw, beside the axis', () => {
    // Both section entries build an object of the drawing now, so both belong in the
    // menu. The entry that used to replace the task statement — and therefore stayed in
    // the inspector — no longer exists: the task is stated from the object instead.
    const state = solid('cylinder');
    expect(ids(objectMenuActions(objectContext(state), bodySelection(state)))).toEqual([
      'body-axis',
      'axial-section',
      'transverse-section',
      'pour-liquid',
      'inscribe-sphere',
      'circumscribe-sphere',
      'inscribe-cone',
      'bold',
      'hidden',
      'properties',
      'remove-body',
    ]);
  });
});

describe('the heading names the object', () => {
  it('names a vertex, a face, a segment, an edge, a circle and a solid', () => {
    const start = cube();
    const faces = facesOf(start);
    const [a, , b] = start.scene.points;
    const withSegment = run(start, { type: 'add-segment', a: a.id, b: b.id });
    const state = apply(withSegment, actionOf(objectActions(objectContext(withSegment), firstFace(withSegment)), 'face-incircle'));
    const say = (selection: SceneObjectSelection) => describeSelection(state.scene, facesOf(state), selection);

    expect(say(vertex(state, 'A'))).toBe('Вершина A');
    expect(say(firstFace(state))).toMatch(/^Грань [A-Z0-9]{4}$/);
    expect(say({ kind: 'segment', id: state.scene.segments[0].id, pointIds: [a.id, b.id] })).toBe(`Отрезок ${a.name}${b.name}`);
    expect(
      say({
        kind: 'edge',
        key: [faces[0].ids[0], faces[0].ids[1]].sort().join('|'),
        pointIds: [faces[0].ids[0], faces[0].ids[1]],
      }),
    ).toMatch(/^Ребро [A-Z0-9]{2}$/);
    expect(say({ kind: 'circle', id: state.scene.circles[0].id })).toMatch(/^Вписанная окружность грани /);

    const sphere = solid('sphere');
    expect(describeSelection(sphere.scene, facesOf(sphere), bodySelection(sphere))).toBe('Шар');
  });

  it('an object that is gone gets no name', () => {
    const state = cube();
    expect(describeSelection(state.scene, facesOf(state), { kind: 'point', id: 'нет такой' })).toBeNull();
  });
});

describe('repeating the last construction', () => {
  it('marks constructive add sides explicitly and never marks their removal side', () => {
    const state = cube();
    const line = edge(state);
    const midpoint = actionOf(objectActions(objectContext(state), line), 'midpoint');
    expect(midpoint.repeatable).toEqual({ kind: 'midpoint', label: 'середину' });
    expect(actionOf(objectActions(objectContext(state), line), 'bold').repeatable).toBeUndefined();

    const built = invoke(state, midpoint);
    const removal = actionOf(objectActions(objectContext(built), line), 'midpoint');
    expect(removal.active).toBe(true);
    expect(removal.repeatable).toBeUndefined();

    const faceActions = objectActions(objectContext(state), firstFace(state));
    expect(actionOf(faceActions, 'face-center').repeatable?.kind).toBe('face-center');
    expect(actionOf(faceActions, 'face-incircle').repeatable?.kind).toBe('face-incircle');
    expect(actionOf(faceActions, 'face-circumcircle').repeatable?.kind).toBe('face-circumcircle');
    expect(actionOf(faceActions, 'face-spot').repeatable?.kind).toBe('face-point');

    const cylinder = solid('cylinder');
    const bodyActions = objectActions(objectContext(cylinder), bodySelection(cylinder));
    expect(actionOf(bodyActions, 'body-axis').repeatable?.kind).toBe('body-axis');
    expect(actionOf(bodyActions, 'axial-section').repeatable?.kind).toBe('axial-section');
    expect(actionOf(bodyActions, 'transverse-section').repeatable?.kind).toBe('transverse-section');
    expect(actionOf(bodyActions, 'rim').repeatable?.kind).toBe('body-rim');
    expect(actionOf(bodyActions, 'rim-opposite').repeatable?.kind).toBe('body-rim-opposite');
  });

  it('remembers only an invoked constructive add side', () => {
    const state = cube();
    const line = edge(state);
    const styled = invoke(state, actionOf(objectActions(objectContext(state), line), 'bold'));
    expect(styled.lastConstruction).toBeNull();

    const built = invoke(styled, actionOf(objectActions(objectContext(styled), line), 'midpoint'));
    expect(built.lastConstruction).toBe('midpoint');

    const removed = invoke(built, actionOf(objectActions(objectContext(built), line), 'midpoint'));
    expect(removed.lastConstruction).toBe('midpoint');
  });

  it('puts a compatible repeat first and executes the ordinary effect for the current target', () => {
    const start = cube();
    const first = faceAt(start, 0);
    const remembered = invoke(start, actionOf(objectActions(objectContext(start), first), 'face-center'));
    const second = faceAt(remembered, 1);
    const menu = objectMenuActions(objectContext(remembered), second);

    expect(menu[0].id).toBe('repeat-face-center');
    expect(menu[0].label).toBe('Повторить: центр грани');
    expect(menu[0].separatorAfter).toBe(true);
    expect(menu[0].effect).toEqual(actionOf(objectActions(objectContext(remembered), second), 'face-center').effect);

    const repeated = invoke(remembered, menu[0]);
    const expectedRefs = second.kind === 'face' ? [...second.ids].sort() : [];
    const centres = repeated.scene.points.filter((point) => point.def.kind === 'face-center');
    expect(centres).toHaveLength(2);
    expect(
      centres.some((point) => point.def.kind === 'face-center' && [...point.def.refs].sort().join('|') === expectedRefs.join('|')),
    ).toBe(true);
    expect(repeated.history.past).toHaveLength(2);
  });

  it('offers no repeat on an incompatible target or where add is disabled or already built', () => {
    const remembered = run(cube(), { type: 'remember-construction', kind: 'face-center' });
    expect(ids(objectMenuActions(objectContext(remembered), edge(remembered)))).not.toContain('repeat-face-center');

    const first = firstFace(remembered);
    const built = apply(remembered, actionOf(objectActions(objectContext(remembered), first), 'face-center'));
    expect(ids(objectMenuActions(objectContext(built), first))).not.toContain('repeat-face-center');

    const line = edge(built);
    if (line.kind !== 'edge') throw new Error('expected an edge');
    const occupied = run(
      built,
      { type: 'remember-construction', kind: 'midpoint' },
      {
        type: 'add-derived-point',
        def: { kind: 'ratio', a: line.pointIds[0], b: line.pointIds[1], m: '1', n: '1' },
      },
    );
    expect(actionOf(objectActions(objectContext(occupied), line), 'midpoint').disabled).toBe(true);
    expect(ids(objectMenuActions(objectContext(occupied), line))).not.toContain('repeat-midpoint');
  });

  it('is transient across persistence and resets only when another document is applied', () => {
    const initial = cube();
    const remembered = run(initial, { type: 'remember-construction', kind: 'midpoint' });
    expect(remembered.revision).toBe(initial.revision);
    expect(remembered.history).toBe(initial.history);
    expect(toDocumentState(remembered)).not.toHaveProperty('lastConstruction');
    expect(reducer(remembered, { type: 'undo' }).lastConstruction).toBe('midpoint');

    const other = toDocumentState(createInitialState());
    const opened = reducer(remembered, { type: 'apply-document', document: other });
    expect(opened.lastConstruction).toBeNull();

    const saved = reducer(remembered, {
      type: 'apply-saved',
      document: { ...toDocumentState(remembered), revision: remembered.revision },
      base: remembered.revision,
      sourceDocumentId: remembered.documentId,
    });
    expect(saved.lastConstruction).toBe('midpoint');
  });
});

describe('the background menu', () => {
  const scene = (state: AppState, patch: Partial<Parameters<typeof sceneMenuActions>[0]> = {}) =>
    sceneMenuActions({
      state,
      source: 'scene',
      foldAvailable: true,
      folded: false,
      ...patch,
    });

  it('offers undo, fit, isometry and unfolding', () => {
    const state = run(cube(), { type: 'add-derived-point', def: { kind: 'coords', x: '2', y: '2', z: '2' } });
    const actions = scene(state);
    expect(ids(actions)).toEqual(['undo', 'fit-view', 'iso-view', 'toggle-fold']);
    expect(actionOf(actions, 'undo').disabled).toBe(false);
    expect(actionOf(actions, 'toggle-fold').label).toBe('Разложить');
    expect(labels(scene(state, { folded: true }))).toContain('Сложить');
  });

  it('with nothing to undo the entry is shown but disabled', () => {
    expect(actionOf(scene(cube()), 'undo').disabled).toBe(true);
  });

  it('a figure with no net has nothing to unfold', () => {
    expect(ids(scene(cube(), { foldAvailable: false }))).toEqual(['undo', 'fit-view', 'iso-view']);
  });

  it('a flat drawing fits itself', () => {
    expect(labels(scene(cube(), { source: 'net' }))).toEqual(['Вписать развёртку']);
    expect(labels(scene(cube(), { source: 'projection' }))).toEqual(['Вписать чертёж']);
  });
});

describe('the order of menu entries', () => {
  it('destructive entries come last, “Properties…” last among the ordinary ones', () => {
    const state = cube();
    const actions = objectMenuActions(objectContext(state), vertex(state, 'A'));
    expect(labels(actions)).toEqual([
      'В условие: Первая прямая (0/2)',
      'В условие: Вторая прямая (0/2)',
      'Начать отрезок отсюда',
      'Перенести точку',
      // Everything about this vertex alone stands together; what it does with a second
      // object follows, and the removals close the list.
      'Смотреть из этой вершины',
      'Построить сечение по трём точкам…',
      'Построить сечение через эту точку и прямую…',
      'Построить сечение через эту точку параллельно прямой…',
      'Построить сечение через эту точку параллельно плоскости…',
      'Построить многоугольник…',
      'Построить многогранник на точках…',
      'Свойства…',
      'Удалить вершину',
    ]);
    const danger = actions.findIndex((action) => action.danger);
    expect(actions.slice(danger).every((action) => action.danger)).toBe(true);
  });

  it('labels and order in the menu come from the inspector list', () => {
    const state = cube();
    const selection = firstFace(state);
    const inspector = objectActions(objectContext(state), selection);
    // «Свойства…» is the door into the inspector, and the statement entries are the menu's
    // own: everything else in the menu is the inspector's list, word for word.
    const menu = objectMenuActions(objectContext(state), selection).filter(
      (action) => action.id !== 'properties' && !action.id.startsWith('statement-'),
    );
    expect(menu).toEqual(inspector.filter((action) => action.menu));
  });
});

describe('“Place point here”', () => {
  it('appears only where the click point is known, and stands last among the ordinary entries', () => {
    const state = cube();
    const selection = firstFace(state);
    // The inspector has no click point: it never sees the entry at all.
    expect(ids(objectActions(objectContext(state), selection))).not.toContain('place-point-here');
    expect(ids(objectMenuActions(objectContext(state), selection))).not.toContain('place-point-here');

    const menu = objectMenuActions(objectContext(state, faceHit(state)), selection);
    expect(ids(menu)).toEqual(['face-center', 'face-incircle', 'face-circumcircle', 'place-point-here', 'view-from-here', 'properties']);
    expect(actionOf(menu, 'place-point-here').label).toBe('Поставить точку здесь');
  });

  it('places the point without touching the tool', () => {
    const state = cube();
    const here = actionOf(objectMenuActions(objectContext(state, faceHit(state)), firstFace(state)), 'place-point-here');
    // One store action, and none of them is a tool switch: the teacher stays in «Выбрать».
    expect(effectActions(here)).toHaveLength(1);
    expect(effectActions(here)[0].type).toBe('place-point-at');

    const after = apply(state, here);
    expect(after.mode).toBe(state.mode);
    expect(after.scene.points.filter((point) => point.role === 'aux')).toHaveLength(1);
  });

  it('a line and a solid get the same entry, a point and a circle do not', () => {
    const state = cube();
    const line = edge(state);
    const [a, b] = line.kind === 'edge' ? line.pointIds : ['', ''];
    const [from, to] = cornersOf(state, [a, b]);
    const lineHit: ScenePickHit = {
      kind: 'line',
      pointIds: [a, b],
      at: [(from[0] + to[0]) / 2, (from[1] + to[1]) / 2, (from[2] + to[2]) / 2],
    };
    expect(ids(objectMenuActions(objectContext(state, lineHit), line))).toEqual([
      'statement-l1',
      'statement-l2',
      'midpoint',
      'extend',
      'bold',
      'place-point-here',
      'section-pair',
      'section-line-parallel',
      'section-pair-skew',
      'intersect-lines',
      'parallel-line',
      'project-along',
      'segment-along',
      'properties',
    ]);

    const ball = solid('sphere');
    const bodyHit: ScenePickHit = { kind: 'body', id: ball.scene.bodies[0].id, at: [0, 0, 3] };
    expect(ids(objectMenuActions(objectContext(ball, bodyHit), bodySelection(ball)))).toContain('place-point-here');

    // A vertex is its own place: there is nothing to put a point on.
    expect(ids(objectMenuActions(objectContext(state, faceHit(state)), vertex(state, 'A')))).not.toContain('place-point-here');
  });

  it('a place on another object is not offered here', () => {
    const state = cube();
    const faces = facesOf(state);
    const other: SceneObjectSelection = { kind: 'face', ids: faceRefsForDisplay(state.scene, faces[1].ids) };
    expect(ids(objectMenuActions(objectContext(state, faceHit(state)), other))).not.toContain('place-point-here');
  });
});

describe('“Into the statement” — the problem fields from the menu', () => {
  /** The statement entries of this object's menu, by field key. */
  function offered(state: AppState, selection: SceneObjectSelection): string[] {
    return ids(objectMenuActions(objectContext(state), selection)).filter((id) => id.startsWith('statement-'));
  }

  it('a vertex is offered every field of points, and no field of a solid', () => {
    const lines = cube();
    expect(offered(lines, vertex(lines, 'A'))).toEqual(['statement-l1', 'statement-l2']);

    // A plane field is gathered from three points, and a vertex is one of them.
    const planes = run(cube(), taskAction('angle-line-plane'));
    expect(offered(planes, vertex(planes, 'A'))).toEqual(['statement-line', 'statement-plane']);

    const volume = run(solid('cylinder'), taskAction('solid-volume'), clearBody);
    const centre = volume.scene.points[0];
    expect(offered(volume, { kind: 'point', id: centre.id })).toEqual([]);
  });

  it('a face is offered a plane and nothing else', () => {
    const planes = run(cube(), taskAction('angle-planes'));
    expect(offered(planes, firstFace(planes))).toEqual(['statement-plane1', 'statement-plane2']);

    // The triangle-vertices field waits for three points too, but not for a face.
    const triangle = run(cube(), taskAction('triangle-area'));
    expect(offered(triangle, firstFace(triangle))).toEqual([]);
    expect(offered(cube(), firstFace(cube()))).toEqual([]);
  });

  it('a line fills a field of two points, and is not offered a field of one', () => {
    const lines = cube();
    expect(offered(lines, edge(lines))).toEqual(['statement-l1', 'statement-l2']);

    const distance = run(cube(), taskAction('distance-point-line'));
    expect(offered(distance, edge(distance))).toEqual(['statement-line']);
  });

  it('a solid is offered only a field of solids', () => {
    const volume = run(solid('cylinder'), taskAction('solid-volume'), clearBody);
    expect(offered(volume, bodySelection(volume))).toEqual(['statement-body']);

    const lines = run(solid('cylinder'), taskAction('angle-lines'));
    expect(offered(lines, bodySelection(lines))).toEqual([]);
  });

  it('a circle is part of no statement', () => {
    const face = facesOf(cube())[0];
    const refs = faceRefsForDisplay(cube().scene, face.ids);
    const state = run(cube(), { type: 'add-face-circle', kind: 'face-incircle', refs });
    expect(offered(state, { kind: 'circle', id: state.scene.circles[0].id })).toEqual([]);
  });

  it('a filled field is not offered again', () => {
    const state = cube();
    const filled = apply(state, actionOf(objectMenuActions(objectContext(state), edge(state)), 'statement-l1'));
    expect(filled.slots.l1).toHaveLength(2);
    expect(offered(filled, vertex(filled, 'A'))).toEqual(['statement-l2']);
  });

  it('the waiting field leads and says that it waits', () => {
    const state = run(cube(), { type: 'set-active-slot', key: 'l2' });
    const menu = objectMenuActions(objectContext(state), vertex(state, 'A'));
    expect(labels(menu).slice(0, 2)).toEqual(['В условие: Вторая прямая (0/2) — ждёт объект', 'В условие: Первая прямая (0/2)']);
  });

  it('the label counts what the field already holds', () => {
    const state = cube();
    const half = apply(state, actionOf(objectMenuActions(objectContext(state), vertex(state, 'A')), 'statement-l1'));
    expect(actionOf(objectMenuActions(objectContext(half), vertex(half, 'B')), 'statement-l1').label).toBe(
      'В условие: Первая прямая (1/2) — ждёт объект',
    );
  });

  it('filling from the menu leaves the state a waiting click leaves', () => {
    const state = cube();
    const line = edge(state);
    if (line.kind !== 'edge') throw new Error('an edge');
    const byMenu = apply(state, actionOf(objectMenuActions(objectContext(state), line), 'statement-l2'));
    const byClick = run(state, { type: 'set-active-slot', key: 'l2' }, { type: 'pick-segment', ids: line.pointIds, at: [0, 0, 0] });
    expect(byMenu.slots).toEqual(byClick.slots);
    expect(byMenu.activeSlot).toBe(byClick.activeSlot);
    expect(byMenu.mode).toBe(byClick.mode);

    const A = vertex(state, 'A');
    if (A.kind !== 'point') throw new Error('a vertex');
    const pointByMenu = apply(state, actionOf(objectMenuActions(objectContext(state), A), 'statement-l1'));
    const pointByClick = run(state, { type: 'set-active-slot', key: 'l1' }, { type: 'pick-point', id: A.id });
    expect(pointByMenu.slots).toEqual(pointByClick.slots);
    expect(pointByMenu.activeSlot).toBe(pointByClick.activeSlot);

    const planes = run(cube(), taskAction('angle-planes'));
    const hit = faceHit(planes);
    if (hit.kind !== 'face') throw new Error('a face');
    const face: SceneObjectSelection = { kind: 'face', ids: hit.ids };
    const faceByMenu = apply(planes, actionOf(objectMenuActions(objectContext(planes), face), 'statement-plane1'));
    const faceByClick = run(
      planes,
      { type: 'set-active-slot', key: 'plane1' },
      { type: 'pick-face', ids: hit.ids, hit: { corners: hit.corners, at: hit.at } },
    );
    expect(faceByMenu.slots).toEqual(faceByClick.slots);

    const volume = run(solid('cylinder'), taskAction('solid-volume'), clearBody);
    const body = bodySelection(volume);
    const bodyByMenu = apply(volume, actionOf(objectMenuActions(objectContext(volume), body), 'statement-body'));
    const bodyByClick = run(
      volume,
      { type: 'set-active-slot', key: 'body' },
      { type: 'set-slot-target', key: 'body', value: body.kind === 'body' ? body.id : '' },
    );
    expect(bodyByMenu.slots).toEqual(bodyByClick.slots);
  });

  it('a completed menu field continues the remaining-question request', () => {
    const state = cube();
    const first = apply(state, actionOf(objectMenuActions(objectContext(state), edge(state)), 'statement-l1'));
    expect(first.activeSlot).toBe('l2');
    const [c, d] = facesOf(first)[1].ids;
    const second = apply(
      first,
      actionOf(objectMenuActions(objectContext(first), { kind: 'edge', key: [c, d].sort().join('|'), pointIds: [c, d] }), 'statement-l2'),
    );
    expect(second.slots.l2).toHaveLength(2);
    expect(second.activeSlot).toBe(null);
  });
});

/**
 * Delete takes the object's dangerous action — it does not decide what to remove. For
 * that to be well defined, an object may own at most one such action, and the objects a
 * key must leave alone must own none.
 */
describe('what the Delete key runs', () => {
  const removalOf = (state: AppState, selection: SceneObjectSelection): ObjectAction[] =>
    objectActions(objectContext(state), selection).filter((action) => action.danger);

  it('every deletable object names exactly one dangerous action', () => {
    const state = run(cube(), { type: 'add-segment', a: facesOf(cube())[0].ids[0], b: facesOf(cube())[0].ids[2] });
    const segment = state.scene.segments[0];
    const cases: SceneObjectSelection[] = [vertex(state, 'A'), { kind: 'segment', id: segment.id, pointIds: [segment.a, segment.b] }];
    for (const selection of cases) {
      expect(removalOf(state, selection)).toHaveLength(1);
    }

    const withCircle = run(cube(), {
      type: 'add-face-circle',
      kind: 'face-incircle',
      refs: facesOf(cube())[0].ids,
    });
    expect(removalOf(withCircle, { kind: 'circle', id: withCircle.scene.circles[0].id })).toHaveLength(1);
    const cylinder = solid('cylinder');
    expect(removalOf(cylinder, bodySelection(cylinder))).toHaveLength(1);
  });

  it('a face and an edge of the polyhedron are not deleted by any key', () => {
    const state = cube();
    expect(removalOf(state, firstFace(state))).toEqual([]);
    expect(removalOf(state, edge(state))).toEqual([]);
  });

  it("a vertex asks before it goes, and the question is the inspector's own", () => {
    const state = cube();
    const [removal] = removalOf(state, vertex(state, 'A'));
    expect(removal.confirm?.title).toBe('Удалить вершину A?');
    // A lone auxiliary segment takes nothing with it — it goes without a question.
    const withSegment = run(state, { type: 'add-segment', a: facesOf(state)[0].ids[0], b: facesOf(state)[0].ids[2] });
    const segment = withSegment.scene.segments[0];
    const [drawn] = removalOf(withSegment, { kind: 'segment', id: segment.id, pointIds: [segment.a, segment.b] });
    expect(drawn.confirm).toBeUndefined();
  });
});

/**
 * Ф10. The base of the orthographic drawing could be named only by the list, although a
 * face and a vertex are already chosen by a click in the drawing. The menu entry is the
 * same pair of store actions asked for at the object; the list stays, but stops being the
 * only door.
 */
describe('“View this face”', () => {
  /** The face in the one traversal it is named by everywhere. */
  const faceIdsOf = (state: AppState): string[] => faceRefsForDisplay(state.scene, facesOf(state)[0].ids);
  const otherBase = (state: AppState): ProjectionBase => ({ kind: 'face', ids: [...facesOf(state)[1].ids] });

  it('a face invites looking at it, a vertex invites looking out of it', () => {
    const state = cube();
    const face = actionOf(objectMenuActions(objectContext(state), firstFace(state)), 'view-from-here');
    expect(face.label).toBe('Смотреть на эту грань');
    const vertexEntry = actionOf(objectMenuActions(objectContext(state), vertex(state, 'A')), 'view-from-here');
    expect(vertexEntry.label).toBe('Смотреть из этой вершины');
  });

  it('the entry opens the tab and puts this face at the base', () => {
    const state = cube();
    const entry = actionOf(objectActions(objectContext(state), firstFace(state)), 'view-from-here');
    expect(effectActions(entry)).toEqual([
      { type: 'set-presentation', key: 'centerView', value: 'projection' },
      // The traversal is the one the menu and the inspector label the face by.
      { type: 'set-presentation', key: 'projectionBase', value: { kind: 'face', ids: faceIdsOf(state) } },
    ]);
  });

  it('the base set from the menu is the state the list would have produced', () => {
    const start = run(cube(), { type: 'set-presentation', key: 'centerView', value: 'projection' });
    const state = run(start, { type: 'set-presentation', key: 'projectionBase', value: otherBase(start) });
    const byMenu = apply(state, actionOf(objectActions(objectContext(state, null, otherBase(state)), firstFace(state)), 'view-from-here'));
    // The list does exactly half of it: the tab is already open when it is used.
    const byList = run(state, {
      type: 'set-presentation',
      key: 'projectionBase',
      value: { kind: 'face', ids: faceIdsOf(state) },
    });
    expect(byMenu.presentation.centerView).toBe(byList.presentation.centerView);
    expect(byMenu.presentation.projectionBase).toEqual(byList.presentation.projectionBase);
  });

  it('a vertex puts itself at the base', () => {
    const state = cube();
    const A = state.scene.points.find((point) => point.name === 'A');
    const entry = actionOf(objectActions(objectContext(state), vertex(state, 'A')), 'view-from-here');
    expect(effectActions(entry)[1]).toEqual({ type: 'set-presentation', key: 'projectionBase', value: { kind: 'vertex', id: A?.id } });
  });

  it('the drawing already stands on this face and is open: there is no entry', () => {
    const state = run(cube(), { type: 'set-presentation', key: 'centerView', value: 'projection' });
    const base: ProjectionBase = { kind: 'face', ids: faceIdsOf(state) };
    expect(ids(objectMenuActions(objectContext(state, null, base), firstFace(state)))).not.toContain('view-from-here');
    // The traversal does not matter: ABCD and BCDA are one face and one drawing.
    const reversed: ProjectionBase = { kind: 'face', ids: [...faceIdsOf(state)].reverse() };
    expect(ids(objectMenuActions(objectContext(state, null, reversed), firstFace(state)))).not.toContain('view-from-here');
  });

  it('the same base with the figure tab open keeps the entry: it switches the tab', () => {
    const state = cube();
    const base: ProjectionBase = { kind: 'face', ids: faceIdsOf(state) };
    expect(state.presentation.centerView).toBe('figure');
    expect(ids(objectMenuActions(objectContext(state, null, base), firstFace(state)))).toContain('view-from-here');
  });

  it('an auxiliary point, an edge and a round solid have nothing to look from', () => {
    const state = run(cube(), { type: 'add-derived-point', def: { kind: 'coords', x: '2', y: '2', z: '2' } });
    const free = state.scene.points[state.scene.points.length - 1];
    // The drawing looks out of a corner of the figure, and the list holds vertices alone.
    expect(ids(objectMenuActions(objectContext(state), { kind: 'point', id: free.id }))).not.toContain('view-from-here');
    expect(ids(objectMenuActions(objectContext(state), edge(state)))).not.toContain('view-from-here');
    // A round solid has bases of its own — «вдоль оси» and «поперёк оси» — and neither is clickable.
    const cylinder = solid('cylinder');
    expect(ids(objectMenuActions(objectContext(cylinder), bodySelection(cylinder)))).not.toContain('view-from-here');
  });
});

/*
 * «Сделать эту грань передней» turns the camera of the 3D scene. It builds nothing and
 * leaves no undo step, so it is a `turn` effect that names the face; it exists only while
 * the scene is on screen, and only for a face.
 */
describe('“Make this the front face”', () => {
  const shown = (state: AppState): ObjectActionContext => ({ ...objectContext(state), sceneShown: true });

  it("stands right after “View this face” in a face's list and before “Properties…” in its menu", () => {
    const state = cube();
    const without = ids(objectActions(objectContext(state), firstFace(state)));
    const list = ids(objectActions(shown(state), firstFace(state)));
    const at = list.indexOf('view-from-here');
    expect(list.filter((id) => id !== 'turn-front')).toEqual(without);
    expect(list[at + 1]).toBe('turn-front');

    const menu = ids(objectMenuActions(shown(state), firstFace(state)));
    expect(menu.indexOf('turn-front')).toBeGreaterThan(menu.indexOf('view-from-here'));
    expect(menu.indexOf('turn-front')).toBeLessThan(menu.indexOf('properties'));
  });

  it('turns the camera to this face, named as the menu and the inspector name it', () => {
    const state = cube();
    const entry = actionOf(objectActions(shown(state), firstFace(state)), 'turn-front');
    expect(entry.label).toBe('Сделать эту грань передней');
    expect(entry.menu).toBe(true);
    expect(entry.disabled).toBeFalsy();
    expect(entry.effect).toEqual({
      kind: 'turn',
      face: faceRefsForDisplay(state.scene, facesOf(state)[0].ids),
    });
  });

  it('runs no document action: a turn is not handled by runObjectAction', () => {
    const state = cube();
    const entry = actionOf(objectActions(shown(state), firstFace(state)), 'turn-front');
    const dispatched: Action[] = [];
    runObjectAction(entry.effect, (action) => dispatched.push(action));
    expect(dispatched).toEqual([]);
  });

  it('is not offered when the scene is not on screen', () => {
    const state = cube();
    expect(ids(objectActions(objectContext(state), firstFace(state)))).not.toContain('turn-front');
    expect(ids(objectMenuActions(objectContext(state), firstFace(state)))).not.toContain('turn-front');
    expect(ids(objectActions({ ...objectContext(state), sceneShown: false }, firstFace(state)))).not.toContain('turn-front');
  });

  it('is only for a face: a vertex, an edge, a segment and a body have none', () => {
    const state = cube();
    // A face diagonal, not an edge: a polyhedron edge is never drawn as a construction.
    const [a, , b] = state.scene.points;
    const withSegment = run(state, { type: 'add-segment', a: a.id, b: b.id });
    const segment = withSegment.scene.segments[withSegment.scene.segments.length - 1];
    expect(ids(objectActions(shown(state), vertex(state, 'A')))).not.toContain('turn-front');
    expect(ids(objectActions(shown(state), edge(state)))).not.toContain('turn-front');
    expect(ids(objectActions(shown(withSegment), { kind: 'segment', id: segment.id, pointIds: [a.id, b.id] }))).not.toContain('turn-front');
    const cylinder = solid('cylinder');
    expect(ids(objectActions({ ...objectContext(cylinder), sceneShown: true }, bodySelection(cylinder)))).not.toContain('turn-front');
  });
});

describe('a section leans on the three points of its plane', () => {
  /** A cube cut by the plane through A, B and C₁, and the id of one of those points. */
  function cut(): { state: AppState; section: string; planePoint: string } {
    const start = cube();
    const idOf = (name: string) => start.scene.points.find((point) => point.name === name)?.id ?? '';
    const state = run(start, { type: 'add-section', plane: { refs: [idOf('A'), idOf('B'), idOf('C1')] } });
    return { state, section: state.scene.sections[0].id, planePoint: idOf('C1') };
  }

  it('deleting one of them takes the section, and the question names it', () => {
    const { state, section, planePoint } = cut();
    const entry = actionOf(objectActions(objectContext(state), { kind: 'point', id: planePoint }), 'remove-point');
    expect(entry.confirm?.consequence).toContain('сечение ABC₁');

    const after = run(state, { type: 'remove-point', id: planePoint });
    expect(after.scene.sections).toHaveLength(0);
    expect(after.scene.sections.some((candidate) => candidate.id === section)).toBe(false);
  });

  it('is named and acted on the way every other construction is', () => {
    const { state, section } = cut();
    const selection: SceneObjectSelection = { kind: 'section', id: section };
    expect(describeSelection(state.scene, facesOf(state), selection)).toBe('Сечение ABC₁');
    // The leading action first, the removals last behind the separator, «Скрыть» between
    // them with the rest of the tail — the order every object's list is built in.
    expect(ids(objectActions(objectContext(state), selection))).toEqual([
      'section-parts',
      'section-polyhedra',
      'bold',
      'section-area-task',
      'hidden',
      'view-from-here',
      'triangle-lengths-form',
      'section-parallel-plane',
      'plane-parallel-plane',
      'project-along',
      'plane-projection',
      'line-plane-point',
      'plane-plane-line',
      'pyramid-on-base',
      'compare-areas',
      'remove-section-parts',
      'remove-section',
    ]);
    // This section has no dependants, so its own deletion asks nothing.
    expect(actionOf(objectActions(objectContext(state), selection), 'remove-section').confirm).toBeUndefined();
  });
});

/**
 * The list is grouped by *whose* object an action is about.
 *
 * Everything this one object can do alone stands together, then what it does together
 * with another, then the removals. It used to be grouped by «construction or not», which
 * put the several-object group between «Перенести точку» and «Смотреть из этой вершины» —
 * a vertex's own list split down the middle by actions about a second object nobody has
 * chosen yet (D-093).
 */
describe('the grouping of an object list', () => {
  const several = (actions: readonly ObjectAction[]): number[] => actions.flatMap((action, index) => (action.several ? [index] : []));

  it('keeps every object of the scene: alone first, with another second, removals last', () => {
    const scene = cube();
    const selections: SceneObjectSelection[] = [vertex(scene, 'A'), edge(scene), firstFace(scene)];
    for (const selection of selections) {
      const actions = objectActions(objectContext(scene), selection);
      const group = several(actions);
      if (group.length === 0) continue;
      // The group is one run: nothing of the object's own is caught inside it.
      expect(group, describeSelection(scene.scene, facesOf(scene), selection) ?? '?').toEqual(
        Array.from({ length: group.length }, (_, i) => group[0] + i),
      );
      // Nothing about this object alone stands after the group but a removal.
      for (const action of actions.slice(group[group.length - 1] + 1)) {
        expect(action.danger, `${action.id} after the group`).toBe(true);
      }
      // And the removals really are last.
      const danger = actions.findIndex((action) => action.danger);
      if (danger >= 0) expect(actions.slice(danger).every((action) => action.danger)).toBe(true);
    }
  });
});

/**
 * From a side of a section back to the section.
 *
 * Once «Построить вершины и стороны» has run, the outline is drawn by ordinary segments
 * and a press on it names the segment — rightly, because its midpoint is a construction a
 * teacher asks for. The way up to the whole has to be offered, or the object's own actions
 * are reachable only by aiming at its fill (D-092).
 */
describe('a side of a section leads back to it', () => {
  function withParts(): { state: AppState; section: string; side: string } {
    const start = cube();
    const idOf = (name: string) => start.scene.points.find((point) => point.name === name)?.id ?? '';
    const mid = (a: string, b: string): Action => ({
      type: 'add-derived-point',
      def: { kind: 'midpoint', a: idOf(a), b: idOf(b) },
    });
    const withPoints = run(start, mid('A', 'B'), mid('B', 'C'), mid('C', 'C1'));
    const plane = withPoints.scene.points.slice(-3).map((point) => point.id) as [string, string, string];
    const cutScene = run(withPoints, { type: 'add-section', plane: { refs: plane } });
    const section = cutScene.scene.sections[0].id;
    const state = run(cutScene, { type: 'add-section-parts', id: section });
    const side = sectionPartSegments(state.scene, resolveScene(state.scene), facesOf(state), section)[0];
    return { state, section, side };
  }

  it('offers the way up, in the case the sentence needs', () => {
    const { state, section, side } = withParts();
    const line = state.scene.segments.find((segment) => segment.id === side)!;
    const actions = objectActions(objectContext(state), { kind: 'segment', id: side, pointIds: [line.a, line.b] });
    const entry = actionOf(actions, 'section-of-side');
    expect(entry.label).toMatch(/^Перейти к сечению [A-Z₀-₉]+$/);
    expect(entry.effect).toEqual({ kind: 'select', selection: { kind: 'section', id: section } });
    // It builds nothing, so it is neither destructive nor an action over several objects.
    expect(entry.danger).toBeFalsy();
    expect(entry.several).toBeFalsy();
  });

  it('says nothing of the kind about a line the teacher drew themselves', () => {
    const { state } = withParts();
    const idOf = (name: string) => state.scene.points.find((point) => point.name === name)?.id ?? '';
    const drawn = run(state, { type: 'add-segment', a: idOf('A'), b: idOf('C1') });
    const segment = drawn.scene.segments.at(-1)!;
    expect(ids(objectActions(objectContext(drawn), { kind: 'segment', id: segment.id, pointIds: [segment.a, segment.b] }))).not.toContain(
      'section-of-side',
    );
  });
});

describe('inscribed and circumscribed bodies', () => {
  const template = (id: string, params: Record<string, string>): AppState => ({
    ...createInitialState(),
    scene: templateScene(id, params),
  });
  const faceOfNames = (state: AppState, names: string[]): SceneObjectSelection => {
    const wanted = names.map((name) => state.scene.points.find((point) => point.name === name)!.id);
    const face = facesOf(state).find((item) => item.ids.length === wanted.length && wanted.every((id) => item.ids.includes(id)))!;
    return { kind: 'face', ids: face.ids };
  };
  const related = (actions: readonly ObjectAction[]) => ids(actions).filter((id) => /^(inscribe|circumscribe)-/.test(id));

  it('shows the cylinder pair on a cube face and builds it on that base', () => {
    const state = cube();
    const actions = objectActions(objectContext(state), faceOfNames(state, ['A', 'B', 'C', 'D']));
    expect(related(actions)).toEqual(['inscribe-cylinder', 'circumscribe-cylinder']);
    expect(actionOf(actions, 'inscribe-cylinder').label).toBe('Вписать цилиндр с основанием в этой грани');
    expect(apply(state, actionOf(actions, 'inscribe-cylinder')).scene.bodies).toHaveLength(1);
  });

  it('shows nothing on the lateral face of a hexagonal prism, and the cone pair on a pyramid base only', () => {
    const prism = template('prism', { n: '6', a: '2', h: '3' });
    expect(related(objectActions(objectContext(prism), faceOfNames(prism, ['A', 'B', 'B1', 'A1'])))).toEqual([]);
    expect(related(objectActions(objectContext(prism), faceOfNames(prism, ['A', 'B', 'C', 'D', 'E', 'F'])))).toEqual([
      'inscribe-cylinder',
      'circumscribe-cylinder',
    ]);

    const pyramid = template('pyramid', { n: '4', a: '6', h: '4' });
    expect(related(objectActions(objectContext(pyramid), faceOfNames(pyramid, ['A', 'B', 'C', 'D'])))).toEqual([
      'inscribe-cone',
      'circumscribe-cone',
    ]);
    expect(related(objectActions(objectContext(pyramid), faceOfNames(pyramid, ['A', 'B', 'S'])))).toEqual([]);
  });

  it('lists the sphere of a cylinder that is not as tall as it is wide as disabled, with the reason', () => {
    const state = solid('cylinder');
    const sphere = actionOf(objectActions(objectContext(state), bodySelection(state)), 'inscribe-sphere');
    expect(sphere.label).toBe('Вписать шар');
    expect(sphere.disabled).toBe(true);
    expect(sphere.hint).toBe('В этот цилиндр нельзя вписать шар: высота цилиндра не равна диаметру основания.');
    expect(sphere.group).toBe('bodies');
  });

  it('turns a built body into a selection of it', () => {
    const state = cube();
    const first = figureBodyActions(objectContext(state));
    const built = apply(state, actionOf(first, 'inscribe-sphere'));
    const again = actionOf(figureBodyActions(objectContext(built)), 'inscribe-sphere');
    expect(again.label).toBe('Выбрать вписанный шар');
    expect(again.effect).toEqual({ kind: 'select', selection: { kind: 'body', id: built.scene.bodies[0].id } });
  });

  it('states the bases on the figure card and offers no cone for a cube', () => {
    const state = cube();
    const actions = figureBodyActions(objectContext(state));
    expect(ids(actions)).toEqual(['inscribe-sphere', 'circumscribe-sphere', 'inscribe-cylinder', 'circumscribe-cylinder']);
    const cylinder = actionOf(actions, 'inscribe-cylinder');
    expect(cylinder.hint).toBe('Основания — грани ABCD и A₁B₁C₁D₁; другую пару выберите в свойствах грани.');
    expect(cylinder.hintIsStatus).toBe(true);
    expect(actions.every((action) => action.menu === false)).toBe(true);

    const pyramid = template('pyramid', { n: '4', a: '6', h: '4' });
    expect(actionOf(figureBodyActions(objectContext(pyramid)), 'inscribe-cone').hint).toBe('Основание — грань ABCD.');
  });
});

describe('an axis of the coordinate frame', () => {
  it('is named, hides and deletes nothing, and offers the projection it starts', () => {
    const initial = cube();
    const state: AppState = { ...initial, presentation: { ...initial.presentation, flags: { ...initial.presentation.flags, axes: true } } };
    const selection: SceneObjectSelection = { kind: 'axis', axis: 'z' };
    expect(describeSelection(state.scene, [], selection)).toBe('Ось Oz');
    const actions = objectActions(objectContext(state), selection);
    expect(ids(actions)).toEqual(['plane-coordinate', 'foot-line', 'line-plane-point']);
    expect(actions.some((action) => action.danger)).toBe(false);
    // It names nothing a statement could take: the menu has only the door to its inspector.
    expect(ids(objectMenuActions(objectContext(state), selection))).toEqual(['properties']);
  });

  it('offers a point where the press landed, on that very axis only', () => {
    const initial = cube();
    const state: AppState = { ...initial, presentation: { ...initial.presentation, flags: { ...initial.presentation.flags, axes: true } } };
    const hit: ScenePickHit = { kind: 'axis', axis: 'z', at: [0, 0, 1.5] };
    expect(ids(objectActions(objectContext(state, hit), { kind: 'axis', axis: 'z' }))).toContain('place-point-here');
    expect(ids(objectActions(objectContext(state, hit), { kind: 'axis', axis: 'x' }))).not.toContain('place-point-here');
    const menu = objectMenuActions(objectContext(state, hit), { kind: 'axis', axis: 'z' });
    expect(ids(menu)).toEqual(['place-point-here', 'properties']);
    const placed = run(state, ...(menu[0].effect.kind === 'dispatch' ? menu[0].effect.actions : []));
    expect(placed.scene.points.at(-1)?.def).toEqual({ kind: 'on-line', axis: 'z', t: '3/2' });
  });
});
