/**
 * What a teacher can do with this object *together with* another one.
 *
 * One rule governs every such action: **it is offered on the object it starts from**. The
 * button names the whole result — «Построить точку пересечения с другой прямой» — and,
 * once pressed, asks for what is still missing by pointing at the drawing. No action lives
 * only behind a selection that happens to have formed in the right combination; the
 * platform used to have exactly that, a button called «Выбрать второй объект» which a
 * teacher had to press *before* learning that anything could be done with a pair at all.
 *
 * So there is one table, and it is asked with whatever is chosen so far:
 *
 * - one object — every action that can start from it, each carrying the request it will
 *   open (`effect.kind === 'collect'`);
 * - the whole set — the very same entries, now planned, worded and either ready to press
 *   or refused with a reason.
 *
 * That is what keeps the two routes from drifting apart. Ctrl/Cmd-click still forms a set
 * of objects directly, and the inspector of that set draws this list; an action started
 * from a single object fills the same list from the other end. The wording, the
 * availability and the refusals exist once.
 *
 * Nothing is planned here. Every entry asks the module that already owns its construction
 * — `planLineIntersection`, `planSectionPlane`, `planSectionByPoints`,
 * `constructCircleIntersections`, `pairTask` — so this file decides *what is offered* and
 * never *what is built* (D-072).
 */

import { displayName } from '../math/format';
import type { FigureFace } from '../model/figure';
import {
  faceName,
  faceRefsForDisplay,
  findPointByDefinition,
  pointName,
  resolveScene,
} from '../model/scene';
import type { PointDef, ResolvedScene, Scene } from '../model/types';
import { constructCircleIntersections } from './circleIntersections';
import { planLineIntersection } from './lineIntersections';
import type { ObjectAction, ObjectActionContext, ObjectActionEffect, OperandRequest } from './objectActions';
import { planSectionByPoints, planSectionPlane } from './sectionConstructions';
import {
  isLineSelection,
  operandKind,
  pairTask,
  type LineSelection,
  type OperandKind,
  type SceneObjectSelection,
  type SceneObjectSelections,
} from './selection';
import { taskReplacementConfirmation } from './taskChange';
import type { Action } from './store';

/** What a click on an object this step cannot take is answered with. */
const REFUSALS: Record<OperandKind, string> = {
  point: 'Нужна точка — вершина фигуры или построенная точка',
  line: 'Нужна прямая — ребро фигуры или проведённый отрезок',
  face: 'Нужна грань многогранника',
  circle: 'Нужна окружность грани',
};

const dispatch = (...actions: Action[]): ObjectActionEffect => ({ kind: 'dispatch', actions });

/** The request an unfinished action opens: what it still wants, and what it will refuse. */
function collect(
  title: string,
  total: number,
  prompt: string,
  accepts: readonly OperandKind[],
): ObjectActionEffect {
  const request: OperandRequest = {
    title,
    total,
    prompt,
    refusal: accepts.map((kind) => REFUSALS[kind]).join('; '),
    accepts,
  };
  return { kind: 'collect', request };
}

/* ──────────────────────────── the objects in hand ──────────────────────────── */

/** The chosen objects sorted into the roles an action reads them by. */
interface Operands {
  all: SceneObjectSelections;
  points: Extract<SceneObjectSelection, { kind: 'point' }>[];
  lines: LineSelection[];
  faces: Extract<SceneObjectSelection, { kind: 'face' }>[];
  circles: Extract<SceneObjectSelection, { kind: 'circle' }>[];
  /** The object the action starts from: the first one chosen. */
  anchor: SceneObjectSelection;
  anchorKind: OperandKind | null;
  count: number;
}

function sortOperands(selections: SceneObjectSelections): Operands | null {
  const anchor = selections[0];
  if (!anchor) return null;
  return {
    all: selections,
    points: selections.filter((selection): selection is Extract<SceneObjectSelection, { kind: 'point' }> =>
      selection.kind === 'point'),
    lines: selections.filter(isLineSelection),
    faces: selections.filter((selection): selection is Extract<SceneObjectSelection, { kind: 'face' }> =>
      selection.kind === 'face'),
    circles: selections.filter((selection): selection is Extract<SceneObjectSelection, { kind: 'circle' }> =>
      selection.kind === 'circle'),
    anchor,
    anchorKind: operandKind(anchor),
    count: selections.length,
  };
}

/** The letters a line is called by on the drawing — «AB», in its display traversal. */
function lineName(scene: Scene, line: LineSelection): string {
  return faceRefsForDisplay(scene, line.pointIds).map((id) => pointName(scene, id)).join('');
}

/** The two ends of a line, in the traversal that names it. */
function lineEnds(scene: Scene, line: LineSelection): [string, string] {
  const [a, b] = faceRefsForDisplay(scene, line.pointIds);
  return [a, b];
}

/* ──────────────────────────── the actions ──────────────────────────── */

interface Planner {
  scene: Scene;
  faces: readonly FigureFace[];
  /** Resolved once, and only when the operands are all there: a start needs no geometry. */
  resolved: () => ResolvedScene;
  state: ObjectActionContext['state'];
}

type Entry = (operands: Operands, planner: Planner) => ObjectAction | null;

/**
 * Is there anything in this scene the waiting step could be filled with?
 *
 * An offer that cannot be completed is worse than no offer: pressed, it would open a
 * request for a second circle on a drawing that has none, and the only way out would be
 * the cancel button. So an action whose next object does not exist yet is simply not
 * listed — the same honesty D-069 asks of a refusal, applied one step earlier.
 */
function hasOperand(planner: Planner, kind: OperandKind, anchor: SceneObjectSelection): boolean {
  switch (kind) {
    case 'point':
      return planner.scene.points.length > (anchor.kind === 'point' ? 1 : 0);
    case 'line': {
      // Any face brings at least three edges with it, so one face is already more lines
      // than the object in hand; without faces only drawn segments are left to count.
      if (planner.faces.length > 0) return true;
      return planner.scene.segments.length > (isLineSelection(anchor) ? 1 : 0);
    }
    case 'face':
      return planner.faces.length > (anchor.kind === 'face' ? 1 : 0);
    case 'circle':
      return planner.scene.circles.length > (anchor.kind === 'circle' ? 1 : 0);
  }
}

const canFill = (
  planner: Planner,
  accepts: readonly OperandKind[],
  anchor: SceneObjectSelection,
): boolean => accepts.some((kind) => hasOperand(planner, kind, anchor));

/**
 * A point built from other objects: the projection onto a face or a line, and the two
 * symmetries. The definition is the very one the «+ Добавить объект» form writes, so a
 * teacher who reaches the same point by either route reaches the same object (D-039), and
 * the point keeps following its parents through a resize.
 */
function derivedPointEntry(spec: {
  id: string;
  /** How the entry reads while it is still asking, per object it started from. */
  start: Partial<Record<OperandKind, string>>;
  /** What it asks for next, per object it started from. */
  wants: Partial<Record<OperandKind, { prompt: string; accepts: readonly OperandKind[] }>>;
  /** The definition and the finished wording, or null when these operands do not fit. */
  complete: (operands: Operands, planner: Planner) => { def: PointDef; label: string } | null;
  nextStep: string;
}): Entry {
  return (operands, planner) => {
    if (operands.count === 1) {
      const kind = operands.anchorKind;
      const start = kind ? spec.start[kind] : undefined;
      const wants = kind ? spec.wants[kind] : undefined;
      if (!start || !wants) return null;
      if (!canFill(planner, wants.accepts, operands.anchor)) return null;
      return {
        id: spec.id,
        label: `${start}…`,
        effect: collect(start, 2, wants.prompt, wants.accepts),
        several: true,
        nextStep: spec.nextStep,
      };
    }
    const done = spec.complete(operands, planner);
    if (!done) return null;
    const built = findPointByDefinition(planner.scene, done.def);
    return {
      id: spec.id,
      label: done.label,
      // A new object of its own, asked for over several objects: the workspace is handed
      // it, unlike the very same construction pressed as a toggle on a face (D-093).
      effect: dispatch({ type: 'add-derived-point', def: done.def, reveal: true }),
      disabled: built !== null,
      hint: built ? `Эта точка уже построена: ${displayName(built.name)}.` : undefined,
      several: true,
    };
  };
}

/**
 * A section through three named points — the commonest construction of the whole course,
 * and until now reachable only through a form with three drop-down lists. Started at a
 * point, it asks for the other two on the drawing.
 */
const sectionByPoints: Entry = (operands, planner) => {
  if (operands.anchorKind !== 'point') return null;
  if (operands.count < 3) {
    if (operands.points.length !== operands.count) return null;
    // A section cuts the polyhedron, so without faces there is nothing to cut.
    if (planner.faces.length === 0) return null;
    if (planner.scene.points.length < 3) return null;
    return {
      id: 'section-points',
      label: 'Построить сечение по трём точкам…',
      effect: collect(
        'Сечение по трём точкам',
        3,
        operands.count === 1
          ? 'Укажите вторую точку секущей плоскости'
          : 'Укажите третью точку секущей плоскости',
        ['point'],
      ),
      menu: true,
      several: true,
      nextStep: 'построить сечение по трём точкам',
    };
  }
  if (operands.points.length !== 3) return null;
  const plane: [string, string, string] = [
    operands.points[0].id,
    operands.points[1].id,
    operands.points[2].id,
  ];
  const plan = planSectionByPoints(planner.scene, planner.resolved(), planner.faces, plane);
  return {
    id: 'section-points',
    label: plan.ok ? plan.label : 'Построить сечение по трём точкам',
    effect: dispatch({ type: 'add-section', plane }),
    disabled: !plan.ok || plan.existing,
    hint: plan.ok
      ? plan.existing ? 'Такое сечение уже построено.' : undefined
      : plan.reason,
    menu: true,
    several: true,
  };
};

/**
 * The plane a line and a point fix, or two lines that are not skew. «Через ребро AB и
 * точку M» is the commonest school phrasing there is.
 */
const sectionByPair: Entry = (operands, planner) => {
  if (operands.count === 1) {
    if (planner.faces.length === 0) return null;
    if (operands.anchorKind === 'line') {
      return {
        id: 'section-pair',
        label: 'Построить сечение через эту прямую и точку…',
        effect: collect('Сечение через прямую и точку', 2, 'Укажите точку вне этой прямой или вторую прямую', ['point', 'line']),
        menu: true,
        several: true,
        nextStep: 'построить сечение через эту прямую и точку',
      };
    }
    if (operands.anchorKind === 'point') {
      if (!canFill(planner, ['line'], operands.anchor)) return null;
      return {
        id: 'section-pair',
        label: 'Построить сечение через эту точку и прямую…',
        effect: collect('Сечение через точку и прямую', 2, 'Укажите прямую', ['line']),
        menu: true,
        several: true,
        nextStep: 'построить сечение через эту точку и прямую',
      };
    }
    return null;
  }
  if (operands.count !== 2) return null;
  const fits = operands.lines.length === 2 || (operands.lines.length === 1 && operands.points.length === 1);
  if (!fits) return null;
  const plan = planSectionPlane(planner.scene, planner.resolved(), planner.faces, [
    operands.all[0],
    operands.all[1],
  ]);
  return {
    id: 'section-pair',
    label: plan.ok ? plan.label : 'Построить сечение плоскостью',
    effect: dispatch({ type: 'add-section-from-pair', selections: operands.all }),
    disabled: !plan.ok || plan.existing,
    hint: plan.ok
      ? plan.existing ? 'Такое сечение уже построено.' : undefined
      : plan.reason,
    menu: true,
    several: true,
  };
};

/**
 * Where two lines meet. Naming the two lines says everything the construction needs,
 * which is what makes it work at a board: the alternative is aiming a finger at a place
 * that may lie outside the figure altogether.
 */
const intersectLines: Entry = (operands, planner) => {
  if (operands.count === 1) {
    if (operands.anchorKind !== 'line') return null;
    if (!canFill(planner, ['line'], operands.anchor)) return null;
    return {
      id: 'intersect-lines',
      label: 'Построить точку пересечения с другой прямой…',
      effect: collect('Точка пересечения прямых', 2, 'Укажите вторую прямую', ['line']),
      menu: true,
      several: true,
      nextStep: 'построить точку пересечения с другой прямой',
    };
  }
  if (operands.count !== 2 || operands.lines.length !== 2) return null;
  const plan = planLineIntersection(planner.scene, planner.resolved(), [
    operands.lines[0],
    operands.lines[1],
  ]);
  return {
    id: 'intersect-lines',
    label: plan.ok ? plan.label : 'Построить точку пересечения',
    effect: dispatch({ type: 'intersect-lines', selections: operands.all }),
    disabled: !plan.ok || plan.done,
    hint: plan.ok ? (plan.done ? plan.message : undefined) : plan.reason,
    menu: true,
    several: true,
  };
};

/** Where a line crosses a face circle — both places at once, continuation included. */
const intersectCircle: Entry = (operands, planner) => {
  if (operands.count === 1) {
    if (operands.anchorKind === 'circle') {
      if (!canFill(planner, ['line'], operands.anchor)) return null;
      return {
        id: 'intersect-circle',
        label: 'Построить точки пересечения с прямой…',
        effect: collect('Пересечение окружности и прямой', 2, 'Укажите прямую', ['line']),
        menu: true,
        several: true,
        nextStep: 'построить точки её пересечения с прямой',
      };
    }
    if (operands.anchorKind === 'line') {
      if (!canFill(planner, ['circle'], operands.anchor)) return null;
      return {
        id: 'intersect-circle',
        label: 'Построить точки пересечения с окружностью…',
        effect: collect('Пересечение прямой и окружности', 2, 'Укажите окружность грани', ['circle']),
        menu: true,
        several: true,
        nextStep: 'построить точки её пересечения с окружностью',
      };
    }
    return null;
  }
  if (operands.count !== 2 || operands.circles.length !== 1 || operands.lines.length !== 1) return null;
  const circle = operands.circles[0];
  const [a, b] = lineEnds(planner.scene, operands.lines[0]);
  const outcome = constructCircleIntersections(planner.scene, circle.id, a, b);
  const already = outcome.ok && outcome.scene === planner.scene;
  return {
    id: 'intersect-circle',
    label: `Построить точки пересечения прямой ${lineName(planner.scene, operands.lines[0])} и окружности`,
    effect: dispatch({ type: 'intersect-circle', id: circle.id, a, b }),
    disabled: !outcome.ok || already,
    hint: outcome.ok
      ? already ? 'Все точки пересечения уже отмечены.' : undefined
      : outcome.reason,
    menu: true,
    several: true,
  };
};

const footOnPlane = derivedPointEntry({
  id: 'foot-plane',
  start: {
    point: 'Построить проекцию на плоскость грани',
    face: 'Построить проекцию точки на эту грань',
  },
  wants: {
    point: { prompt: 'Укажите грань многогранника', accepts: ['face'] },
    face: { prompt: 'Укажите точку, которую проецируем', accepts: ['point'] },
  },
  nextStep: 'построить проекцию на плоскость грани',
  complete: (operands, planner) => {
    if (operands.count !== 2 || operands.points.length !== 1 || operands.faces.length !== 1) return null;
    const point = operands.points[0].id;
    const refs = faceRefsForDisplay(planner.scene, operands.faces[0].ids);
    return {
      def: { kind: 'foot-plane', point, refs },
      label: `Построить проекцию точки ${pointName(planner.scene, point)} на плоскость грани ${faceName(planner.scene, refs)}`,
    };
  },
});

const footOnLine = derivedPointEntry({
  id: 'foot-line',
  start: {
    point: 'Построить проекцию на прямую',
    line: 'Построить проекцию точки на эту прямую',
  },
  wants: {
    point: { prompt: 'Укажите прямую', accepts: ['line'] },
    line: { prompt: 'Укажите точку, которую проецируем', accepts: ['point'] },
  },
  nextStep: 'построить проекцию точки на прямую',
  complete: (operands, planner) => {
    if (operands.count !== 2 || operands.points.length !== 1 || operands.lines.length !== 1) return null;
    const point = operands.points[0].id;
    const line = operands.lines[0];
    const [a, b] = lineEnds(planner.scene, line);
    return {
      def: { kind: 'foot-line', point, a, b },
      label: `Построить проекцию точки ${pointName(planner.scene, point)} на прямую ${lineName(planner.scene, line)}`,
    };
  },
});

const reflectInPoint = derivedPointEntry({
  id: 'reflect-point',
  start: { point: 'Построить точку, симметричную относительно точки' },
  wants: { point: { prompt: 'Укажите центр симметрии', accepts: ['point'] } },
  nextStep: 'построить точку, симметричную относительно другой точки',
  complete: (operands, planner) => {
    // The order of the two says which is which, and the finished label says it out loud:
    // the object the action started from is reflected, the one named after it is the centre.
    if (operands.count !== 2 || operands.points.length !== 2) return null;
    const point = operands.points[0].id;
    const center = operands.points[1].id;
    return {
      def: { kind: 'reflect-point', point, center },
      label: `Построить точку, симметричную ${pointName(planner.scene, point)} относительно точки ${pointName(planner.scene, center)}`,
    };
  },
});

const reflectInPlane = derivedPointEntry({
  id: 'reflect-plane',
  start: {
    point: 'Построить точку, симметричную относительно плоскости грани',
    face: 'Построить точку, симметричную относительно этой грани',
  },
  wants: {
    point: { prompt: 'Укажите грань многогранника', accepts: ['face'] },
    face: { prompt: 'Укажите точку, которую отражаем', accepts: ['point'] },
  },
  nextStep: 'построить точку, симметричную относительно плоскости грани',
  complete: (operands, planner) => {
    if (operands.count !== 2 || operands.points.length !== 1 || operands.faces.length !== 1) return null;
    const point = operands.points[0].id;
    const refs = faceRefsForDisplay(planner.scene, operands.faces[0].ids);
    return {
      def: { kind: 'reflect-plane', point, refs },
      label: `Построить точку, симметричную ${pointName(planner.scene, point)} относительно плоскости грани ${faceName(planner.scene, refs)}`,
    };
  },
});

/**
 * The two questions a pair asks rather than builds. `pairTask` is the one semantic rule
 * for them, and the replacement question is the one every fast route into a task asks.
 */
function taskEntry(spec: {
  id: string;
  kind: 'angle-lines' | 'distance-point-plane';
  start: Partial<Record<OperandKind, string>>;
  wants: Partial<Record<OperandKind, { prompt: string; accepts: readonly OperandKind[] }>>;
  nextStep: string;
}): Entry {
  return (operands, planner) => {
    if (operands.count === 1) {
      const kind = operands.anchorKind;
      const start = kind ? spec.start[kind] : undefined;
      const wants = kind ? spec.wants[kind] : undefined;
      if (!start || !wants) return null;
      if (!canFill(planner, wants.accepts, operands.anchor)) return null;
      return {
        id: spec.id,
        label: `${start}…`,
        effect: collect(start, 2, wants.prompt, wants.accepts),
        several: true,
        nextStep: spec.nextStep,
      };
    }
    if (operands.count !== 2) return null;
    const task = pairTask(operands.all, planner.scene);
    if (!task || task.kind !== spec.kind) return null;
    const state = planner.state;
    // Already asked: the task is this one, its fields hold exactly these objects, and the
    // statement has not been rewritten by hand since.
    const prepared = !state.statement.edited
      && state.taskKind === task.kind
      && Object.entries(task.slots).every(([key, ids]) =>
        ids.length === (state.slots[key]?.length ?? 0)
        && ids.every((id, index) => state.slots[key]?.[index] === id));
    return {
      id: spec.id,
      label: prepared ? 'Задача уже задана' : task.label,
      effect: dispatch({ type: 'set-task-from-selection', selections: operands.all }),
      disabled: prepared,
      confirm: taskReplacementConfirmation(state, task.kind) ?? undefined,
      several: true,
    };
  };
}

const angleBetweenLines = taskEntry({
  id: 'task-angle-lines',
  kind: 'angle-lines',
  start: { line: 'Найти угол с другой прямой' },
  wants: { line: { prompt: 'Укажите вторую прямую', accepts: ['line'] } },
  nextStep: 'найти угол с другой прямой',
});

const distanceToPlane = taskEntry({
  id: 'task-distance-point-plane',
  kind: 'distance-point-plane',
  start: {
    point: 'Найти расстояние от этой точки до грани',
    face: 'Найти расстояние от точки до этой грани',
  },
  wants: {
    point: { prompt: 'Укажите грань многогранника', accepts: ['face'] },
    face: { prompt: 'Укажите точку', accepts: ['point'] },
  },
  nextStep: 'найти расстояние до плоскости грани',
});

/**
 * The order the entries stand in, in the inspector and in the menu alike.
 *
 * What is drawn comes before what is asked: a section, an intersection and a derived
 * point all leave a mark on the figure, while the last two replace the task in the right
 * column — a different kind of step, and the one a teacher least expects to happen by
 * accident.
 *
 * **The menu carries the first four and no more.** The inspector's group is where these
 * actions are meant to be found — it is titled, it is on screen from the first click on
 * an object, and it has room for a label that names a whole construction. Marking all ten
 * for the menu as well made a vertex's menu 780 px tall: taller than the drawing it stood
 * over, and unusable on a laptop or a board in portrait. What stays is what a lesson is
 * built from — a section and an intersection point; a projection, a symmetry and the two
 * questions that replace the task live one click further, in the column.
 */
const ENTRIES: readonly Entry[] = [
  sectionByPoints,
  sectionByPair,
  intersectLines,
  intersectCircle,
  footOnPlane,
  footOnLine,
  reflectInPoint,
  reflectInPlane,
  angleBetweenLines,
  distanceToPlane,
];

/**
 * Every action over this set of objects: the ones it can start, or the ones it completes.
 *
 * The scene is resolved lazily and at most once, because a list computed for a single
 * object needs no geometry at all — the status strip and the context menu ask for that
 * list on every render.
 */
export function multiObjectActions(
  context: ObjectActionContext,
  selections: SceneObjectSelections,
): ObjectAction[] {
  const operands = sortOperands(selections);
  if (!operands) return [];
  let resolved: ResolvedScene | null = null;
  const planner: Planner = {
    scene: context.state.scene,
    faces: context.faces,
    state: context.state,
    resolved: () => (resolved ??= resolveScene(context.state.scene)),
  };
  const actions: ObjectAction[] = [];
  for (const entry of ENTRIES) {
    const action = entry(operands, planner);
    if (action) actions.push(action);
  }
  return actions;
}

/**
 * The action a started request belongs to, planned against what has been named so far.
 *
 * The workspace keeps only the action's id: everything the request bar shows is recomputed
 * from that id and the objects currently chosen, so a deletion or an undo underneath a
 * half-finished request cannot leave a stale sentence on the screen.
 */
export function collectingAction(
  context: ObjectActionContext,
  id: string,
  selections: SceneObjectSelections,
): { action: ObjectAction; request: OperandRequest } | null {
  const action = multiObjectActions(context, selections).find((candidate) => candidate.id === id);
  if (!action || action.effect.kind !== 'collect') return null;
  return { action, request: action.effect.request };
}

/** The heading both surfaces put above the group, so a teacher sees that it exists. */
export const SEVERAL_OBJECTS_HEADING = 'С другими объектами';

/** Why a chosen set offers nothing: the combinations that do have an action. */
export const NO_SEVERAL_ACTION_HINT =
  'Для этих объектов нет общего действия. Выберите две прямые, прямую и точку, точку и грань или три точки.';
