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
 * - one object — every action that can start from it, opening a capture or a construction form;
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
import { circleGeometryLookup, resolvedCirclePositions } from '../model/circles';
import type { FigureFace } from '../model/figure';
import { edgeKeys } from '../model/parallelPlans';
import { resolveScene } from '../model/resolveScene';
import { routeFacesAdjacent, surfaceRouteFaces } from '../model/surfaceRoute';
import { faceName, faceRefsForDisplay, pointName } from '../model/sceneNames';
import { canonicalFaceKey, findPointByDefinition, sectionPlaneRef } from '../model/sceneObjects';
import { SPACE_TARGET, type PointDef, type ResolvedScene, type Scene, type TriangleCentre } from '../model/types';
import { sameSlotValue } from '../solve/types';
import { constructCircleIntersections } from './circleIntersections';
import { constructSphereIntersections } from './sphereIntersections';
import { planFaceTrace } from './faceTraceConstructions';
import { resolvePolyhedra } from '../model/polyhedra';
import { dihedralSubmit, dihedralTitle, planDihedral, type DihedralRequest } from './dihedralConstruction';
import { planLineIntersection } from './lineIntersections';
import {
  coordinateBoxLabel,
  coordinateBoxShape,
  frameProjectionLabel,
  planCoordinateBox,
  planFrameProjection,
} from './coordinateConstructions';
import type { FrameTarget } from '../model/coordinateFrame';
import {
  ALL_COORDINATE_PLANES_STAND,
  planAxisPlanePoint,
  planBisectorPlane,
  planCoordinatePlane,
  planCoordinatePlanes,
  planLinePlanePoint,
  planParallelLineInSpace,
  facePlaneOperand,
  planPerpendicularToPlane,
  planPlaneIntersection,
} from './planeConstructions';
import { planParallelLine, planProjection, planSegmentAlong, type ProjectionSubject, type ProjectionTarget } from './parallelConstructions';
import {
  NOT_A_VECTOR,
  planBisectorFoot,
  planCommonPerpendicular,
  planTriangleCentre,
  planVectorSum,
  triangleCentreLabel,
  vectorEnds,
} from './exactConstructions';
import type { ObjectAction, ObjectActionContext, ObjectActionEffect, OperandRequest } from './objectActions';
import {
  planParallelSectionPair,
  planSectionByDefinition,
  planSectionByPoints,
  planSectionPlane,
  planSectionThrough,
} from './sectionConstructions';
import {
  isLineSelection,
  operandKind,
  pairTask,
  selectionKey,
  type LineSelection,
  type OperandKind,
  type SceneObjectSelection,
  type SceneObjectSelections,
} from './selection';
import { MAX_POLYGON_VERTICES, planPolygon, polygonErrorText, scenePolygons } from '../model/polygons';
import { LEAST_POLYHEDRON_POINTS, MOST_POLYHEDRON_POINTS, planPolyhedron } from './polyhedronConstructions';
import { planTetrahedronBox } from './tetrahedronBox';
import { planPyramidOnBase } from './pyramidConstructions';
import { altitudeBase } from './polyhedronFaces';
import { pyramidAltitudeAction } from './pyramidActions';
import { resolvedPolyhedraOf } from '../model/polyhedra';
import { planTangentPlane } from './tangentPlanes';
import { resolveBodies } from '../model/bodies';
import { taskReplacementConfirmation } from './taskChange';
import { anglePointsOf, LINES_ARE_ONE, LINES_WITHOUT_VERTEX, markLabel, planAngleMark, planLinesMark } from './markConstructions';
import type { Action } from './store';
import { hiddenObjects, selectionAppearsAtStep } from './visibility';
import { sceneComparisonActions } from './sceneComparison';

/** What a click on an object this step cannot take is answered with. */
const REFUSALS: Record<OperandKind, string> = {
  figure: tr('Нужен основной многогранник'),
  polyhedron: tr('Нужен многогранник'),
  body: tr('Нужно круглое тело'),
  point: tr('Нужна точка — вершина фигуры или построенная точка'),
  line: tr('Нужна прямая — ребро фигуры или проведённый отрезок'),
  face: tr('Нужна грань многогранника'),
  'polyhedron-face': tr('Укажите грань выбранного многогранника'),
  circle: tr('Нужна окружность'),
  section: tr('Нужно сечение или плоскость'),
  polygon: tr('Нужен многоугольник'),
  axis: tr('Нужна координатная ось'),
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
  axes: Extract<SceneObjectSelection, { kind: 'axis' }>[];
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
    axes: selections.filter((selection): selection is Extract<SceneObjectSelection, { kind: 'axis' }> => selection.kind === 'axis'),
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
  circularSectionIds: () => readonly string[];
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
    case 'figure':
      return planner.faces.length > 0 && anchor.kind !== 'figure';
    case 'polyhedron':
      return planner.scene.polyhedra.length > (anchor.kind === 'polyhedron' ? 1 : 0);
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
    case 'polyhedron-face':
      return resolvedPolyhedraOf(planner.scene).some((body) => body.faces.length > 0);
    case 'circle':
      return planner.scene.circles.length > (anchor.kind === 'circle' ? 1 : 0);
    case 'section':
      // With a polyhedron the operands are its sections; without one, only the planes in space are (a cut of a round body is neither).
      return (
        planner.scene.sections.filter((section) => isSpacePlane(planner.scene)(section) === (planner.faces.length === 0)).length >
        (anchor.kind === 'section' ? 1 : 0)
      );
    case 'polygon':
      return scenePolygons(planner.scene).length > (anchor.kind === 'polygon' ? 1 : 0);
    // An axis is an operand only while it is drawn (D-073); the frame itself is always there.
    case 'axis':
      return planner.state.presentation.flags.axes && anchor.kind !== 'axis';
  }
}

/** The test for a plane in space: a section with no target. */
const isSpacePlane =
  (scene: Scene) =>
  (section: { id: string }): boolean =>
    scene.sections.some((candidate) => candidate.id === section.id && candidate.target === SPACE_TARGET);

/** A plane in space is named where the section of a polyhedron is wanted. */
const NOT_A_BODY_SECTION = tr('Нужно сечение многогранника: плоскость в пространстве здесь не подходит.');

/** An entry shown refused: the objects named are not what it takes. */
const refusedEntry = (id: string, label: string, hint: string): ObjectAction => ({
  id,
  label,
  effect: dispatch(),
  disabled: true,
  hint,
  several: true,
});

const canFill = (planner: Planner, accepts: readonly OperandKind[], anchor: SceneObjectSelection): boolean =>
  accepts.some((kind) => hasOperand(planner, kind, anchor));

/**
 * What a plane construction takes as a plane: a plane in space, the section of any body, and a face of the polyhedron.
 * A section entry takes only the sections of the body it cuts (`hasOperand`), so beside a body the two families do not mix.
 */
const planeKinds = (planner: Planner): readonly OperandKind[] => (planner.faces.length > 0 ? ['section', 'face'] : ['section']);

/** Is there a plane, other than the object in hand, a plane construction could be filled with? */
const hasPlane = (planner: Planner, anchor: SceneObjectSelection): boolean =>
  planner.scene.sections.length > (anchor.kind === 'section' ? 1 : 0) || planner.faces.length > (anchor.kind === 'face' ? 1 : 0);

/** The planes among the chosen objects, each as the id a plane construction reads (`operandPlane`). */
const planeOperands = (operands: Operands, planner: Planner): string[] => [
  ...operands.sections.map((section) => section.id),
  ...operands.faces.map((face) => facePlaneOperand(faceRefsForDisplay(planner.scene, face.ids))),
];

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
  // A section cuts the polyhedron: without one the same three points name a plane in space (`planeByPoints`).
  if (planner.faces.length === 0) return null;
  if (operands.count < 3) {
    if (operands.points.length !== operands.count) return null;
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
  if (planner.faces.length === 0) return null;
  if (operands.count === 1) {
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
  // A plane in space that outlives the polyhedron is no section of it: it is not taken for one.
  if (kind === 'section' && isSpacePlane(planner.scene)(operands.anchor as { id: string })) return null;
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
  if (operands.sections.some(isSpacePlane(planner.scene))) {
    return refusedEntry('section-parallel-plane', tr('Построить сечение параллельно плоскости'), NOT_A_BODY_SECTION);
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

/** A section is selectable as a circle only while its current geometry has a circumference. */
function circularSections(planner: Planner): string[] {
  const sections = planner.scene.sections.filter(
    (section) => section.target !== undefined && section.target !== SPACE_TARGET && !section.hidden,
  );
  if (sections.length === 0) return [];
  const geometry = circleGeometryLookup(planner.scene, resolvedCirclePositions(planner.resolved()));
  return sections.filter((section) => typeof geometry(section.id) !== 'string').map((section) => section.id);
}

/** Where a line meets a circumference, or the chord between two such points. */
function circleLineEntry(chord: boolean): Entry {
  const id = chord ? 'section-chord' : 'intersect-circle';
  return (operands, planner) => {
    const { anchor, anchorKind, count, lines, circles, sections } = operands;
    if (anchorKind !== 'circle' && anchorKind !== 'line' && anchorKind !== 'section') return null;
    const fromSection = sections.length === 1 && planner.circularSectionIds().includes(sections[0].id);
    if (count === 1) {
      if ((anchorKind === 'circle' && !chord) || fromSection) {
        if (!canFill(planner, ['line'], anchor)) return null;
        const title = chord ? tr('Построить хорду сечения') : tr('Пересечение окружности и прямой');
        return {
          id,
          label: chord ? tr('Построить хорду сечения по прямой…') : tr('Построить точки пересечения с прямой…'),
          effect: collect(title, 2, tr('Укажите прямую'), ['line']),
          menu: true,
          several: true,
          nextStep: chord ? tr('построить хорду сечения') : tr('построить точки её пересечения с прямой'),
        };
      }
      if (anchorKind !== 'line') return null;
      const allowedSectionIds = planner.circularSectionIds();
      const accepts: OperandKind[] = [];
      if (!chord && canFill(planner, ['circle'], anchor)) accepts.push('circle');
      if (allowedSectionIds.length > 0) accepts.push('section');
      if (accepts.length === 0) return null;
      const title = chord ? tr('Построить хорду сечения') : tr('Пересечение прямой и окружности');
      const prompt = chord ? tr('Укажите круговое сечение') : tr('Укажите окружность или круговое сечение');
      return {
        id,
        label: chord ? tr('Построить хорду сечения по этой прямой…') : tr('Построить точки пересечения с окружностью…'),
        effect: { kind: 'collect', request: { ...request(title, 2, prompt, accepts), allowedSectionIds, refusal: prompt } },
        menu: !chord,
        several: true,
        nextStep: chord ? tr('построить хорду сечения') : tr('построить точки её пересечения с окружностью'),
      };
    }
    const circle = fromSection ? sections[0] : chord ? undefined : circles[0];
    if (count !== 2 || !circle || lines.length !== 1) return null;
    const [a, b] = lineEnds(planner.scene, lines[0]);
    const outcome = constructCircleIntersections(planner.scene, circle.id, a, b, chord);
    const already = outcome.ok && outcome.scene === planner.scene;
    const line = lineName(planner.scene, lines[0]);
    return {
      id,
      label: chord
        ? tr('Построить хорду сечения по прямой {{0}}', [line])
        : tr('Построить точки пересечения прямой {{0}} и окружности', [line]),
      effect: dispatch({ type: 'intersect-circle', id: circle.id, a, b, ...(chord ? { chord: true as const } : {}) }),
      disabled: !outcome.ok || already,
      hint: outcome.ok
        ? already
          ? chord
            ? tr('Эта хорда уже проведена.')
            : tr('Все точки пересечения уже отмечены.')
          : undefined
        : outcome.reason,
      menu: true,
      several: true,
    };
  };
}

const intersectCircle = circleLineEntry(false);
const sectionChord = circleLineEntry(true);

/** Where the complete line meets the surface of a sphere. */
const intersectSphere: Entry = (operands, planner) => {
  const { anchor, count, lines, all } = operands;
  const isSphere = (id: string) => planner.scene.bodies.some((item) => item.id === id && item.kind === 'sphere' && !item.hidden);
  const title = tr('Пересечение прямой и сферы');
  const id = 'intersect-sphere';
  if (count === 1 && anchor.kind === 'body' && isSphere(anchor.id)) {
    if (!canFill(planner, ['line'], anchor)) return null;
    return {
      id,
      label: tr('Построить точки пересечения с прямой…'),
      effect: collect(title, 2, tr('Укажите прямую'), ['line']),
      menu: true,
      several: true,
      nextStep: tr('построить точки её пересечения с прямой'),
    };
  }
  if (count === 1 && lines.length === 1) {
    const spheres = planner.scene.bodies.filter((item) => item.kind === 'sphere' && !item.hidden);
    if (!spheres.length) return null;
    return {
      id,
      label: tr('Построить точки пересечения со сферой…'),
      effect: {
        kind: 'collect',
        request: {
          ...request(title, 2, tr('Укажите сферу'), ['body']),
          refusal: tr('Укажите сферу'),
          operandKeys: spheres.map((body) => selectionKey({ kind: 'body', id: body.id })),
        },
      },
      menu: true,
      several: true,
      nextStep: tr('построить точки её пересечения со сферой'),
    };
  }
  if (count !== 2 || lines.length !== 1) return null;
  const body = all.find((selection) => selection.kind === 'body');
  if (!body || !isSphere(body.id)) return null;
  const [a, b] = lineEnds(planner.scene, lines[0]);
  const outcome = constructSphereIntersections(planner.scene, body.id, a, b, planner.resolved());
  const already = outcome.ok && outcome.scene === planner.scene;
  const line = lineName(planner.scene, lines[0]);
  return {
    id,
    label:
      outcome.ok && outcome.pointIds.length === 1
        ? tr('Построить точку касания прямой {{0}} и сферы', [line])
        : tr('Построить точки пересечения прямой {{0}} и сферы', [line]),
    effect: dispatch({ type: 'intersect-sphere', id: body.id, a, b }),
    disabled: !outcome.ok || already,
    hint: outcome.ok
      ? already
        ? outcome.pointIds.length === 1
          ? tr('Точка касания уже отмечена.')
          : tr('Все точки пересечения уже отмечены.')
        : undefined
      : outcome.reason,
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
  // Without a body to end a chord on, the line is drawn as an extended segment (D-103).
  const plan = (planner.faces.length === 0 ? planParallelLineInSpace : planParallelLine)(
    planner.scene,
    planner.resolved(),
    planner.faces,
    point,
    line,
  );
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
  if (planner.faces.length === 0 && !hasPlane(planner, operands.anchor)) return null;
  if (kind === 'section' && isSpacePlane(planner.scene)(operands.anchor as { id: string })) return null;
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
      effect: collect(
        subject.title,
        3,
        planner.scene.sections.some(isSpacePlane(planner.scene))
          ? tr('Укажите плоскость проекции')
          : tr('Укажите грань или сечение — плоскость проекции'),
        planner.faces.length > 0 ? ['face', 'section'] : ['section'],
      ),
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

const FOOT_ON_AXIS_START = tr('Построить проекцию точки на эту ось');

const footOnOrdinaryLine = derivedPointEntry({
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

/**
 * The projection onto a line, and onto an axis while the axes are drawn. The axis is the one
 * thing here that is not a line of the scene, so its press is the frame's own planner
 * (`project-onto-frame`): the foot and the dashed perpendicular, one history step (D-102).
 */
const footOnLine: Entry = (operands, planner) => {
  const axesShown = planner.state.presentation.flags.axes;
  if (operands.count === 1) {
    if (operands.anchorKind === 'axis') {
      if (!axesShown || !canFill(planner, ['point'], operands.anchor)) return null;
      return {
        id: 'foot-line',
        label: `${FOOT_ON_AXIS_START}…`,
        effect: collect(FOOT_ON_AXIS_START, 2, tr('Укажите точку, которую проецируем'), ['point']),
        several: true,
        nextStep: tr('построить проекцию точки на ось'),
      };
    }
    if (operands.anchorKind === 'point' && axesShown) {
      const accepts: readonly OperandKind[] = canFill(planner, ['line'], operands.anchor) ? ['line', 'axis'] : ['axis'];
      const title = accepts.length === 2 ? tr('Построить проекцию на прямую или ось') : tr('Построить проекцию на ось');
      return {
        id: 'foot-line',
        label: `${title}…`,
        effect: collect(title, 2, accepts.length === 2 ? tr('Укажите прямую или ось') : tr('Укажите ось'), accepts),
        several: true,
        nextStep: tr('построить проекцию точки на прямую'),
      };
    }
  }
  if (operands.count === 2 && operands.points.length === 1 && operands.axes.length === 1) {
    const point = operands.points[0].id;
    const target: FrameTarget = { kind: 'axis', axis: operands.axes[0].axis };
    const plan = planFrameProjection(planner.scene, planner.resolved(), planner.faces, point, target);
    return {
      id: 'foot-line',
      label: frameProjectionLabel(pointName(planner.scene, point), target),
      effect: dispatch({ type: 'project-onto-frame', point, onto: target }),
      disabled: !plan.ok || plan.done,
      hint: plan.ok ? (plan.done ? plan.message : undefined) : plan.reason,
      several: true,
    };
  }
  return footOnOrdinaryLine(operands, planner);
};

/**
 * A centre of the triangle on three points of the scene — not only on a face. Started at a point, it asks for
 * two more on the drawing; the three named, it is the very point the “+ Add an object” form builds (D-039).
 */
function triangleCentreEntry(spec: { id: string; centre: TriangleCentre; title: string }): Entry {
  return (operands, planner) => {
    if (operands.anchorKind !== 'point' || operands.points.length !== operands.count) return null;
    if (operands.count < 3) {
      if (planner.scene.points.length < 3) return null;
      return {
        id: spec.id,
        label: `${spec.title}…`,
        effect: collect(
          spec.title,
          3,
          operands.count === 1 ? tr('Укажите вторую вершину треугольника') : tr('Укажите третью вершину треугольника'),
          ['point'],
        ),
        several: true,
        nextStep: spec.title.toLowerCase(),
      };
    }
    if (operands.count !== 3) return null;
    const plan = planTriangleCentre(
      planner.scene,
      planner.resolved(),
      spec.centre,
      operands.points.map((point) => point.id),
    );
    if (!plan.ok) {
      const letters = operands.points.map((point) => pointName(planner.scene, point.id)).join('');
      return {
        id: spec.id,
        label: triangleCentreLabel(spec.centre, letters),
        effect: dispatch(),
        disabled: true,
        hint: plan.reason,
        several: true,
      };
    }
    return {
      id: spec.id,
      label: plan.label,
      effect: dispatch({ type: 'add-derived-point', def: plan.def, reveal: true }),
      disabled: plan.built !== null || plan.twin !== null,
      hint: plan.built
        ? tr('Эта точка уже построена: {{0}}.', [displayName(plan.built.name)])
        : plan.twin
          ? tr('Центр совпадает с уже стоящей точкой {{0}}: новая точка не нужна.', [displayName(plan.twin.name)])
          : undefined,
      several: true,
    };
  };
}

const triangleCentroid = triangleCentreEntry({
  id: 'triangle-centroid',
  centre: 'centroid',
  title: tr('Построить центр тяжести треугольника'),
});
const triangleIncentre = triangleCentreEntry({
  id: 'triangle-incentre',
  centre: 'incentre',
  title: tr('Построить центр вписанной окружности треугольника'),
});
const triangleCircumcentre = triangleCentreEntry({
  id: 'triangle-circumcentre',
  centre: 'circumcentre',
  title: tr('Построить центр описанной окружности треугольника'),
});
const triangleOrthocentre = triangleCentreEntry({
  id: 'triangle-orthocentre',
  centre: 'orthocentre',
  title: tr('Построить ортоцентр треугольника'),
});

/**
 * The foot of the bisector of an angle: the vertex first, then a point on each side. The press draws the
 * bisector's segment with it, one history step.
 */
const bisectorFoot: Entry = (operands, planner) => {
  if (operands.anchorKind !== 'point' || operands.points.length !== operands.count) return null;
  if (operands.count < 3) {
    if (planner.scene.points.length < 3) return null;
    const title = tr('Построить биссектрису угла с вершиной в этой точке');
    return {
      id: 'bisector-foot',
      label: `${title}…`,
      effect: collect(
        title,
        3,
        operands.count === 1 ? tr('Укажите точку на одной стороне угла') : tr('Укажите точку на другой стороне угла'),
        ['point'],
      ),
      several: true,
      nextStep: tr('построить биссектрису угла с вершиной в этой точке'),
    };
  }
  if (operands.count !== 3) return null;
  const [at, a, b] = operands.points.map((point) => point.id);
  const plan = planBisectorFoot(planner.scene, planner.resolved(), planner.faces, at, a, b);
  return {
    id: 'bisector-foot',
    label: plan.ok ? plan.label : tr('Построить биссектрису угла'),
    effect: dispatch({ type: 'add-bisector-foot', at, a, b }),
    disabled: !plan.ok || plan.done,
    hint: plan.ok ? (plan.done ? plan.message : undefined) : plan.reason,
    several: true,
  };
};

/** The common perpendicular of two skew lines, started at either one: both feet and the segment between them. */
const commonPerpendicular: Entry = (operands, planner) => {
  if (operands.count === 1) {
    if (operands.anchorKind !== 'line') return null;
    if (!canFill(planner, ['line'], operands.anchor)) return null;
    return {
      id: 'common-perpendicular',
      label: tr('Построить общий перпендикуляр с другой прямой…'),
      effect: collect(tr('Общий перпендикуляр скрещивающихся прямых'), 2, tr('Укажите вторую прямую'), ['line']),
      several: true,
      nextStep: tr('построить общий перпендикуляр с другой прямой'),
    };
  }
  if (operands.count !== 2 || operands.lines.length !== 2) return null;
  const first = lineEnds(planner.scene, operands.lines[0]);
  const second = lineEnds(planner.scene, operands.lines[1]);
  const plan = planCommonPerpendicular(planner.scene, planner.resolved(), planner.faces, first, second);
  return {
    id: 'common-perpendicular',
    label: plan.ok ? plan.label : tr('Построить общий перпендикуляр'),
    effect: dispatch({ type: 'add-common-perpendicular', first, second }),
    disabled: !plan.ok || plan.done,
    hint: plan.ok ? (plan.done ? plan.message : undefined) : plan.reason,
    several: true,
  };
};

/** The sum or the difference of two vectors, started at a vector: the other one is named on the drawing. */
function vectorSumEntry(spec: { id: string; difference: boolean; title: string }): Entry {
  return (operands, planner) => {
    if (operands.anchorKind !== 'line' || operands.lines.length !== operands.count) return null;
    const vectors = operands.lines.map((line) => {
      const [a, b] = lineEnds(planner.scene, line);
      return vectorEnds(planner.scene, a, b);
    });
    if (operands.count === 1) {
      if (!canFill(planner, ['line'], operands.anchor)) return null;
      // A line without an arrowhead has no direction to add: the entry stands refused until the line is made a vector.
      if (vectors[0] === null) {
        return {
          id: spec.id,
          label: `${spec.title}…`,
          effect: dispatch(),
          disabled: true,
          hint: tr('Сначала сделайте эту прямую вектором: «Вектор» в свойствах прямой.'),
          several: true,
        };
      }
      return {
        id: spec.id,
        label: `${spec.title}…`,
        effect: collect(spec.title, 2, tr('Укажите второй вектор'), ['line']),
        several: true,
        nextStep: spec.title.toLowerCase(),
      };
    }
    if (operands.count !== 2) return null;
    const [first, second] = vectors;
    if (first === null || second === null) {
      return { id: spec.id, label: spec.title, effect: dispatch(), disabled: true, hint: NOT_A_VECTOR, several: true };
    }
    const plan = planVectorSum(planner.scene, planner.resolved(), planner.faces, first, second, spec.difference);
    return {
      id: spec.id,
      label: plan.ok ? plan.label : spec.title,
      effect: dispatch({ type: 'add-vector-sum', first, second, ...(spec.difference ? { difference: true as const } : {}) }),
      disabled: !plan.ok || plan.done,
      hint: plan.ok ? (plan.done ? plan.message : undefined) : plan.reason,
      several: true,
    };
  };
}

const vectorSum = vectorSumEntry({ id: 'vector-sum', difference: false, title: tr('Построить сумму с другим вектором') });
const vectorDifference = vectorSumEntry({ id: 'vector-difference', difference: true, title: tr('Построить разность с другим вектором') });

/**
 * The rectangular box on a diagonal between two points (D-102). Started from one point it asks
 * for the other end; with both chosen it is the frame's own planner, so the set, the segment
 * AB's entry and this one word and refuse alike.
 */
const boxOnDiagonal: Entry = (operands, planner) => {
  if (operands.count === 1 && operands.anchorKind === 'point') {
    if (!canFill(planner, ['point'], operands.anchor)) return null;
    const title = tr('Достроить прямоугольный параллелепипед с диагональю до другой точки');
    return {
      id: 'coordinate-box-diagonal',
      label: `${title}…`,
      effect: collect(title, 2, tr('Укажите вторую вершину диагонали'), ['point']),
      several: true,
      nextStep: tr('достроить прямоугольный параллелепипед с диагональю'),
    };
  }
  if (operands.count === 2 && operands.points.length === 2) {
    const box = { kind: 'pair', a: operands.points[0].id, b: operands.points[1].id } as const;
    const plan = planCoordinateBox(planner.scene, planner.resolved(), planner.faces, box);
    return {
      id: 'coordinate-box-diagonal',
      label: coordinateBoxLabel(planner.scene, planner.resolved(), box),
      effect: dispatch({ type: 'complete-coordinate-box', box }),
      disabled: !plan.ok || plan.done,
      hint: plan.ok ? (plan.done ? plan.message : undefined) : plan.reason,
      several: true,
      // Two points that span no figure (the same point, a segment parallel to an axis): a second end that makes it so is not taken.
      ...(coordinateBoxShape(planner.scene, planner.resolved(), box).kind === 'none' ? { refusesOperands: true as const } : {}),
    };
  }
  return null;
};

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

const polygonOnPoints: Entry = (operands, planner) => {
  if (operands.anchorKind !== 'point' || operands.points.length !== operands.count || planner.scene.points.length < 3) return null;
  const title = tr('Построить многоугольник');
  const more = request(title, MAX_POLYGON_VERTICES, tr('Укажите вершины по порядку обхода и нажмите «Готово»'), ['point'], 3);
  if (operands.count < 3) {
    return {
      id: 'polygon-points',
      label: `${title}…`,
      effect: { kind: 'collect', request: more },
      several: true,
      menu: true,
      nextStep: title.toLowerCase(),
    };
  }
  const refs = operands.points.map((point) => point.id);
  const plan = planPolygon(planner.scene, planner.resolved(), refs);
  return {
    id: 'polygon-points',
    label: title,
    effect:
      plan.ok && plan.scene === planner.scene
        ? { kind: 'select', selection: { kind: 'polygon', id: plan.id } }
        : dispatch({ type: 'add-polygon', refs }),
    disabled: !plan.ok,
    hint: plan.ok ? undefined : polygonErrorText(plan.error),
    several: true,
    more,
  };
};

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
    tr('Укажите ещё вершины многогранника, затем нажмите «Готово»'),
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

/** Four points that span a tetrahedron: «Достроить до параллелепипеда». Fewer or more are not its request. */
const completeTetrahedron: Entry = (operands, planner) => {
  if (operands.anchorKind !== 'point' || operands.count !== 4 || operands.points.length !== 4) return null;
  const vertices = operands.points.map((point) => point.id);
  const plan = planTetrahedronBox(planner.scene, planner.resolved(), vertices);
  return {
    id: 'tetrahedron-box',
    label: tr('Достроить до параллелепипеда'),
    effect:
      plan.ok && plan.existing
        ? { kind: 'select', selection: { kind: 'polyhedron', id: plan.id } }
        : dispatch({ type: 'complete-tetrahedron-box', vertices }),
    disabled: !plan.ok,
    hint: plan.ok
      ? plan.existing
        ? tr('Параллелепипед уже построен: нажатие выберет его.')
        : tr(
            'Каждая новая вершина — точка (A + B + C − D) / 2, где D — одна из вершин тетраэдра, а A, B, C — три другие; рёбра тетраэдра станут диагоналями граней параллелепипеда.',
          )
      : plan.reason,
    several: true,
  };
};

/* ───────────────────── planes, lines and points in a scene without a polyhedron ───────────────────── */

/** The plane through three named points; the commonest construction there, as the section is with a polyhedron. */
const planeByPoints: Entry = (operands, planner) => {
  if (operands.anchorKind !== 'point' || operands.points.length !== operands.count) return null;
  if (operands.count < 3) {
    if (planner.scene.points.length < 3) return null;
    return {
      id: 'plane-points',
      label: tr('Построить плоскость по трём точкам…'),
      effect: collect(
        tr('Плоскость по трём точкам'),
        3,
        operands.count === 1 ? tr('Укажите вторую точку плоскости') : tr('Укажите третью точку плоскости'),
        ['point'],
      ),
      menu: true,
      several: true,
      nextStep: tr('построить плоскость по трём точкам'),
    };
  }
  if (operands.count !== 3) return null;
  const plane: [string, string, string] = [operands.points[0].id, operands.points[1].id, operands.points[2].id];
  const plan = planSectionByPoints(planner.scene, planner.resolved(), planner.faces, plane, SPACE_TARGET);
  return {
    id: 'plane-points',
    label: plan.ok ? plan.label : tr('Построить плоскость по трём точкам'),
    effect: dispatch({ type: 'add-section', plane: { refs: plane }, target: SPACE_TARGET }),
    disabled: !plan.ok || plan.existing,
    hint: plan.ok ? (plan.existing ? tr('Такая плоскость уже построена.') : undefined) : plan.reason,
    menu: true,
    several: true,
  };
};

/** The plane a line and a point off it fix, or two lines that are not skew. */
const planeByPair: Entry = (operands, planner) => {
  if (operands.count === 1) {
    if (operands.anchorKind === 'line') {
      return {
        id: 'plane-pair',
        label: tr('Построить плоскость через эту прямую и точку…'),
        effect: collect(tr('Плоскость через прямую и точку'), 2, tr('Укажите точку вне этой прямой или вторую прямую'), ['point', 'line']),
        menu: true,
        several: true,
        nextStep: tr('построить плоскость через эту прямую и точку'),
      };
    }
    if (operands.anchorKind === 'point') {
      if (!canFill(planner, ['line'], operands.anchor)) return null;
      return {
        id: 'plane-pair',
        label: tr('Построить плоскость через эту точку и прямую…'),
        effect: collect(tr('Плоскость через точку и прямую'), 2, tr('Укажите прямую'), ['line']),
        menu: true,
        several: true,
        nextStep: tr('построить плоскость через эту точку и прямую'),
      };
    }
    return null;
  }
  if (operands.count !== 2) return null;
  if (!(operands.lines.length === 2 || (operands.lines.length === 1 && operands.points.length === 1))) return null;
  const plan = planSectionPlane(planner.scene, planner.resolved(), planner.faces, [operands.all[0], operands.all[1]], SPACE_TARGET);
  return {
    id: 'plane-pair',
    label: plan.ok ? plan.label : tr('Построить плоскость'),
    effect: dispatch({ type: 'add-section-from-pair', selections: operands.all }),
    disabled: !plan.ok || plan.existing,
    hint: plan.ok ? (plan.existing ? tr('Такая плоскость уже построена.') : undefined) : plan.reason,
    menu: true,
    several: true,
  };
};

/** The coordinate plane two axes lie in, as a plane in space (D-102, D-103). */
const planeByAxes: Entry = (operands, planner) => {
  if (operands.anchorKind !== 'axis' || operands.axes.length !== operands.count) return null;
  if (operands.count === 1) {
    // An axis is an operand only while it is drawn (D-073); the other two are there whenever the first is.
    if (!planner.state.presentation.flags.axes) return null;
    return {
      id: 'plane-coordinate',
      label: tr('Построить координатную плоскость по двум осям…'),
      effect: collect(tr('Координатная плоскость'), 2, tr('Укажите вторую ось'), ['axis']),
      menu: true,
      several: true,
      nextStep: tr('построить координатную плоскость по двум осям'),
    };
  }
  if (operands.count !== 2) return null;
  const plan = planCoordinatePlane(planner.scene, planner.resolved(), planner.faces, operands.axes[0].axis, operands.axes[1].axis);
  return {
    id: 'plane-coordinate',
    label: plan.ok ? plan.label : tr('Построить координатную плоскость'),
    effect: plan.ok ? dispatch({ type: 'add-section', plane: sectionPlaneRef(plan), target: SPACE_TARGET }) : dispatch(),
    disabled: !plan.ok || plan.existing,
    hint: plan.ok ? (plan.existing ? tr('Такая плоскость уже построена.') : undefined) : plan.reason,
    menu: true,
    several: true,
  };
};

/**
 * «Показать координатные плоскости»: one press builds whichever of Oxy, Oyz, Ozx the scene lacks. It is a command of
 * the scene and not of an object, so the inspector of an axis, the overview and the plane form all ask this one
 * function for its label and its state; with all three standing it is disabled and says so in words.
 */
export function coordinatePlanesAction(context: ObjectActionContext): ObjectAction {
  const scene = context.state.scene;
  const plan = planCoordinatePlanes(scene, resolveScene(scene), context.faces);
  const refusal = !plan.ok ? plan.reason : plan.missing.length === 0 ? ALL_COORDINATE_PLANES_STAND : null;
  return {
    id: 'plane-coordinate-all',
    label: tr('Показать координатные плоскости'),
    effect: refusal === null ? dispatch({ type: 'add-coordinate-planes' }) : dispatch(),
    disabled: refusal !== null,
    ...(refusal !== null ? { hint: refusal } : {}),
    menu: true,
  };
}

/** The same command from an axis: the frame's planes are the next thing an axis leads to. */
const planeFrameAll: Entry = (operands, planner) => {
  if (operands.anchorKind !== 'axis' || operands.count !== 1 || planner.faces.length > 0) return null;
  // An axis is an operand only while it is drawn (D-073).
  if (!planner.state.presentation.flags.axes) return null;
  return coordinatePlanesAction({ state: planner.state, faces: planner.faces });
};

/** The plane through a point parallel to a plane: one in space, the plane of a section or a face. */
const planeParallelPlane: Entry = (operands, planner) => {
  const kind = operands.anchorKind;
  if (kind !== 'point' && kind !== 'section' && kind !== 'face') return null;
  if (operands.count === 1) {
    if (kind === 'point') {
      if (!hasPlane(planner, operands.anchor)) return null;
      return {
        id: 'plane-parallel-plane',
        label: tr('Построить плоскость через эту точку параллельно плоскости…'),
        effect: collect(
          tr('Плоскость через точку параллельно плоскости'),
          2,
          tr('Укажите плоскость, которой параллельна новая'),
          planeKinds(planner),
        ),
        menu: true,
        several: true,
        nextStep: tr('построить плоскость через эту точку параллельно плоскости'),
      };
    }
    if (!canFill(planner, ['point'], operands.anchor)) return null;
    return {
      id: 'plane-parallel-plane',
      label: tr('Построить плоскость параллельно этой через точку…'),
      effect: collect(tr('Плоскость параллельно плоскости'), 2, tr('Укажите точку, через которую пройдёт плоскость'), ['point']),
      several: true,
      nextStep: tr('построить плоскость параллельно этой плоскости'),
    };
  }
  if (operands.count !== 2 || operands.points.length !== 1 || operands.sections.length + operands.faces.length !== 1) return null;
  const { ref, plan } = planSectionThrough(planner.scene, planner.resolved(), planner.faces, operands.all, SPACE_TARGET);
  return {
    id: 'plane-parallel-plane',
    label: plan.ok ? plan.label : tr('Построить плоскость параллельно плоскости'),
    effect: ref ? dispatch({ type: 'add-section', plane: ref, target: SPACE_TARGET }) : dispatch(),
    disabled: !plan.ok || plan.existing,
    hint: plan.ok ? (plan.existing ? tr('Такая плоскость уже построена.') : undefined) : plan.reason,
    several: true,
  };
};

/** The plane through a point perpendicular to a line. */
const planePerpendicularLine: Entry = (operands, planner) => {
  const kind = operands.anchorKind;
  if (kind !== 'point' && kind !== 'line') return null;
  if (operands.count === 1) {
    if (!canFill(planner, [kind === 'point' ? 'line' : 'point'], operands.anchor)) return null;
    return kind === 'point'
      ? {
          id: 'plane-perpendicular-line',
          label: tr('Построить плоскость через эту точку перпендикулярно прямой…'),
          effect: collect(tr('Плоскость через точку перпендикулярно прямой'), 2, tr('Укажите прямую, которой перпендикулярна плоскость'), [
            'line',
          ]),
          several: true,
          nextStep: tr('построить плоскость через эту точку перпендикулярно прямой'),
        }
      : {
          id: 'plane-perpendicular-line',
          label: tr('Построить плоскость через точку перпендикулярно этой прямой…'),
          effect: collect(tr('Плоскость через точку перпендикулярно прямой'), 2, tr('Укажите точку, через которую пройдёт плоскость'), [
            'point',
          ]),
          menu: true,
          several: true,
          nextStep: tr('построить плоскость через точку перпендикулярно этой прямой'),
        };
  }
  if (operands.count !== 2 || operands.points.length !== 1 || operands.lines.length !== 1) return null;
  const [a, b] = lineEnds(planner.scene, operands.lines[0]);
  const ref = { refs: [operands.points[0].id, a, b], form: 'perpendicular-line' } as const;
  const plan = planSectionByDefinition(
    planner.scene,
    planner.resolved(),
    planner.faces,
    { refs: [...ref.refs], form: ref.form },
    SPACE_TARGET,
  );
  return {
    id: 'plane-perpendicular-line',
    label: plan.ok ? plan.label : tr('Построить плоскость перпендикулярно прямой'),
    effect: dispatch({ type: 'add-section', plane: { refs: [...ref.refs], form: ref.form }, target: SPACE_TARGET }),
    disabled: !plan.ok || plan.existing,
    hint: plan.ok ? (plan.existing ? tr('Такая плоскость уже построена.') : undefined) : plan.reason,
    several: true,
  };
};

/**
 * The tangent plane of a round solid. From the body it opens a request whose answer is a press on the surface,
 * which places the point and builds the plane in one step; from a body and a point it is the plane at that point.
 */
const tangentPlaneAtPoint: Entry = (operands, planner) => {
  const bodies = operands.all.filter(
    (selection): selection is Extract<SceneObjectSelection, { kind: 'body' }> => selection.kind === 'body',
  );
  const body = bodies.length === 1 ? planner.scene.bodies.find((candidate) => candidate.id === bodies[0].id) : undefined;
  if (!body || body.kind === 'frustum' || body.hidden) return null;
  if (operands.count === 1) {
    return {
      id: 'tangent-plane-at',
      label: tr('Построить касательную плоскость…'),
      effect: {
        kind: 'collect',
        request: {
          ...request(tr('Касательная плоскость'), 2, tr('Нажмите на поверхность тела: в этой точке построится касательная плоскость'), [
            'point',
          ]),
          refusal: tr('Нажмите на поверхность тела или выберите точку на ней'),
          placesPoint: true,
        },
      },
      several: true,
      nextStep: tr('построить касательную плоскость'),
    };
  }
  if (operands.count !== 2 || operands.points.length !== 1) return null;
  const resolved = planner.resolved();
  const geometry = resolveBodies(planner.scene, resolved).find((candidate) => candidate.id === body.id)?.geometry;
  const plan = geometry ? planTangentPlane(planner.scene, resolved, planner.faces, body, geometry, operands.points[0].id) : null;
  return {
    id: 'tangent-plane-at',
    label: plan?.ok ? plan.label : tr('Построить касательную плоскость'),
    effect: plan?.ok ? dispatch({ type: 'add-section', plane: plan.ref, target: SPACE_TARGET }) : dispatch(),
    disabled: !plan?.ok || plan.existing,
    hint: !plan
      ? tr('Точка не лежит на поверхности тела.')
      : plan.ok
        ? plan.existing
          ? tr('Такая плоскость уже построена.')
          : undefined
        : plan.reason,
    several: true,
  };
};

/** The plane of points equidistant from the ends of a segment. */
const planeBisector: Entry = (operands, planner) => {
  if (operands.anchorKind !== 'point' || operands.points.length !== operands.count) return null;
  const label = tr('Построить серединную плоскость');
  if (operands.count === 1) {
    if (!canFill(planner, ['point'], operands.anchor)) return null;
    return {
      id: 'plane-bisector',
      label: `${label}…`,
      effect: collect(label, 2, tr('Укажите второй конец отрезка'), ['point']),
      several: true,
      nextStep: tr('построить серединную плоскость'),
    };
  }
  if (operands.count !== 2) return null;
  const [a, b] = operands.points.map((point) => point.id);
  const plan = planBisectorPlane(planner.scene, planner.resolved(), planner.faces, a, b);
  return {
    id: 'plane-bisector',
    label,
    effect: dispatch({ type: 'add-bisector-plane', a, b }),
    disabled: !plan.ok || plan.existing,
    hint: !plan.ok ? plan.reason : plan.existing ? tr('Такая плоскость уже построена.') : undefined,
    several: true,
  };
};

/** The foot of the perpendicular from a point to a plane, with the segment. */
const planeProjection: Entry = (operands, planner) => {
  const kind = operands.anchorKind;
  if (kind !== 'point' && kind !== 'section' && kind !== 'face') return null;
  if (operands.count === 1) {
    if (kind === 'point') {
      if (!hasPlane(planner, operands.anchor)) return null;
      return {
        id: 'plane-projection',
        label: tr('Опустить перпендикуляр на плоскость…'),
        effect: collect(tr('Перпендикуляр на плоскость'), 2, tr('Укажите плоскость'), planeKinds(planner)),
        several: true,
        nextStep: tr('опустить перпендикуляр на плоскость'),
      };
    }
    if (!canFill(planner, ['point'], operands.anchor)) return null;
    return {
      id: 'plane-projection',
      label: tr('Опустить на эту плоскость перпендикуляр из точки…'),
      effect: collect(tr('Перпендикуляр на плоскость'), 2, tr('Укажите точку, из которой опускается перпендикуляр'), ['point']),
      several: true,
      nextStep: tr('опустить на эту плоскость перпендикуляр из точки'),
    };
  }
  if (operands.count !== 2 || operands.points.length !== 1 || operands.sections.length + operands.faces.length !== 1) return null;
  const point = operands.points[0].id;
  const [plane] = planeOperands(operands, planner);
  const plan = planPerpendicularToPlane(planner.scene, planner.resolved(), planner.faces, point, plane);
  return {
    id: 'plane-projection',
    label: plan.ok ? plan.label : tr('Опустить перпендикуляр на плоскость'),
    effect: dispatch({ type: 'add-plane-perpendicular', point, plane }),
    disabled: !plan.ok || plan.done,
    hint: plan.ok ? (plan.done ? plan.message : undefined) : plan.reason,
    several: true,
  };
};

const pyramidOnBase: Entry = (operands, planner) => {
  const { anchor, count, points } = operands;
  const accepts: OperandKind[] = [];
  if (planner.scene.sections.some((section) => section.target !== SPACE_TARGET)) accepts.push('section');
  if (scenePolygons(planner.scene).length > 0) accepts.push('polygon');
  if (accepts.length === 0) return null;

  const isBase = (item: SceneObjectSelection): item is Extract<SceneObjectSelection, { kind: 'section' | 'polygon' }> =>
    item.kind === 'polygon' || (item.kind === 'section' && !isSpacePlane(planner.scene)(item));
  const id = 'pyramid-on-base';
  const title = tr('Построить пирамиду');
  const prompt = tr('Укажите многоугольник или многоугольное сечение для основания');
  if (count === 1) {
    if (isBase(anchor) && canFill(planner, ['point'], anchor)) {
      return {
        id,
        label: anchor.kind === 'section' ? tr('Построить пирамиду на этом сечении…') : tr('Построить пирамиду на этом многоугольнике…'),
        effect: collect(title, 2, tr('Укажите вершину пирамиды вне плоскости основания'), ['point']),
        several: true,
        menu: true,
      };
    }
    if (anchor.kind === 'point') {
      return {
        id,
        label: tr('Построить пирамиду с этой вершиной…'),
        effect: collect(title, 2, prompt, accepts),
        several: true,
        menu: true,
      };
    }
    return null;
  }
  if (count !== 2 || points.length !== 1) return null;
  const source = operands.all.find(isBase);
  if (!source) {
    return anchor.kind === 'point' && accepts.includes('section') && operands.sections.length === 1
      ? { ...refusedEntry(id, title, prompt), refusesOperands: true }
      : null;
  }
  const base = { kind: source.kind, id: source.id, apex: points[0].id };
  const plan = planPyramidOnBase(planner.scene, planner.resolved(), planner.faces, base);
  if (!plan.ok) return { ...refusedEntry(id, title, plan.reason), refusesOperands: true };
  return {
    id,
    label: plan.label,
    effect: dispatch({ type: 'add-pyramid-on-base', base }),
    hint: plan.done ? plan.message : undefined,
    several: true,
  };
};

const pyramidAltitude: Entry = (operands, planner) => {
  const { anchor, all, count } = operands;
  if (anchor.kind !== 'polyhedron' || hiddenObjects(planner.state).polyhedra.has(anchor.id)) return null;
  const hull = resolvedPolyhedraOf(planner.scene).find((body) => body.id === anchor.id)?.faces;
  if (!hull?.some((face) => altitudeBase(hull, face.ids))) return null;
  const id = 'pyramid-altitude';
  const title = tr('Построить высоту к грани');
  if (count === 1) {
    return {
      id,
      label: tr('Построить высоту к выбранной грани…'),
      effect: {
        kind: 'collect',
        request: { ...request(title, 2, tr('Укажите грань выбранного многогранника'), ['polyhedron-face']), polyhedronId: anchor.id },
      },
      several: true,
      menu: true,
    };
  }
  const base = all[1];
  if (count !== 2 || base.kind !== 'polyhedron-face') return null;
  if (base.polyhedronId !== anchor.id) {
    return { ...refusedEntry(id, title, tr('Укажите грань выбранного многогранника')), refusesOperands: true };
  }
  const action = pyramidAltitudeAction(planner.scene, planner.faces, base, planner.resolved());
  return action ? { ...action, several: true, ...(action.disabled && { refusesOperands: true }) } : null;
};

/** The point where a line pierces a plane: one in space, the plane of a section or a face. */
const linePlanePoint: Entry = (operands, planner) => {
  const kind = operands.anchorKind;
  if (kind !== 'axis' && kind !== 'line' && kind !== 'section' && kind !== 'face') return null;
  if (operands.count === 1) {
    if (kind === 'line' || kind === 'axis') {
      if (!hasPlane(planner, operands.anchor)) return null;
      return {
        id: 'line-plane-point',
        label: tr('Построить точку пересечения с плоскостью…'),
        effect: collect(tr('Точка пересечения прямой и плоскости'), 2, tr('Укажите плоскость'), planeKinds(planner)),
        menu: true,
        several: true,
        nextStep: tr('построить точку пересечения прямой с плоскостью'),
      };
    }
    const directions = (['line', 'axis'] as const).filter((operand) => hasOperand(planner, operand, operands.anchor));
    if (directions.length === 0) return null;
    const prompt = directions.includes('axis') ? tr('Укажите прямую или ось координат') : tr('Укажите прямую');
    return {
      id: 'line-plane-point',
      label: tr('Построить точку пересечения с прямой…'),
      effect: collect(tr('Точка пересечения прямой и плоскости'), 2, prompt, directions),
      several: true,
      nextStep: tr('построить точку пересечения плоскости с прямой'),
    };
  }
  if (operands.count !== 2 || operands.lines.length + operands.axes.length !== 1 || operands.sections.length + operands.faces.length !== 1)
    return null;
  const [plane] = planeOperands(operands, planner);
  const plan =
    operands.axes.length === 1
      ? planAxisPlanePoint(planner.scene, planner.resolved(), operands.axes[0].axis, plane)
      : planLinePlanePoint(planner.scene, planner.resolved(), lineEnds(planner.scene, operands.lines[0]), plane);
  const built = plan.ok ? findPointByDefinition(planner.scene, plan.def) : null;
  return {
    id: 'line-plane-point',
    label: plan.ok ? plan.label : tr('Построить точку пересечения прямой и плоскости'),
    effect: plan.ok ? dispatch({ type: 'add-derived-point', def: plan.def, reveal: true }) : dispatch(),
    disabled: !plan.ok || built !== null,
    hint: plan.ok ? (built ? tr('Эта точка уже построена: {{0}}.', [displayName(built.name)]) : undefined) : plan.reason,
    several: true,
  };
};

/** The bounded intersection, available from either named operand. */
const facePlaneTrace: Entry = ({ all, count }, planner) => {
  const face = all.find((selection) => selection.kind === 'face' || selection.kind === 'polyhedron-face');
  const plane = all.find((selection) => selection.kind === 'section' && isSpacePlane(planner.scene)(selection));
  const id = 'face-plane-trace';
  const title = tr('Пересечение грани и плоскости');
  if (count === 1) {
    if (face && planner.scene.sections.some(isSpacePlane(planner.scene))) {
      const prompt = tr('Укажите плоскость в пространстве');
      return {
        id,
        label: tr('Построить пересечение этой грани с плоскостью…'),
        effect: {
          kind: 'collect',
          request: { title, total: 2, prompt, refusal: prompt, accepts: ['section'], sectionTarget: SPACE_TARGET },
        },
        menu: true,
        several: true,
      };
    }
    if (plane && (planner.faces.length > 0 || resolvePolyhedra(planner.scene, planner.resolved()).some((body) => body.faces.length > 0))) {
      const prompt = tr('Укажите грань многогранника');
      return {
        id,
        label: tr('Построить пересечение этой плоскости с гранью…'),
        effect: { kind: 'collect', request: { title, total: 2, prompt, refusal: prompt, accepts: ['face', 'polyhedron-face'] } },
        menu: true,
        several: true,
      };
    }
    return null;
  }
  if (count !== 2 || !face || plane?.kind !== 'section') return null;
  const plan = planFaceTrace(planner.scene, planner.resolved(), planner.faces, face, plane.id);
  return {
    id,
    label: plan.ok ? plan.label : tr('Построить пересечение грани и плоскости'),
    effect: dispatch({ type: 'add-face-plane-trace', face, planeId: plane.id }),
    disabled: !plan.ok,
    ...(!plan.ok ? { refusesOperands: true as const } : {}),
    hint: plan.ok ? (plan.done ? plan.message : undefined) : plan.reason,
    several: true,
  };
};

/** The line two planes share: planes in space, the planes of sections and faces. */
const planePlaneLine: Entry = (operands, planner) => {
  const kind = operands.anchorKind;
  if ((kind !== 'section' && kind !== 'face') || operands.sections.length + operands.faces.length !== operands.count) return null;
  if (operands.count === 1) {
    if (!hasPlane(planner, operands.anchor)) return null;
    return {
      id: 'plane-plane-line',
      label: tr('Построить прямую пересечения с другой плоскостью…'),
      effect: collect(tr('Прямая пересечения плоскостей'), 2, tr('Укажите вторую плоскость'), planeKinds(planner)),
      menu: true,
      several: true,
      nextStep: tr('построить прямую пересечения с другой плоскостью'),
    };
  }
  if (operands.count !== 2) return null;
  const [first, second] = planeOperands(operands, planner);
  const plan = planPlaneIntersection(planner.scene, planner.resolved(), planner.faces, first, second);
  return {
    id: 'plane-plane-line',
    label: plan.ok ? plan.label : tr('Построить прямую пересечения плоскостей'),
    effect: dispatch({ type: 'add-plane-intersection', first, second }),
    disabled: !plan.ok || plan.done,
    hint: plan.ok ? (plan.done ? plan.message : undefined) : plan.reason,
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

/* ──────────────────────────── the teacher's marks ──────────────────────────── */

/**
 * Segments marked equal or lines marked parallel: a claim on two lines, started from either of them.
 * The exact model decides it (`planLinesMark`); a false claim is not made but shown refused, in words.
 */
function linesMarkEntry(spec: { id: string; kind: 'equal' | 'parallel'; start: string; prompt: string; nextStep: string }): Entry {
  return (operands, planner) => {
    if (operands.count === 1) {
      if (operands.anchorKind !== 'line' || !canFill(planner, ['line'], operands.anchor)) return null;
      return {
        id: spec.id,
        label: `${spec.start}…`,
        effect: collect(spec.start, 2, spec.prompt, ['line']),
        several: true,
        nextStep: spec.nextStep,
      };
    }
    if (operands.count !== 2 || operands.lines.length !== 2) return null;
    const lines = operands.lines.map((line) => lineEnds(planner.scene, line));
    const plan = planLinesMark(planner.scene, planner.resolved(), spec.kind, lines);
    return {
      id: spec.id,
      label: plan.ok ? markLabel(planner.scene, plan.mark) : spec.start,
      effect: plan.ok ? dispatch({ type: 'add-mark', mark: plan.mark }) : dispatch(),
      disabled: !plan.ok || plan.existing,
      hint: plan.ok ? (plan.existing ? MARK_EXISTS : undefined) : plan.reason,
      several: true,
    };
  };
}

const MARK_EXISTS = tr('Эта отметка уже стоит на чертеже.');

/** From the common edge, use its midpoint and take one point in each half-plane. */
const dihedralAngle: Entry = (operands, planner) => {
  if (!isLineSelection(operands.anchor) || operands.points.length !== operands.count - 1 || operands.count > 3) return null;
  if (planner.scene.points.length < 4) return null;
  if (operands.count < 3) {
    const prompt =
      operands.count === 1 ? tr('Укажите точку первой полуплоскости вне ребра') : tr('Укажите точку второй полуплоскости вне ребра');
    return {
      id: 'dihedral-angle',
      label: `${tr('Построить линейный угол в середине ребра')}…`,
      effect: collect(dihedralTitle, 3, prompt, ['point']),
      several: true,
    };
  }
  const construction: DihedralRequest = {
    edge: lineEnds(planner.scene, operands.anchor),
    vertex: null,
    witnesses: [operands.points[0].id, operands.points[1].id],
  };
  const plan = planDihedral(planner.scene, planner.resolved(), edgeKeys(planner.faces), construction);
  return {
    id: 'dihedral-angle',
    label: dihedralSubmit,
    effect: dispatch({ type: 'add-dihedral-angle', request: construction }),
    disabled: !plan.ok,
    hint: plan.ok ? undefined : plan.reason,
    ...(plan.ok ? {} : { refusesOperands: true as const }),
    several: true,
  };
};

/**
 * An angle marked with arcs or as a right angle, started from a line (the other line of the angle follows) or
 * from a point (the vertex; its two sides follow). The vertex of two lines is their common point.
 */
function angleMarkEntry(spec: {
  id: string;
  kind: 'angle' | 'right-angle';
  startLine: string;
  startPoint: string;
  nextStep: string;
}): Entry {
  return (operands, planner) => {
    if (operands.count === 1) {
      if (operands.anchorKind === 'line') {
        if (!canFill(planner, ['line'], operands.anchor)) return null;
        return {
          id: spec.id,
          label: `${spec.startLine}…`,
          effect: collect(spec.startLine, 2, tr('Укажите вторую прямую, проходящую через ту же точку'), ['line']),
          several: true,
          nextStep: spec.nextStep,
        };
      }
      if (operands.anchorKind !== 'point' || planner.scene.points.length < 3) return null;
      return {
        id: spec.id,
        label: `${spec.startPoint}…`,
        effect: collect(spec.startPoint, 3, tr('Укажите точку на первой стороне угла'), ['point']),
        several: true,
        nextStep: spec.nextStep,
      };
    }
    if (operands.points.length === operands.count && operands.count === 2) {
      return {
        id: spec.id,
        label: `${spec.startPoint}…`,
        effect: collect(spec.startPoint, 3, tr('Укажите точку на второй стороне угла'), ['point']),
        several: true,
      };
    }
    let points: { at: string; a: string; b: string } | null = null;
    if (operands.count === 3 && operands.points.length === 3) {
      points = { at: operands.points[0].id, a: operands.points[1].id, b: operands.points[2].id };
    } else if (operands.count === 2 && operands.lines.length === 2) {
      const found = anglePointsOf(lineEnds(planner.scene, operands.lines[0]), lineEnds(planner.scene, operands.lines[1]));
      if (found === 'one-line' || found === null) {
        return refusedEntry(spec.id, spec.startLine, found === 'one-line' ? LINES_ARE_ONE : LINES_WITHOUT_VERTEX);
      }
      points = found;
    }
    if (!points) return null;
    const plan = planAngleMark(planner.scene, planner.resolved(), spec.kind, points);
    return {
      id: spec.id,
      label: plan.ok ? markLabel(planner.scene, plan.mark) : spec.startPoint,
      effect: plan.ok ? dispatch({ type: 'add-mark', mark: plan.mark }) : dispatch(),
      disabled: !plan.ok || plan.existing,
      hint: plan.ok ? (plan.existing ? MARK_EXISTS : undefined) : plan.reason,
      several: true,
    };
  };
}

const markEqualSegments = linesMarkEntry({
  id: 'mark-equal',
  kind: 'equal',
  start: tr('Отметить равные отрезки'),
  prompt: tr('Укажите отрезок, равный этому'),
  nextStep: tr('отметить равные отрезки'),
});

const markParallelLines = linesMarkEntry({
  id: 'mark-parallel',
  kind: 'parallel',
  start: tr('Отметить параллельные прямые'),
  prompt: tr('Укажите прямую, параллельную этой'),
  nextStep: tr('отметить параллельные прямые'),
});

const markAngle = angleMarkEntry({
  id: 'mark-angle',
  kind: 'angle',
  startLine: tr('Отметить угол между этой и другой прямой'),
  startPoint: tr('Отметить угол с вершиной в этой точке'),
  nextStep: tr('отметить угол'),
});

const markRightAngle = angleMarkEntry({
  id: 'mark-right-angle',
  kind: 'right-angle',
  startLine: tr('Отметить прямой угол между этой и другой прямой'),
  startPoint: tr('Отметить прямой угол с вершиной в этой точке'),
  nextStep: tr('отметить прямой угол'),
});

function surfaceRouteEntry(operands: Operands, planner: Planner): ObjectAction | null {
  const { faces, count } = operands;
  if (count > 2 || faces.length !== count) return null;
  const eligible = surfaceRouteFaces(planner.faces);
  const selected = faces.map((selection) => eligible.find((face) => canonicalFaceKey(face.ids) === canonicalFaceKey(selection.ids)));
  const [first, second] = selected;
  if (!first || (count === 2 && (!second || !routeFacesAdjacent(first, second)))) return null;
  return {
    id: 'surface-route-form',
    label: tr('Построить маршрут по поверхности…'),
    effect: { kind: 'command', command: 'surface-route-form' },
    several: true,
  };
}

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
const ENTRIES: readonly [Entry, ObjectAction['group']][] = [
  [sectionByPoints, 'sections'],
  [sectionByPair, 'sections'],
  [sectionParallelLine, 'sections'],
  [sectionLineParallel, 'sections'],
  [sectionParallelPlane, 'sections'],
  [sectionPairSkew, 'sections'],
  [planeByPoints, 'planes'],
  [planeByPair, 'planes'],
  [planeParallelPlane, 'planes'],
  [planePerpendicularLine, 'planes'],
  [planeBisector, 'planes'],
  [planeByAxes, 'planes'],
  [planeFrameAll, 'planes'],
  [tangentPlaneAtPoint, 'planes'],
  [intersectLines, 'points'],
  [intersectCircle, 'points'],
  [intersectSphere, 'points'],
  [sectionChord, 'lines'],
  [parallelLine, 'lines'],
  [projectAlong, 'points'],
  [segmentAlong, 'lines'],
  [footOnPlane, 'points'],
  [footOnLine, 'points'],
  [reflectInPoint, 'points'],
  [reflectInPlane, 'points'],
  [planeProjection, 'points'],
  [linePlanePoint, 'points'],
  [facePlaneTrace, 'lines'],
  [surfaceRouteEntry, undefined],
  [planePlaneLine, 'lines'],
  [triangleCentroid, 'triangle'],
  [triangleIncentre, 'triangle'],
  [triangleCircumcentre, 'triangle'],
  [triangleOrthocentre, 'triangle'],
  [bisectorFoot, 'triangle'],
  [commonPerpendicular, 'lines'],
  [vectorSum, 'lines'],
  [vectorDifference, 'lines'],
  [polygonOnPoints, 'triangle'],
  [polyhedronOnPoints, 'bodies'],
  [pyramidOnBase, 'bodies'],
  [pyramidAltitude, 'bodies'],
  [completeTetrahedron, 'bodies'],
  [boxOnDiagonal, 'coordinates'],
  [dihedralAngle, 'marks'],
  [markAngle, 'marks'],
  [markRightAngle, 'marks'],
  [markEqualSegments, 'marks'],
  [markParallelLines, 'marks'],
  [angleBetweenLines, 'find'],
  [distanceToPlane, 'find'],
];

/** The entries that build a plane or lean on one: beside a figure they leave the menus (see `multiObjectActions`). */
const PLANE_ENTRIES: ReadonlySet<Entry> = new Set([
  planeByPoints,
  planeByPair,
  planeByAxes,
  planeParallelPlane,
  planePerpendicularLine,
  planeBisector,
  planeProjection,
  linePlanePoint,
  planePlaneLine,
  tangentPlaneAtPoint,
]);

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
  'plane-points',
  'plane-pair',
  'plane-parallel-plane',
  'plane-perpendicular-line',
  'plane-bisector',
  'plane-coordinate',
  'line-plane-point',
  'face-plane-trace',
  'plane-plane-line',
  'intersect-lines',
  'intersect-circle',
  'intersect-sphere',
  'section-chord',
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
  if (selections.some((selection) => selectionAppearsAtStep(context.state, selection) !== null)) return [];
  const operands = sortOperands(selections);
  if (!operands) return [];
  let resolved: ResolvedScene | null = null;
  let sectionIds: readonly string[] | null = null;
  const planner: Planner = {
    scene: context.state.scene,
    faces: context.faces,
    state: context.state,
    resolved: () => (resolved ??= resolveScene(context.state.scene)),
    circularSectionIds: () => (sectionIds ??= circularSections(planner)),
  };
  const actions: ObjectAction[] = [];
  for (const [entry, group] of ENTRIES) {
    const action = entry(operands, planner);
    // Beside a figure the planes stay out of the context menus: a menu taller than the drawing is no menu, and the sections come first there.
    if (action) actions.push({ ...action, group, ...(PLANE_ENTRIES.has(entry) && planner.faces.length > 0 ? { menu: undefined } : {}) });
  }
  return [...actions, ...sceneComparisonActions(context, selections, planner.resolved)];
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
