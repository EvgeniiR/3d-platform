import { tr } from '../i18n/messages';
/**
 * What a teacher can do with this object *together with* another one.
 *
 * One rule governs every such action: **it is offered on the object it starts from**. The
 * button names the whole result — “Construct the intersection point with another line” — and,
 * once pressed, asks for what is still missing by pointing at the drawing. No action lives
 * only behind a selection that happens to have formed in the right combination; the
 * platform used to have exactly that, a button called “Select the second object” which a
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
 * — `planLineIntersection`, `planSectionPlane`, `planSectionByPoints`, `planSectionThrough`,
 * `constructCircleIntersections`, `pairTask` — so this file decides *what is offered* and
 * never *what is built* (D-072).
 */

import { displayName } from '../math/format';
import type { FigureFace } from '../model/figure';
import { resolveScene } from '../model/resolveScene';
import { faceName, faceRefsForDisplay, pointName } from '../model/sceneNames';
import { findPointByDefinition } from '../model/sceneObjects';
import type { PointDef, ResolvedScene, Scene } from '../model/types';
import { sameSlotValue } from '../solve/types';
import { constructCircleIntersections } from './circleIntersections';
import { planLineIntersection } from './lineIntersections';
import { planParallelLine, planProjection, planSegmentAlong, type ProjectionSubject, type ProjectionTarget } from './parallelConstructions';
import type { ObjectAction, ObjectActionContext, ObjectActionEffect, OperandRequest } from './objectActions';
import { planParallelSectionPair, planSectionByPoints, planSectionPlane, planSectionThrough } from './sectionConstructions';
import {
  isLineSelection,
  operandKind,
  pairTask,
  type LineSelection,
  type OperandKind,
  type SceneObjectSelection,
  type SceneObjectSelections,
} from './selection';
import { LEAST_POLYHEDRON_POINTS, MOST_POLYHEDRON_POINTS, planPolyhedron } from './polyhedronConstructions';
import { taskReplacementConfirmation } from './taskChange';
import type { Action } from './store';

/** What a click on an object this step cannot take is answered with. */
const REFUSALS: Record<OperandKind, string> = {
  body: tr('Нужно круглое тело'),
  point: tr('Нужна точка — вершина фигуры или построенная точка'),
  line: tr('Нужна прямая — ребро фигуры или проведённый отрезок'),
  face: tr('Нужна грань многогранника'),
  circle: tr('Нужна окружность грани'),
  section: tr('Нужно сечение'),
};

/**
 * A dispatch. Without actions it is the effect of an entry that is shown refused: the
 * operands name no plane at all, so there is nothing a press could send.
 */
const dispatch = (...actions: Action[]): ObjectActionEffect => ({ kind: 'dispatch', actions });

/** The request an unfinished action opens: what it still wants, and what it will refuse. */
function collect(title: string, total: number, prompt: string, accepts: readonly OperandKind[]): ObjectActionEffect {
  return { kind: 'collect', request: request(title, total, prompt, accepts) };
}

function request(title: string, total: number, prompt: string, accepts: readonly OperandKind[], atLeast?: number): OperandRequest {
  return {
    title,
    total,
    prompt,
    refusal: accepts.map((kind) => REFUSALS[kind]).join('; '),
    accepts,
    ...(atLeast === undefined ? {} : { atLeast }),
  };
}

/* ──────────────────────────── the objects in hand ──────────────────────────── */

/** The chosen objects sorted into the roles an action reads them by. */
interface Operands {
  all: SceneObjectSelections;
  points: Extract<SceneObjectSelection, { kind: 'point' }>[];
  lines: LineSelection[];
  faces: Extract<SceneObjectSelection, { kind: 'face' }>[];
  circles: Extract<SceneObjectSelection, { kind: 'circle' }>[];
  sections: Extract<SceneObjectSelection, { kind: 'section' }>[];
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
    points: selections.filter((selection): selection is Extract<SceneObjectSelection, { kind: 'point' }> => selection.kind === 'point'),
    lines: selections.filter(isLineSelection),
    faces: selections.filter((selection): selection is Extract<SceneObjectSelection, { kind: 'face' }> => selection.kind === 'face'),
    circles: selections.filter((selection): selection is Extract<SceneObjectSelection, { kind: 'circle' }> => selection.kind === 'circle'),
    sections: selections.filter(
      (selection): selection is Extract<SceneObjectSelection, { kind: 'section' }> => selection.kind === 'section',
    ),
    anchor,
    anchorKind: operandKind(anchor),
    count: selections.length,
  };
}

/** The letters a line is called by on the drawing — «AB», in its display traversal. */
function lineName(scene: Scene, line: LineSelection): string {
  return faceRefsForDisplay(scene, line.pointIds)
    .map((id) => pointName(scene, id))
    .join('');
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
    case 'body':
      return planner.scene.bodies.length > (anchor.kind === 'body' ? 1 : 0);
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
    case 'section':
      return planner.scene.sections.length > (anchor.kind === 'section' ? 1 : 0);
  }
}

const canFill = (planner: Planner, accepts: readonly OperandKind[], anchor: SceneObjectSelection): boolean =>
  accepts.some((kind) => hasOperand(planner, kind, anchor));

/**
 * A point built from other objects: the projection onto a face or a line, and the two
 * symmetries. The definition is the very one the “+ Add an object” form writes, so a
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
      hint: built ? tr('Эта точка уже построена: {{0}}.', [displayName(built.name)]) : undefined,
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
      label: tr('Построить сечение по трём точкам…'),
      effect: collect(
        tr('Сечение по трём точкам'),
        3,
        operands.count === 1 ? tr('Укажите вторую точку секущей плоскости') : tr('Укажите третью точку секущей плоскости'),
        ['point'],
      ),
      menu: true,
      several: true,
      nextStep: tr('построить сечение по трём точкам'),
    };
  }
  if (operands.points.length !== 3) return null;
  const plane: [string, string, string] = [operands.points[0].id, operands.points[1].id, operands.points[2].id];
  const plan = planSectionByPoints(planner.scene, planner.resolved(), planner.faces, plane);
  return {
    id: 'section-points',
    label: plan.ok ? plan.label : tr('Построить сечение по трём точкам'),
    effect: dispatch({ type: 'add-section', plane: { refs: plane } }),
    disabled: !plan.ok || plan.existing,
    hint: plan.ok ? (plan.existing ? tr('Такое сечение уже построено.') : undefined) : plan.reason,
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
        label: tr('Построить сечение через эту прямую и точку…'),
        effect: collect(tr('Сечение через прямую и точку'), 2, tr('Укажите точку вне этой прямой или вторую прямую'), ['point', 'line']),
        menu: true,
        several: true,
        nextStep: tr('построить сечение через эту прямую и точку'),
      };
    }
    if (operands.anchorKind === 'point') {
      if (!canFill(planner, ['line'], operands.anchor)) return null;
      return {
        id: 'section-pair',
        label: tr('Построить сечение через эту точку и прямую…'),
        effect: collect(tr('Сечение через точку и прямую'), 2, tr('Укажите прямую'), ['line']),
        menu: true,
        several: true,
        nextStep: tr('построить сечение через эту точку и прямую'),
      };
    }
    return null;
  }
  if (operands.count !== 2) return null;
  const fits = operands.lines.length === 2 || (operands.lines.length === 1 && operands.points.length === 1);
  if (!fits) return null;
  const plan = planSectionPlane(planner.scene, planner.resolved(), planner.faces, [operands.all[0], operands.all[1]]);
  return {
    id: 'section-pair',
    label: plan.ok ? plan.label : tr('Построить сечение плоскостью'),
    effect: dispatch({ type: 'add-section-from-pair', selections: operands.all }),
    disabled: !plan.ok || plan.existing,
    hint: plan.ok ? (plan.existing ? tr('Такое сечение уже построено.') : undefined) : plan.reason,
    menu: true,
    several: true,
  };
};

/**
 * A section through a point and a line the plane is parallel to, or through two points
 * parallel to a line: started at a point, it asks for what is missing on the drawing.
 *
 * Three objects, so the step in the middle has two answers: after a second point only a line
 * completes the plane, after a line either another point or another line does. A set of
 * three points belongs to `sectionByPoints`, and a set that starts at a line belongs to the
 * actions that start there — every entry is offered on the object it starts from.
 */
const sectionParallelLine: Entry = (operands, planner) => {
  if (operands.anchorKind !== 'point') return null;
  if (planner.faces.length === 0) return null;
  const title = tr('Сечение через точку параллельно прямой');
  const label = tr('Построить сечение через эту точку параллельно прямой…');
  const nextStep = tr('построить сечение через эту точку параллельно прямой');
  if (operands.count === 1) {
    if (!canFill(planner, ['point', 'line'], operands.anchor)) return null;
    return {
      id: 'section-parallel-line',
      label,
      effect: collect(title, 3, tr('Укажите вторую точку плоскости или прямую, которой она параллельна'), ['point', 'line']),
      menu: true,
      several: true,
      nextStep,
    };
  }
  if (operands.points.length + operands.lines.length !== operands.count) return null;
  if (operands.count === 2) {
    // The second object decides what the third can be.
    return {
      id: 'section-parallel-line',
      label,
      effect: collect(
        title,
        3,
        operands.points.length === 2
          ? tr('Укажите прямую, которой параллельна плоскость')
          : tr('Укажите вторую точку плоскости или вторую прямую, которой она параллельна'),
        operands.points.length === 2 ? ['line'] : ['point', 'line'],
      ),
      menu: true,
      several: true,
      nextStep,
    };
  }
  if (operands.count !== 3 || operands.lines.length === 0) return null;
  const { ref, plan } = planSectionThrough(planner.scene, planner.resolved(), planner.faces, operands.all);
  return {
    id: 'section-parallel-line',
    label: plan.ok
      ? plan.label
      : operands.lines.length === 2
        ? tr('Построить сечение параллельно двум прямым')
        : tr('Построить сечение параллельно прямой'),
    effect: ref ? dispatch({ type: 'add-section', plane: ref }) : dispatch(),
    disabled: !plan.ok || plan.existing,
    hint: plan.ok ? (plan.existing ? tr('Такое сечение уже построено.') : undefined) : plan.reason,
    menu: true,
    several: true,
  };
};

/** A section through a line, parallel to another line — the two together are skew. */
const sectionLineParallel: Entry = (operands, planner) => {
  if (operands.anchorKind !== 'line') return null;
  if (planner.faces.length === 0) return null;
  if (operands.count === 1) {
    if (!canFill(planner, ['line'], operands.anchor)) return null;
    return {
      id: 'section-line-parallel',
      label: tr('Построить сечение через эту прямую параллельно другой прямой…'),
      effect: collect(tr('Сечение через прямую параллельно другой'), 2, tr('Укажите прямую, которой параллельна плоскость'), ['line']),
      menu: true,
      several: true,
      nextStep: tr('построить сечение через эту прямую параллельно другой прямой'),
    };
  }
  if (operands.count !== 2 || operands.lines.length !== 2) return null;
  const { ref, plan } = planSectionThrough(planner.scene, planner.resolved(), planner.faces, operands.all);
  return {
    id: 'section-line-parallel',
    label: plan.ok ? plan.label : tr('Построить сечение через эту прямую параллельно другой'),
    effect: ref ? dispatch({ type: 'add-section', plane: ref }) : dispatch(),
    disabled: !plan.ok || plan.existing,
    hint: plan.ok ? (plan.existing ? tr('Такое сечение уже построено.') : undefined) : plan.reason,
    menu: true,
    several: true,
  };
};

/**
 * A section parallel to a face or to another section, through a point. The plane is the
 * other one's, so nothing is asked but the point: «параллельно этой грани через точку».
 */
const sectionParallelPlane: Entry = (operands, planner) => {
  const kind = operands.anchorKind;
  if (kind !== 'point' && kind !== 'face' && kind !== 'section') return null;
  if (planner.faces.length === 0) return null;
  if (operands.count === 1) {
    if (kind === 'point') {
      if (!canFill(planner, ['face', 'section'], operands.anchor)) return null;
      return {
        id: 'section-parallel-plane',
        label: tr('Построить сечение через эту точку параллельно плоскости…'),
        effect: collect(
          tr('Сечение через точку параллельно плоскости'),
          2,
          tr('Укажите грань многогранника или сечение — плоскость, которой параллельно сечение'),
          ['face', 'section'],
        ),
        menu: true,
        several: true,
        nextStep: tr('построить сечение через эту точку параллельно плоскости'),
      };
    }
    if (!canFill(planner, ['point'], operands.anchor)) return null;
    return {
      id: 'section-parallel-plane',
      label:
        kind === 'face'
          ? tr('Построить сечение параллельно этой грани через точку…')
          : tr('Построить сечение параллельно этому через точку…'),
      effect: collect(
        kind === 'face' ? tr('Сечение параллельно грани') : tr('Сечение параллельно сечению'),
        2,
        tr('Укажите точку, через которую пройдёт сечение'),
        ['point'],
      ),
      several: true,
      nextStep: kind === 'face' ? tr('построить сечение параллельно этой грани') : tr('построить сечение параллельно этому сечению'),
    };
  }
  if (operands.count !== 2 || operands.points.length !== 1 || operands.faces.length + operands.sections.length !== 1) {
    return null;
  }
  const { ref, plan } = planSectionThrough(planner.scene, planner.resolved(), planner.faces, operands.all);
  return {
    id: 'section-parallel-plane',
    label: plan.ok ? plan.label : tr('Построить сечение параллельно плоскости'),
    effect: ref ? dispatch({ type: 'add-section', plane: ref }) : dispatch(),
    disabled: !plan.ok || plan.existing,
    hint: plan.ok ? (plan.existing ? tr('Такое сечение уже построено.') : undefined) : plan.reason,
    several: true,
  };
};

/** Both parallel planes through a pair of skew lines, in one press. */
const sectionPairSkew: Entry = (operands, planner) => {
  if (operands.anchorKind !== 'line') return null;
  if (planner.faces.length === 0) return null;
  if (operands.count === 1) {
    if (!canFill(planner, ['line'], operands.anchor)) return null;
    return {
      id: 'section-pair-skew',
      label: tr('Построить пару параллельных сечений через эту и скрещивающуюся с ней прямую…'),
      effect: collect(tr('Пара параллельных сечений'), 2, tr('Укажите скрещивающуюся прямую'), ['line']),
      menu: true,
      several: true,
      nextStep: tr('построить пару параллельных сечений через скрещивающиеся прямые'),
    };
  }
  if (operands.count !== 2 || operands.lines.length !== 2) return null;
  const a = lineEnds(planner.scene, operands.lines[0]);
  const b = lineEnds(planner.scene, operands.lines[1]);
  const plan = planParallelSectionPair(planner.scene, planner.resolved(), planner.faces, [a, b]);
  return {
    id: 'section-pair-skew',
    label: plan.ok ? plan.label : tr('Построить пару параллельных сечений'),
    effect: dispatch({ type: 'add-parallel-section-pair', a, b }),
    disabled: !plan.ok || plan.done,
    hint: plan.ok ? (plan.done ? tr('Оба сечения уже построены') : undefined) : plan.reason,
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
      label: tr('Построить точку пересечения с другой прямой…'),
      effect: collect(tr('Точка пересечения прямых'), 2, tr('Укажите вторую прямую'), ['line']),
      menu: true,
      several: true,
      nextStep: tr('построить точку пересечения с другой прямой'),
    };
  }
  if (operands.count !== 2 || operands.lines.length !== 2) return null;
  const plan = planLineIntersection(planner.scene, planner.resolved(), [operands.lines[0], operands.lines[1]]);
  return {
    id: 'intersect-lines',
    label: plan.ok ? plan.label : tr('Построить точку пересечения'),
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
        label: tr('Построить точки пересечения с прямой…'),
        effect: collect(tr('Пересечение окружности и прямой'), 2, tr('Укажите прямую'), ['line']),
        menu: true,
        several: true,
        nextStep: tr('построить точки её пересечения с прямой'),
      };
    }
    if (operands.anchorKind === 'line') {
      if (!canFill(planner, ['circle'], operands.anchor)) return null;
      return {
        id: 'intersect-circle',
        label: tr('Построить точки пересечения с окружностью…'),
        effect: collect(tr('Пересечение прямой и окружности'), 2, tr('Укажите окружность грани'), ['circle']),
        menu: true,
        several: true,
        nextStep: tr('построить точки её пересечения с окружностью'),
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
    label: tr('Построить точки пересечения прямой {{0}} и окружности', [lineName(planner.scene, operands.lines[0])]),
    effect: dispatch({ type: 'intersect-circle', id: circle.id, a, b }),
    disabled: !outcome.ok || already,
    hint: outcome.ok ? (already ? tr('Все точки пересечения уже отмечены.') : undefined) : outcome.reason,
    menu: true,
    several: true,
  };
};

/**
 * A line through a point parallel to another line: its chord of the body, drawn as an
 * ordinary segment. Started at either object, it asks for the other on the drawing.
 */
const parallelLine: Entry = (operands, planner) => {
  const kind = operands.anchorKind;
  if (kind !== 'point' && kind !== 'line') return null;
  if (planner.faces.length === 0) return null;
  if (operands.count === 1) {
    if (!canFill(planner, [kind === 'point' ? 'line' : 'point'], operands.anchor)) return null;
    return kind === 'point'
      ? {
          id: 'parallel-line',
          label: tr('Провести через эту точку прямую, параллельную…'),
          effect: collect(tr('Прямая через точку параллельно прямой'), 2, tr('Укажите прямую, которой параллельна проводимая'), ['line']),
          several: true,
          nextStep: tr('провести через эту точку прямую, параллельную другой'),
        }
      : {
          id: 'parallel-line',
          label: tr('Провести через точку прямую, параллельную этой…'),
          effect: collect(tr('Прямая через точку параллельно прямой'), 2, tr('Укажите точку, через которую пройдёт прямая'), ['point']),
          menu: true,
          several: true,
          nextStep: tr('провести через точку прямую, параллельную этой'),
        };
  }
  if (operands.count !== 2 || operands.points.length !== 1 || operands.lines.length !== 1) return null;
  const point = operands.points[0].id;
  const line = lineEnds(planner.scene, operands.lines[0]);
  const plan = planParallelLine(planner.scene, planner.resolved(), planner.faces, point, line);
  return {
    id: 'parallel-line',
    label: plan.ok ? plan.label : tr('Провести прямую, параллельную данной'),
    effect: dispatch({ type: 'add-parallel-line', point, line }),
    disabled: !plan.ok,
    hint: plan.ok ? undefined : plan.reason,
    several: true,
  };
};

/**
 * The projection of a point, a segment or a section onto a face or a section, along a line.
 * Three objects — what is projected, the direction, the plane — asked for one after another.
 */
const projectAlong: Entry = (operands, planner) => {
  const kind = operands.anchorKind;
  if (kind !== 'point' && kind !== 'line' && kind !== 'section') return null;
  if (planner.faces.length === 0) return null;
  const subject =
    kind === 'point'
      ? { start: tr('Спроектировать точку на плоскость вдоль прямой'), title: tr('Проекция точки вдоль прямой') }
      : kind === 'line'
        ? { start: tr('Спроектировать отрезок на плоскость вдоль прямой'), title: tr('Проекция отрезка вдоль прямой') }
        : { start: tr('Спроектировать сечение на плоскость вдоль прямой'), title: tr('Проекция сечения вдоль прямой') };
  const nextStep =
    kind === 'point'
      ? tr('спроектировать точку на плоскость вдоль прямой')
      : kind === 'line'
        ? tr('спроектировать отрезок на плоскость вдоль прямой')
        : tr('спроектировать сечение на плоскость вдоль прямой');
  if (operands.count === 1) {
    if (!canFill(planner, ['line'], operands.anchor)) return null;
    return {
      id: 'project-along',
      label: `${subject.start}…`,
      effect: collect(subject.title, 3, tr('Укажите прямую, вдоль которой проектируем'), ['line']),
      menu: kind === 'line',
      several: true,
      nextStep,
    };
  }
  const direction = operands.all[1];
  if (!direction || !isLineSelection(direction)) return null;
  if (operands.count === 2) {
    return {
      id: 'project-along',
      label: `${subject.start}…`,
      effect: collect(subject.title, 3, tr('Укажите грань или сечение — плоскость проекции'), ['face', 'section']),
      several: true,
      nextStep,
    };
  }
  const target = operands.all[2];
  if (operands.count !== 3 || (target.kind !== 'face' && target.kind !== 'section')) return null;
  const projected: ProjectionSubject =
    operands.anchor.kind === 'point'
      ? { kind: 'point', id: operands.anchor.id }
      : operands.anchor.kind === 'section'
        ? { kind: 'section', id: operands.anchor.id }
        : { kind: 'segment', ends: lineEnds(planner.scene, operands.anchor as LineSelection) };
  const onto: ProjectionTarget =
    target.kind === 'face' ? { kind: 'face', refs: faceRefsForDisplay(planner.scene, target.ids) } : { kind: 'section', id: target.id };
  const along = lineEnds(planner.scene, direction);
  const plan = planProjection(planner.scene, planner.resolved(), planner.faces, projected, along, onto);
  return {
    id: 'project-along',
    label: plan.ok ? plan.label : subject.start,
    effect: dispatch({ type: 'project-along', subject: projected, along, onto }),
    disabled: !plan.ok || plan.done,
    hint: plan.ok ? (plan.done ? plan.message : undefined) : plan.reason,
    several: true,
  };
};

/** The segment between two lines that is parallel to a third one: P, Q and PQ. */
const segmentAlong: Entry = (operands, planner) => {
  if (operands.anchorKind !== 'line') return null;
  if (operands.count === 1) {
    if (!canFill(planner, ['line'], operands.anchor)) return null;
    return {
      id: 'segment-along',
      label: tr('Построить отрезок между этой и другой прямой параллельно прямой…'),
      effect: collect(tr('Отрезок между прямыми параллельно прямой'), 3, tr('Укажите вторую прямую'), ['line']),
      menu: true,
      several: true,
      nextStep: tr('построить отрезок между этой и другой прямой параллельно прямой'),
    };
  }
  if (operands.lines.length !== operands.count) return null;
  if (operands.count === 2) {
    return {
      id: 'segment-along',
      label: tr('Построить отрезок между этой и другой прямой параллельно прямой…'),
      effect: collect(tr('Отрезок между прямыми параллельно прямой'), 3, tr('Укажите прямую, которой параллелен отрезок'), ['line']),
      several: true,
      nextStep: tr('построить отрезок между этой и другой прямой параллельно прямой'),
    };
  }
  if (operands.count !== 3) return null;
  const [first, second, along] = operands.lines.map((line) => lineEnds(planner.scene, line));
  const plan = planSegmentAlong(planner.scene, planner.resolved(), planner.faces, first, second, along);
  return {
    id: 'segment-along',
    label: plan.ok ? plan.label : tr('Построить отрезок между прямыми параллельно прямой'),
    effect: dispatch({ type: 'add-segment-along', first, second, along }),
    disabled: !plan.ok || plan.done,
    hint: plan.ok ? (plan.done ? plan.message : undefined) : plan.reason,
    several: true,
  };
};

const footOnPlane = derivedPointEntry({
  id: 'foot-plane',
  start: {
    point: tr('Построить проекцию на плоскость грани'),
    face: tr('Построить проекцию точки на эту грань'),
  },
  wants: {
    point: { prompt: tr('Укажите грань многогранника'), accepts: ['face'] },
    face: { prompt: tr('Укажите точку, которую проецируем'), accepts: ['point'] },
  },
  nextStep: tr('построить проекцию на плоскость грани'),
  complete: (operands, planner) => {
    if (operands.count !== 2 || operands.points.length !== 1 || operands.faces.length !== 1) return null;
    const point = operands.points[0].id;
    const refs = faceRefsForDisplay(planner.scene, operands.faces[0].ids);
    return {
      def: { kind: 'foot-plane', point, refs },
      label: tr('Построить проекцию точки {{0}} на плоскость грани {{1}}', [
        pointName(planner.scene, point),
        faceName(planner.scene, refs),
      ]),
    };
  },
});

const footOnLine = derivedPointEntry({
  id: 'foot-line',
  start: {
    point: tr('Построить проекцию на прямую'),
    line: tr('Построить проекцию точки на эту прямую'),
  },
  wants: {
    point: { prompt: tr('Укажите прямую'), accepts: ['line'] },
    line: { prompt: tr('Укажите точку, которую проецируем'), accepts: ['point'] },
  },
  nextStep: tr('построить проекцию точки на прямую'),
  complete: (operands, planner) => {
    if (operands.count !== 2 || operands.points.length !== 1 || operands.lines.length !== 1) return null;
    const point = operands.points[0].id;
    const line = operands.lines[0];
    const [a, b] = lineEnds(planner.scene, line);
    return {
      def: { kind: 'foot-line', point, a, b },
      label: tr('Построить проекцию точки {{0}} на прямую {{1}}', [pointName(planner.scene, point), lineName(planner.scene, line)]),
    };
  },
});

const reflectInPoint = derivedPointEntry({
  id: 'reflect-point',
  start: { point: tr('Построить точку, симметричную относительно точки') },
  wants: { point: { prompt: tr('Укажите центр симметрии'), accepts: ['point'] } },
  nextStep: tr('построить точку, симметричную относительно другой точки'),
  complete: (operands, planner) => {
    // The order of the two says which is which, and the finished label says it out loud:
    // the object the action started from is reflected, the one named after it is the centre.
    if (operands.count !== 2 || operands.points.length !== 2) return null;
    const point = operands.points[0].id;
    const center = operands.points[1].id;
    return {
      def: { kind: 'reflect-point', point, center },
      label: tr('Построить точку, симметричную {{0}} относительно точки {{1}}', [
        pointName(planner.scene, point),
        pointName(planner.scene, center),
      ]),
    };
  },
});

const reflectInPlane = derivedPointEntry({
  id: 'reflect-plane',
  start: {
    point: tr('Построить точку, симметричную относительно плоскости грани'),
    face: tr('Построить точку, симметричную относительно этой грани'),
  },
  wants: {
    point: { prompt: tr('Укажите грань многогранника'), accepts: ['face'] },
    face: { prompt: tr('Укажите точку, которую отражаем'), accepts: ['point'] },
  },
  nextStep: tr('построить точку, симметричную относительно плоскости грани'),
  complete: (operands, planner) => {
    if (operands.count !== 2 || operands.points.length !== 1 || operands.faces.length !== 1) return null;
    const point = operands.points[0].id;
    const refs = faceRefsForDisplay(planner.scene, operands.faces[0].ids);
    return {
      def: { kind: 'reflect-plane', point, refs },
      label: tr('Построить точку, симметричную {{0}} относительно плоскости грани {{1}}', [
        pointName(planner.scene, point),
        faceName(planner.scene, refs),
      ]),
    };
  },
});

/**
 * A polyhedron on chosen points — «многогранник с вершинами в центрах граней куба».
 *
 * The one entry over an open-ended number of objects: it takes points until the teacher says
 * «Готово», so its request carries `atLeast` and `total` is only the platform's limit on the
 * vertices of a body. Started at one point it asks for more; from four points on it is
 * complete and says so, yet keeps the request open (`more`) — the same button serves the
 * inspector of a set chosen with Ctrl/Cmd and the bar over the drawing (D-093).
 *
 * What the points span, or why they span nothing, is `planPolyhedron`'s to say (D-072).
 */
const polyhedronOnPoints: Entry = (operands, planner) => {
  if (operands.anchorKind !== 'point' || operands.points.length !== operands.count) return null;
  const title = tr('Многогранник на точках');
  const more = request(
    title,
    MOST_POLYHEDRON_POINTS,
    tr('Укажите ещё точки многогранника, затем нажмите «Готово»'),
    ['point'],
    LEAST_POLYHEDRON_POINTS,
  );
  if (operands.count < LEAST_POLYHEDRON_POINTS) {
    if (planner.scene.points.length < LEAST_POLYHEDRON_POINTS) return null;
    return {
      id: 'polyhedron-points',
      label: tr('Построить многогранник на точках…'),
      effect: { kind: 'collect', request: more },
      menu: true,
      several: true,
      nextStep: tr('построить многогранник на точках'),
    };
  }
  const plan = planPolyhedron(
    planner.scene,
    planner.resolved(),
    operands.points.map((point) => point.id),
  );
  return {
    id: 'polyhedron-points',
    label: tr('Построить многогранник на этих точках'),
    // An object that already stands on this very set is chosen, not built a second time (D-039).
    effect:
      plan.ok && plan.existing
        ? { kind: 'select', selection: { kind: 'polyhedron', id: plan.id } }
        : dispatch({ type: 'add-polyhedron', refs: operands.points.map((point) => point.id) }),
    disabled: !plan.ok,
    hint: plan.ok ? (plan.existing ? tr('Многогранник {{0}} уже построен: нажатие выберет его.', [plan.letters]) : undefined) : plan.reason,
    more,
    several: true,
  };
};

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
    const prepared =
      !state.statement.edited &&
      state.taskKind === task.kind &&
      Object.entries(task.slots).every(([key, value]) => sameSlotValue(value, state.slots[key]));
    return {
      id: spec.id,
      label: prepared ? tr('Задача уже задана') : task.label,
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
  start: { line: tr('Найти угол с другой прямой') },
  wants: { line: { prompt: tr('Укажите вторую прямую'), accepts: ['line'] } },
  nextStep: tr('найти угол с другой прямой'),
});

const distanceToPlane = taskEntry({
  id: 'task-distance-point-plane',
  kind: 'distance-point-plane',
  start: {
    point: tr('Найти расстояние от этой точки до грани'),
    face: tr('Найти расстояние от точки до этой грани'),
  },
  wants: {
    point: { prompt: tr('Укажите грань многогранника'), accepts: ['face'] },
    face: { prompt: tr('Укажите точку'), accepts: ['point'] },
  },
  nextStep: tr('найти расстояние до плоскости грани'),
});

/**
 * The order the entries stand in, in the inspector and in the menu alike.
 *
 * What is drawn comes before what is asked: a section, an intersection and a derived
 * point all leave a mark on the figure, while the last two replace the task in the right
 * column — a different kind of step, and the one a teacher least expects to happen by
 * accident.
 *
 * **The menu carries the constructions a lesson is built from** (`menu: true`): the sections
 * and the constructions between lines, on the objects a section starts from — a point and a
 * line — and the intersections. It stays clear of what asks for a face, a section or a circle
 * as its subject, of the symmetries and the feet, and of the two questions that replace the
 * task: the inspector's group carries all of these, titled, on screen from the first click on
 * an object, with room for a label that names a whole construction. Marking every entry for
 * the menu once made a vertex's menu 780 px tall — taller than the drawing it stood over, and
 * unusable on a laptop or a board in portrait — so an entry joins the menu only where a
 * sibling already stands there (an edge's menu is then about 740 px at 340 px wide, and scrolls
 * where the window is lower): a section «через …» from a point or a line brings the parallel
 * sections with it, and the intersection of two lines brings the parallel line, the projection
 * along a line and the segment between two lines. The polyhedron on points is a request that
 * starts from a point like the sections do, and is the one entry of the point's menu that builds
 * a body rather than a section.
 */
const ENTRIES: readonly [Entry, NonNullable<ObjectAction['group']>][] = [
  [sectionByPoints, 'sections'],
  [sectionByPair, 'sections'],
  [sectionParallelLine, 'sections'],
  [sectionLineParallel, 'sections'],
  [sectionParallelPlane, 'sections'],
  [sectionPairSkew, 'sections'],
  [intersectLines, 'points'],
  [intersectCircle, 'points'],
  [parallelLine, 'lines'],
  [projectAlong, 'points'],
  [segmentAlong, 'lines'],
  [footOnPlane, 'points'],
  [footOnLine, 'points'],
  [reflectInPoint, 'points'],
  [reflectInPlane, 'points'],
  [polyhedronOnPoints, 'bodies'],
  [angleBetweenLines, 'find'],
  [distanceToPlane, 'find'],
];

/**
 * The constructions a set of objects is chosen for: the sections and the intersections.
 * The rest — a projection, a parallel through a point, a symmetry, the questions — are
 * follow-ups that fit almost any pair, so the status strip never recommends one of them
 * as «the» action of a set.
 */
const LEADING: ReadonlySet<string> = new Set([
  'section-points',
  'section-pair',
  'section-parallel-line',
  'section-line-parallel',
  'section-parallel-plane',
  'section-pair-skew',
  'intersect-lines',
  'intersect-circle',
]);

/** The first ready construction of the set, or null when only follow-ups are ready. */
export function leadingAction(actions: readonly ObjectAction[]): ObjectAction | null {
  return actions.find((action) => !action.disabled && LEADING.has(action.id)) ?? null;
}

/**
 * Every action over this set of objects: the ones it can start, or the ones it completes.
 *
 * The scene is resolved lazily and at most once, because a list computed for a single
 * object needs no geometry at all — the status strip and the context menu ask for that
 * list on every render.
 */
export function multiObjectActions(context: ObjectActionContext, selections: SceneObjectSelections): ObjectAction[] {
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
  for (const [entry, group] of ENTRIES) {
    const action = entry(operands, planner);
    if (action) actions.push({ ...action, group });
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
  if (!action) return null;
  if (action.effect.kind === 'collect') return { action, request: action.effect.request };
  // Complete already, and still taking more: the open-ended request stays until «Готово».
  return action.more ? { action, request: action.more } : null;
}

/** The heading both surfaces put above the group, so a teacher sees that it exists. */

/** Why a chosen set offers nothing: the combinations that do have an action. */
export const NO_SEVERAL_ACTION_HINT = tr(
  'Для этих объектов нет общего действия. Выберите две прямые, прямую и точку, точку и грань или сечение, три точки, две точки и прямую или точку и две прямые.',
);
