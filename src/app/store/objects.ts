/** Handlers for the objects drawn over the figure: segments and edges, circles, round bodies, polyhedra on points, hidden constructions. */
import { tr } from '../../i18n/messages';
import { planFaceTrace, type TraceFace } from '../faceTraceConstructions';
import { planSegment } from '../segmentConstruction';
import { planRayLength, planTriangleByLengths, type RayLength, type TriangleVertexByLengths } from '../lengthConstructions';
import { planPolygonTransform, type PolygonTransform } from '../polygonTransforms';
import { unitVectorsAvailable } from '../../scene/axes';
import { planParallelLineInSpace, planPerpendicularToPlane, planPlaneIntersection } from '../planeConstructions';
import { planCoordinateBox, planFrameProjection, planRadiusVector, type CoordinateBoxRequest } from '../coordinateConstructions';
import type { FrameTarget } from '../../model/coordinateFrame';
import { planRelatedBody, type RelatedBodyRequest } from '../inscribedBodies';
import { describeRemovalOf, dropMissingFromSlots, removalOf } from '../removal';

import { capitalize, displayName } from '../../math/format';
import { constructAuxiliaryCircle, constructCircle, ensureCircleCenter, type CircleConstruction } from '../circleConstructions';
import {
  MAX_POLYGON_NAME_LENGTH,
  describePolygon,
  planPolygon,
  polygonErrorText,
  replaceScenePolygons,
  scenePolygons,
} from '../../model/polygons';
import { planPolygonCentre, planTriangleAltitude, planTriangleSide } from '../polygonConstructions';
import { updatePolyhedron, withoutPolyhedron, withPolyhedron } from '../../model/polyhedra';
import { planBox, planPolyhedron, type BoxRequest } from '../polyhedronConstructions';
import { planTetrahedronBox } from '../tetrahedronBox';
import { planPyramidAltitude, planPyramidOnBase } from '../pyramidConstructions';
import { constructCircleIntersections } from '../circleIntersections';
import { constructSphereIntersections } from '../sphereIntersections';
import { computeFigure } from '../../model/figure';
import { resolveScene } from '../../model/resolveScene';
import { pointName } from '../../model/sceneNames';
import {
  canonicalFaceKey,
  segmentId,
  extendedEdgeStyle,
  extendedSegment,
  updateBody,
  updateCircle,
  withBody,
  withCircle,
  withoutBody,
  withoutCircle,
} from '../../model/sceneObjects';
import { sceneMarks } from '../../model/markDefinition';
import { bodyWord, describeBody, describeCircle, describeMark, describePolyhedron, describeSection } from '../../model/sceneWording';
import {
  SPACE_TARGET,
  type EdgeStyleOverride,
  type NewBody,
  type Scene,
  type CircleDefinition,
  type FaceCircleKind,
  type ScenePolygon,
  type ScenePolyhedron,
  type TriangleCentre,
  type Segment,
} from '../../model/types';
import type { SegmentColor } from '../../scene/palette';
import { sameSlotValue } from '../../solve/types';
import { hasHiddenObjects, withEverythingShown, withHidden, type HideableRef } from '../visibility';
import { isLineSelection, liveSelections, type SceneObjectSelection, type SceneObjectSelections } from '../selection';
import { planLineIntersection } from '../lineIntersections';
import { planTaskConstruction } from '../taskConstruction';
import {
  planParallelLine,
  planProjection,
  planSegmentAlong,
  type ConstructionPlan,
  type ProjectionSubject,
  type ProjectionTarget,
} from '../parallelConstructions';
import { planBisectorFoot, planCommonPerpendicular, planVectorSum, type VectorEnds } from '../exactConstructions';
import { lineHeading, lineNoun, MISSING_LINE_NOUN } from '../segmentNames';
import { builtConstruction, builtObject, builtSectionPair } from './built';
import { edgesOf, hasLiveDefinitionRefs, hasLivePointRefs, liveNewBody, orphanedPoints, withoutPoints } from './common';
import { note, undoable, undoableAs } from './messages';
import type { AppState, Handlers, RepeatableConstructionKind } from './types';

export type ObjectAction =
  | { type: 'transfer-length'; def: RayLength }
  | { type: 'add-triangle-by-lengths'; def: TriangleVertexByLengths }
  | { type: 'add-face-circle'; kind: FaceCircleKind; refs: string[]; reveal?: true }
  | { type: 'add-auxiliary-circle'; definition: Exclude<CircleDefinition, { kind: FaceCircleKind }>; reveal?: true }
  | { type: 'remove-circle'; id: string }
  | { type: 'transform-polygon'; id: string; request: PolygonTransform }
  | { type: 'add-polyhedron'; refs: readonly string[] }
  | { type: 'add-pyramid-on-base'; base: NonNullable<ScenePolyhedron['pyramidBase']> }
  | { type: 'add-pyramid-altitude'; face: Extract<SceneObjectSelection, { kind: 'face' | 'polyhedron-face' }> }
  | { type: 'add-polygon'; refs: readonly string[]; name?: string }
  | { type: 'remove-polygon'; id: string }
  | { type: 'rename-polygon'; id: string; name: string }
  | { type: 'set-polygon-color'; id: string; color: SegmentColor }
  | { type: 'toggle-polygon-bold'; id: string }
  | { type: 'draw-triangle-side'; id: string; a: string; b: string }
  | { type: 'add-triangle-altitude'; id: string; vertex: string }
  | { type: 'add-polygon-centre'; id: string; centre: TriangleCentre }
  /** A cube or a cuboid on a rectangle of the scene: four dependent points and the polyhedron on the eight. */
  | { type: 'add-box'; request: BoxRequest }
  /** The parallelepiped that a tetrahedron's edges are face diagonals of: four new points and the polyhedron on the eight. */
  | { type: 'complete-tetrahedron-box'; vertices: readonly string[] }
  | { type: 'remove-polyhedron'; id: string }
  | { type: 'set-polyhedron-color'; id: string; color: SegmentColor }
  | { type: 'toggle-polyhedron-bold'; id: string }
  /**
   * “Draw through K a line parallel to SC”: the figure's chord along that line is an
   * ordinary segment between two points on the surface (`planParallelLine`). The ends of the
   * line SC come in the order it is named on the drawing.
   */
  /**
   * The foot of the perpendicular from a point to an axis or a coordinate plane, with the dashed
   * perpendicular itself: one history step (D-102).
   */
  | { type: 'project-onto-frame'; point: string; onto: FrameTarget }
  /**
   * The rectangular box of a point and the origin, or of two points as a diagonal, with its edges
   * dashed: the missing vertices and edges, one history step (D-102).
   */
  | { type: 'complete-coordinate-box'; box: CoordinateBoxRequest }
  /**
   * OM = OMx + MxMxy + MxyM as vectors along the box. `unitVectors` asks for the coordinate vectors
   * i, j, k to be shown with it where the axes are drawn and the scale gives them a length: a view
   * switch, so it stays after Undo like any other preparation.
   */
  | { type: 'decompose-radius-vector'; point: string; unitVectors?: true }
  | { type: 'add-parallel-line'; point: string; line: readonly [string, string] }
  /** The line two planes share, through two named common points (D-103). */
  | { type: 'add-plane-intersection'; first: string; second: string }
  | { type: 'add-face-plane-trace'; face: TraceFace; planeId: string }
  /** The foot of the perpendicular from a point to a plane, and the segment. */
  | { type: 'add-plane-perpendicular'; point: string; plane: string }
  /**
   * The projection of a point, segment or section onto a face or onto a section's plane along
   * a line. The section is named by its identifier, not by a copy of the plane: a moved plane
   * is read from the section itself (`planProjection`).
   */
  | {
      type: 'project-along';
      subject: ProjectionSubject;
      along: readonly [string, string];
      onto: ProjectionTarget;
    }
  /** A segment between two lines, parallel to a third: the points P, Q and the segment PQ itself. */
  | {
      type: 'add-segment-along';
      first: readonly [string, string];
      second: readonly [string, string];
      along: readonly [string, string];
    }
  /** The foot of the bisector of the angle `a at b` on the line `ab`, and the bisector's segment. */
  | { type: 'add-bisector-foot'; at: string; a: string; b: string }
  /** The common perpendicular of two skew lines: its two feet and the segment between them. */
  | { type: 'add-common-perpendicular'; first: readonly [string, string]; second: readonly [string, string] }
  /** The sum of two vectors, or their difference: the end, the shifted copy of the second and the arrow of the result. */
  | { type: 'add-vector-sum'; first: VectorEnds; second: VectorEnds; difference?: true }
  | { type: 'add-construction-from-task' }
  | { type: 'intersect-circle'; id: string; a: string; b: string; chord?: true }
  | { type: 'intersect-sphere'; id: string; a: string; b: string }
  /**
   * The intersection point of two chosen lines. The extensions that have to be switched on for
   * it belong to the same press: it is one construction and one undo step.
   */
  | { type: 'intersect-lines'; selections: SceneObjectSelections }
  | { type: 'ensure-circle-center'; id: string }
  | { type: 'construct-circle'; id: string; construction: CircleConstruction; pointId?: string }
  | { type: 'add-body'; body: NewBody; reveal?: true }
  /** A sphere, cylinder or cone inscribed in or circumscribed about its host, with the centres it needs: one history step. */
  | { type: 'construct-related-body'; request: RelatedBodyRequest }
  | { type: 'remove-body'; id: string }
  | { type: 'set-body-color'; id: string; color: SegmentColor }
  | { type: 'toggle-body-bold'; id: string }
  | { type: 'set-circle-color'; id: string; color: SegmentColor }
  | { type: 'toggle-circle-bold'; id: string }
  /** Take a construction off the drawings or put it back on them (D-055). */
  | { type: 'set-object-hidden'; object: HideableRef; hidden: boolean }
  | { type: 'show-all-objects' }
  | { type: 'add-segment'; a: string; b: string; reveal?: true }
  | { type: 'remove-segment'; id: string }
  | { type: 'remove-drawn-segments' }
  | { type: 'reverse-segment'; id: string }
  | { type: 'toggle-segment-extend'; id: string }
  | { type: 'set-segment-color'; id: string; color: SegmentColor }
  | { type: 'toggle-segment-arrow'; id: string }
  | { type: 'toggle-segment-bold'; id: string }
  | { type: 'toggle-segment-dashed'; id: string }
  | { type: 'set-edge-color'; key: string; color: SegmentColor }
  /**
   * A face's colour is its styling, like an edge's, not a construction on top of it (D-030).
   * `color: null` removes the fill: the face returns to the ordinary shading.
   */
  | { type: 'set-face-color'; key: string; color: SegmentColor | null }
  | { type: 'toggle-edge-bold'; key: string }
  | { type: 'toggle-edge-extend'; key: string }
  /**
   * Where the edge's arrowhead sits, or `null` for no arrow.
   *
   * A drawn segment reverses by swapping its own ends; an edge has none of its own — the
   * key is sorted by id — so the end is named. Turning the arrow on, turning it off and
   * turning it round are therefore one action, and the inspector's switch and “Reverse vector” ask for the same thing rather than two rules that can drift (D-072).
   */
  | { type: 'set-edge-arrow'; key: string; to: string | null }
  /** Remember an object construction for the transient context-menu accelerator. */
  | { type: 'remember-construction'; kind: RepeatableConstructionKind };

/** The name of the object being hidden — the very one the inspector, the catalogue and the menu use. */
function describeHideable(scene: Scene, ref: HideableRef): string {
  switch (ref.kind) {
    case 'point':
      return tr('Точка {{0}}', [pointName(scene, ref.id)]);
    case 'segment': {
      const segment = scene.segments.find((item) => item.id === ref.id);
      // Noun and letters both from the one rule: the sentence about hiding this line says
      // the very words the strip, the menu and the catalogue say — “Vector CA”, not
      // “Segment AC” about the same object.
      return segment ? lineHeading(scene, segment) : capitalize(MISSING_LINE_NOUN.one);
    }
    case 'circle': {
      const circle = scene.circles.find((item) => item.id === ref.id);
      return circle ? capitalize(describeCircle(scene, circle)) : tr('Окружность');
    }
    case 'polygon': {
      const polygon = scenePolygons(scene).find((item) => item.id === ref.id);
      return polygon ? capitalize(describePolygon(scene, polygon)) : tr('Многоугольник');
    }
    case 'polyhedron': {
      const polyhedron = scene.polyhedra.find((item) => item.id === ref.id);
      return polyhedron ? capitalize(describePolyhedron(scene, polyhedron)) : tr('Многогранник');
    }
    case 'section': {
      const section = scene.sections.find((item) => item.id === ref.id);
      return section ? capitalize(describeSection(scene, section)) : tr('Сечение');
    }
    case 'body': {
      const body = scene.bodies.find((item) => item.id === ref.id);
      return capitalize(body ? bodyWord(body.kind) : tr('тело'));
    }
    case 'mark': {
      const mark = sceneMarks(scene).find((item) => item.id === ref.id);
      return mark ? capitalize(describeMark(scene, mark)) : tr('Отметка');
    }
  }
}

/**
 * «Точка скрыта», but «отрезок скрыт»: the object's grammatical gender decides the ending.
 *
 * A line has no one gender: “segment” and “vector” are masculine while “line” is
 * feminine, so the ending is asked of the noun the object is actually called by.
 */
const feminine = (scene: Scene, ref: HideableRef): boolean => {
  if (ref.kind === 'point' || ref.kind === 'circle' || ref.kind === 'mark') return true;
  // A plane in space is «плоскость»; a section of a body is «сечение».
  if (ref.kind === 'section') return scene.sections.some((section) => section.id === ref.id && section.target === SPACE_TARGET);
  if (ref.kind !== 'segment') return false;
  const segment = scene.segments.find((item) => item.id === ref.id);
  return (segment ? lineNoun(segment) : MISSING_LINE_NOUN).gender === 'feminine';
};

function editPolygon(state: AppState, id: string, edit: (polygon: ScenePolygon) => ScenePolygon): AppState {
  const polygons = scenePolygons(state.scene);
  const found = polygons.find((polygon) => polygon.id === id);
  if (!found) return state;
  const next = edit(found);
  return next === found
    ? state
    : { ...state, scene: { ...state.scene, polygons: polygons.map((polygon) => (polygon === found ? next : polygon)) } };
}

/** The styling of one segment. The undo snapshot is taken on its own: the scene changed. */
function styleSegment(state: AppState, id: string, change: (segment: Segment) => Segment): AppState {
  const index = state.scene.segments.findIndex((segment) => segment.id === id);
  if (index < 0) return state;
  const next = change(state.scene.segments[index]);
  if (JSON.stringify(next) === JSON.stringify(state.scene.segments[index])) return state;
  const segments = state.scene.segments.slice();
  segments[index] = next;
  return {
    ...state,
    scene: {
      ...state.scene,
      segments,
    },
  };
}

function styleEdge(state: AppState, key: string, change: (style: EdgeStyleOverride) => EdgeStyleOverride): AppState {
  if (!edgesOf(state.scene).has(key)) return state;
  const current = state.scene.edgeStyles.find((style) => style.key === key) ?? { key };
  const next = change(current);
  if (JSON.stringify(next) === JSON.stringify(current)) return state;
  return {
    ...state,
    scene: {
      ...state.scene,
      edgeStyles: [...state.scene.edgeStyles.filter((style) => style.key !== key), next],
    },
  };
}

function removeSegmentsWithOwnedPoints(state: AppState, ids: ReadonlySet<string>): AppState {
  const removed = state.scene.segments.filter((segment) => ids.has(segment.id));
  if (removed.length === 0) return state;

  const remaining = state.scene.segments.filter((segment) => !ids.has(segment.id));
  const candidates = new Set(
    state.scene.points.filter((point) => point.role === 'aux' && point.origin === 'segment').map((point) => point.id),
  );
  const deletable = orphanedPoints(state, remaining, candidates);
  const scene = withoutPoints({ ...state.scene, segments: remaining }, deletable);
  // The loss is named: one line by its own noun and its own name — “Vector CA deleted”,
  // “Line AC deleted” — and several by their number, where the count is of the objects
  // and not of any one of them. What lived only for them — the points made with them, and
  // whatever stood on those — is named after it: its disappearance is the easy one to miss.
  const gone =
    removed.length === 1
      ? `${lineHeading(state.scene, removed[0])} ${lineNoun(removed[0]).removed}`
      : tr('Удалено отрезков: {{0}}', [removed.length]);
  const withThem = describeRemovalOf(removalOf(state, scene, { targets: ids }));
  const alongside = withThem
    ? removed.length === 1
      ? lineNoun(removed[0]).gender === 'feminine'
        ? tr('; вместе с ней: {{0}}', [withThem])
        : tr('; вместе с ним: {{0}}', [withThem])
      : tr('; вместе с ними: {{0}}', [withThem])
    : '';
  return {
    ...state,
    scene,
    slots: dropMissingFromSlots(state, scene),
    message: undoable(`${gone}${alongside}`),
  };
}

/**
 * The line through a point parallel to a line, the projection along a line and the segment
 * between two lines: one history step each, and the planners are the ones the buttons
 * asked (D-072). A plan that builds nothing is answered with its sentence and hands over
 * the point that already stands there.
 */
const planConstruction = (
  state: AppState,
  action: Extract<
    ObjectAction,
    {
      type:
        | 'add-parallel-line'
        | 'project-along'
        | 'add-segment-along'
        | 'add-bisector-foot'
        | 'add-common-perpendicular'
        | 'add-vector-sum'
        | 'project-onto-frame'
        | 'complete-coordinate-box'
        | 'add-plane-intersection'
        | 'add-plane-perpendicular'
        | 'add-pyramid-altitude'
        | 'add-pyramid-on-base';
    }
  >,
): AppState => {
  const resolved = resolveScene(state.scene);
  const faces = computeFigure(state.scene, resolved).faces;
  const known = (ids: readonly string[]) => ids.every((id) => state.scene.points.some((point) => point.id === id));
  let plan: ConstructionPlan;
  if (action.type === 'project-onto-frame') {
    if (!known([action.point])) return state;
    plan = planFrameProjection(state.scene, resolved, faces, action.point, action.onto);
  } else if (action.type === 'complete-coordinate-box') {
    const { box } = action;
    if (!known(box.kind === 'point' ? [box.point] : [box.a, box.b])) return state;
    plan = planCoordinateBox(state.scene, resolved, faces, box);
  } else if (action.type === 'add-plane-intersection') {
    plan = planPlaneIntersection(state.scene, resolved, faces, action.first, action.second);
  } else if (action.type === 'add-plane-perpendicular') {
    if (!known([action.point])) return state;
    plan = planPerpendicularToPlane(state.scene, resolved, faces, action.point, action.plane);
  } else if (action.type === 'add-pyramid-on-base') {
    plan = planPyramidOnBase(state.scene, resolved, faces, action.base);
  } else if (action.type === 'add-pyramid-altitude') {
    plan = planPyramidAltitude(state.scene, resolved, faces, action.face);
  } else if (action.type === 'add-parallel-line') {
    if (!known([action.point, ...action.line])) return state;
    plan =
      faces.length === 0
        ? planParallelLineInSpace(state.scene, resolved, faces, action.point, action.line)
        : planParallelLine(state.scene, resolved, faces, action.point, action.line);
  } else if (action.type === 'add-bisector-foot') {
    if (!known([action.at, action.a, action.b])) return state;
    plan = planBisectorFoot(state.scene, resolved, faces, action.at, action.a, action.b);
  } else if (action.type === 'add-common-perpendicular') {
    if (!known([...action.first, ...action.second])) return state;
    plan = planCommonPerpendicular(state.scene, resolved, faces, action.first, action.second);
  } else if (action.type === 'add-vector-sum') {
    if (!known([...action.first, ...action.second])) return state;
    plan = planVectorSum(state.scene, resolved, faces, action.first, action.second, action.difference === true);
  } else if (action.type === 'add-segment-along') {
    if (!known([...action.first, ...action.second, ...action.along])) return state;
    plan = planSegmentAlong(state.scene, resolved, faces, action.first, action.second, action.along);
  } else {
    const { subject, onto } = action;
    const alive =
      known(action.along) &&
      (subject.kind === 'point'
        ? known([subject.id])
        : subject.kind === 'segment'
          ? known(subject.ends)
          : state.scene.sections.some((section) => section.id === subject.id)) &&
      (onto.kind === 'section' ? state.scene.sections.some((section) => section.id === onto.id) : known(onto.refs));
    if (!alive) return state;
    plan = planProjection(state.scene, resolved, faces, subject, action.along, onto);
  }
  if (!plan.ok) return { ...state, message: note(plan.reason) };
  return builtConstruction(state, plan);
};

export const objectHandlers: Handlers<ObjectAction> = {
  'transfer-length': (state, { def }) => {
    if (!hasLiveDefinitionRefs(state.scene, def)) return state;
    const plan = planRayLength(state.scene, edgesOf(state.scene), def);
    return plan.ok ? builtConstruction(state, plan) : { ...state, message: note(plan.reason) };
  },
  'add-triangle-by-lengths': (state, { def }) => {
    if (!hasLiveDefinitionRefs(state.scene, def)) return state;
    const plan = planTriangleByLengths(state.scene, def);
    return plan.ok ? builtConstruction(state, plan) : { ...state, message: note(plan.reason) };
  },

  'remember-construction': (state, action) => {
    return state.lastConstruction === action.kind ? state : { ...state, lastConstruction: action.kind };
  },

  'add-face-circle': (state, action) => {
    if (!hasLivePointRefs(state.scene, action.refs)) return state;
    // The circle and its centre appear together in one step: the teacher needs both — the
    // point as the foot of the height and the circle as what is visible on the drawing — and
    // they are removed separately.
    const withDrawn = withCircle(state.scene, action.kind, action.refs);
    if (withDrawn === state.scene) return { ...state, message: note(tr('Эта окружность уже построена')) };
    const circle = withDrawn.circles.find((item) => !state.scene.circles.some((previous) => previous.id === item.id))!;
    const centered = ensureCircleCenter(withDrawn, circle.id);
    return {
      ...state,
      scene: centered.ok ? centered.scene : withDrawn,
      message: centered.ok ? null : note(centered.reason),
      created: action.reveal ? { kind: 'circle', id: circle.id } : state.created,
    };
  },

  'add-auxiliary-circle': (state, action) => {
    const built = constructAuxiliaryCircle(state.scene, action.definition);
    if (!built.ok) return { ...state, message: note(built.reason) };
    return {
      ...state,
      scene: built.scene,
      message: built.centerWarning ? note(built.centerWarning) : null,
      created: action.reveal ? { kind: 'circle', id: built.id } : state.created,
    };
  },

  'ensure-circle-center': (state, action) => {
    const centered = ensureCircleCenter(state.scene, action.id);
    return centered.ok ? { ...state, scene: centered.scene, message: null } : { ...state, message: note(centered.reason) };
  },

  'intersect-circle': (state, action) => {
    const outcome = constructCircleIntersections(state.scene, action.id, action.a, action.b, action.chord);
    if (!outcome.ok) return { ...state, message: note(outcome.reason) };
    const [first, second] = outcome.pointIds;
    const firstName = pointName(outcome.scene, first);
    if (action.chord) {
      const id = segmentId(first, second);
      const segment = outcome.scene.segments.find((candidate) => candidate.id === id);
      const message = tr('Построена хорда {{0}}{{1}}', [firstName, pointName(outcome.scene, second)]);
      if (segment) return builtObject(state, outcome.scene, { kind: 'segment', id, pointIds: [segment.a, segment.b] }, message);
      return { ...state, scene: outcome.scene, message: note(message) };
    }
    return {
      ...state,
      scene: outcome.scene,
      message: note(
        second === undefined
          ? tr('Точка пересечения: {{0}}', [firstName])
          : tr('Точки пересечения: {{0}}', [`${firstName}, ${pointName(outcome.scene, second)}`]),
      ),
    };
  },

  'intersect-sphere': (state, action) => {
    const outcome = constructSphereIntersections(state.scene, action.id, action.a, action.b);
    if (!outcome.ok) return { ...state, message: note(outcome.reason) };
    const names = outcome.pointIds.map((id) => displayName(pointName(outcome.scene, id)));
    const message = names.length === 1 ? tr('Точка касания: {{0}}', names) : tr('Точки пересечения: {{0}}', [names.join(', ')]);
    return { ...state, scene: outcome.scene, message: note(message) };
  },

  /**
   * The intersection point of a pair of chosen lines — a construction, not a question: there
   * is nothing to aim at, and it works the same for an edge, a segment and a combination of
   * them. What exactly comes out and why it does not is decided by `planLineIntersection`;
   * here there is only a check that both objects are still on the drawing, and one history step.
   */
  'intersect-lines': (state, action) => {
    const resolved = resolveScene(state.scene);
    const selections = liveSelections(action.selections, state.scene, computeFigure(state.scene, resolved).faces);
    if (selections.length !== 2) return state;
    const [first, second] = selections;
    if (!isLineSelection(first) || !isLineSelection(second)) return state;
    const plan = planLineIntersection(state.scene, resolved, [first, second]);
    if (!plan.ok) return { ...state, message: note(plan.reason) };
    // Nothing was built, but the point the two lines meet at is real and already named:
    // handing it over is the whole answer to «где же она».
    return plan.done
      ? { ...state, message: note(plan.message), created: { kind: 'point', id: plan.pointId } }
      : builtObject(state, plan.scene, { kind: 'point', id: plan.pointId }, plan.message);
  },

  'construct-circle': (state, action) => {
    const outcome = constructCircle(state.scene, action.id, action.construction, action.pointId);
    if (!outcome.ok) return { ...state, message: note(outcome.reason) };
    return outcome.scene === state.scene ? state : { ...state, scene: outcome.scene, message: null };
  },

  'remove-circle': (state, action) => {
    const circle = state.scene.circles.find((candidate) => candidate.id === action.id);
    if (!circle) return state;
    const scene = withoutCircle(state.scene, action.id);
    const slots = dropMissingFromSlots(state, scene);
    const lost = describeRemovalOf(removalOf(state, scene, { targets: [action.id] }));
    const changedTask = Object.entries(state.slots).some(([key, value]) => !sameSlotValue(value, slots[key]));
    return {
      ...state,
      scene,
      slots,
      solved: changedTask ? false : state.solved,
      revealed: changedTask ? 0 : state.revealed,
      activeStepId: changedTask ? null : state.activeStepId,
      message: undoable(
        tr('{{0}} удалена{{1}}', [capitalize(describeCircle(state.scene, circle)), lost ? tr('; вместе с ней: {{0}}', [lost]) : '']),
      ),
    };
  },

  /**
   * The press of a construction task, «Построить … на чертеже»: what `planTaskConstruction`
   * plans for the task's own fields — the panel asked the same function whether to offer it
   * (D-072). Nothing else builds a task's construction: revealing the answer draws it only
   * as cues.
   */
  'add-construction-from-task': (state) => {
    const resolved = resolveScene(state.scene);
    const faces = computeFigure(state.scene, resolved).faces;
    const built = planTaskConstruction(state.scene, resolved, faces, state.taskKind, state.slots);
    if (!built) return state;
    const { plan } = built;
    if (!plan.ok) return { ...state, message: note(plan.reason) };
    if ('sections' in plan) return builtSectionPair(state, plan);
    return builtConstruction(state, plan);
  },

  'project-onto-frame': planConstruction,

  'complete-coordinate-box': planConstruction,

  'decompose-radius-vector': (state, action) => {
    if (!state.scene.points.some((point) => point.id === action.point)) return state;
    const resolved = resolveScene(state.scene);
    const plan = planRadiusVector(state.scene, resolved, computeFigure(state.scene, resolved).faces, action.point);
    if (!plan.ok) return { ...state, message: note(plan.reason) };
    const built = builtConstruction(state, plan);
    const { flags } = state.presentation;
    if (plan.done || !action.unitVectors || flags.unitVectors || !flags.axes || !unitVectorsAvailable(state.scale)) return built;
    return {
      ...built,
      presentation: { ...state.presentation, flags: { ...flags, unitVectors: true } },
      message: built.message && { ...built.message, text: `${built.message.text}. ${tr('Показаны координатные векторы i, j, k')}` },
    };
  },

  'add-parallel-line': planConstruction,
  'add-plane-intersection': planConstruction,
  'add-face-plane-trace': (state, action) => {
    const resolved = resolveScene(state.scene);
    const plan = planFaceTrace(state.scene, resolved, computeFigure(state.scene, resolved).faces, action.face, action.planeId);
    return plan.ok ? builtConstruction(state, plan) : { ...state, message: note(plan.reason) };
  },
  'add-plane-perpendicular': planConstruction,
  'add-pyramid-altitude': planConstruction,
  'add-pyramid-on-base': planConstruction,

  'project-along': planConstruction,

  'add-segment-along': planConstruction,
  'add-bisector-foot': planConstruction,
  'add-common-perpendicular': planConstruction,
  'add-vector-sum': planConstruction,

  'add-body': (state, action) => {
    if (!liveNewBody(state.scene, action.body)) return state;
    const scene = withBody(state.scene, action.body);
    if (scene === state.scene) return { ...state, message: note(tr('Такое тело уже построено')) };
    const body = scene.bodies.find((candidate) => !state.scene.bodies.some((previous) => previous.id === candidate.id))!;
    return { ...state, scene, message: null, created: action.reveal ? { kind: 'body', id: body.id } : state.created };
  },

  /*
   * The press of «Вписать шар» and its kin. The planner is the one that worded the button (D-072),
   * so a dispatch that arrives any other way meets the same refusal. A body that already stands
   * there is handed over again, not built twice.
   */
  'construct-related-body': (state, action) => {
    const plan = planRelatedBody(state.scene, action.request);
    if (!plan.ok) return { ...state, message: note(plan.reason) };
    const selection = { kind: 'body', id: plan.bodyId } as const;
    const bodyOf = (scene: Scene) => scene.bodies.find((candidate) => candidate.id === plan.bodyId)!;
    if (plan.existing) {
      return {
        ...state,
        created: selection,
        message: note(tr('{{0}} уже построен', [capitalize(describeBody(state.scene, bodyOf(state.scene)))])),
      };
    }
    return builtObject(state, plan.scene, selection, capitalize(describeBody(plan.scene, bodyOf(plan.scene))));
  },

  'remove-body': (state, action) => {
    const removedBody = state.scene.bodies.find((candidate) => candidate.id === action.id);
    if (!removedBody) return state;
    const scene = withoutBody(state.scene, action.id);
    const slots = dropMissingFromSlots(state, scene);
    const changedTask = Object.entries(state.slots).some(([key, value]) => !sameSlotValue(value, slots[key]));
    const withIt = describeRemovalOf(removalOf(state, scene, { targets: [action.id] }));
    return {
      ...state,
      scene,
      slots,
      solved: changedTask ? false : state.solved,
      revealed: changedTask ? 0 : state.revealed,
      activeStepId: changedTask ? null : state.activeStepId,
      message: undoable(
        tr('{{0}} удалён', [capitalize(bodyWord(removedBody.kind))]) + (withIt ? tr('; вместе с ним: {{0}}', [withIt]) : ''),
      ),
    };
  },

  'set-body-color': (state, action) => {
    const body = state.scene.bodies.find((item) => item.id === action.id);
    if (!body || body.color === action.color) return state;
    return { ...state, scene: updateBody(state.scene, action.id, { color: action.color }) };
  },

  'toggle-body-bold': (state, action) => {
    const body = state.scene.bodies.find((item) => item.id === action.id);
    if (!body) return state;
    return { ...state, scene: updateBody(state.scene, action.id, { bold: !body.bold }) };
  },

  'add-polygon': (state, action) => {
    const plan = planPolygon(state.scene, resolveScene(state.scene), action.refs, action.name);
    if (!plan.ok) return { ...state, message: note(polygonErrorText(plan.error)) };
    const selection = { kind: 'polygon', id: plan.id } as const;
    const polygon = scenePolygons(plan.scene).find((candidate) => candidate.id === plan.id)!;
    const label = capitalize(describePolygon(plan.scene, polygon));
    if (plan.scene === state.scene) {
      return { ...state, created: selection, message: note(tr('{{0}} уже построен', [label])) };
    }
    return builtObject(state, plan.scene, selection, tr('{{0}} построен', [label]));
  },

  'remove-polygon': (state, action) => {
    const polygons = scenePolygons(state.scene);
    const polygon = polygons.find((candidate) => candidate.id === action.id);
    if (!polygon) return state;
    return {
      ...state,
      scene: replaceScenePolygons(
        state.scene,
        polygons.filter((candidate) => candidate.id !== action.id),
      ),
      message: undoable(tr('{{0}} удалён', [capitalize(describePolygon(state.scene, polygon))])),
    };
  },

  'rename-polygon': (state, action) => {
    if (action.name.length > MAX_POLYGON_NAME_LENGTH) return { ...state, message: note(polygonErrorText('name')) };
    const name = action.name.trim() ? action.name : undefined;
    return editPolygon(state, action.id, (polygon) => {
      if (polygon.name === name) return polygon;
      const { name: _oldName, ...rest } = polygon;
      return name === undefined ? rest : { ...rest, name };
    });
  },

  'set-polygon-color': (state, action) =>
    editPolygon(state, action.id, (polygon) => (polygon.color === action.color ? polygon : { ...polygon, color: action.color })),

  'toggle-polygon-bold': (state, action) =>
    editPolygon(state, action.id, (polygon) => {
      const { bold, ...rest } = polygon;
      return bold ? rest : { ...rest, bold: true };
    }),

  'draw-triangle-side': (state, action) => {
    const resolved = resolveScene(state.scene);
    const plan = planTriangleSide(state.scene, resolved, computeFigure(state.scene, resolved).faces, action.id, action.a, action.b);
    return plan.ok ? builtConstruction(state, plan) : { ...state, message: note(plan.reason) };
  },

  'add-polygon-centre': (state, action) => {
    const plan = planPolygonCentre(state.scene, resolveScene(state.scene), action.id, action.centre);
    return plan.ok ? builtConstruction(state, plan) : { ...state, message: note(plan.reason) };
  },

  'add-triangle-altitude': (state, action) => {
    const resolved = resolveScene(state.scene);
    const plan = planTriangleAltitude(state.scene, resolved, computeFigure(state.scene, resolved).faces, action.id, action.vertex);
    return plan.ok ? builtConstruction(state, plan) : { ...state, message: note(plan.reason) };
  },

  /*
   * A polyhedron on chosen points: one step of history, and the object is handed over.
   *
   * Whether the points span one is asked of `planPolyhedron`, the very function that words
   * the button (D-072), so a dispatch that arrives any other way meets the same refusal.
   * The same set asked twice is the same object (D-039): it is handed over again, not built
   * twice, and the status line says so.
   */
  'transform-polygon': (state, action) => {
    const plan = planPolygonTransform(state.scene, resolveScene(state.scene), action.id, action.request);
    if (!plan.ok) return { ...state, message: note(plan.reason) };
    const selection = { kind: 'polygon', id: plan.id } as const;
    if (plan.scene === state.scene) return { ...state, created: selection, message: note(tr('Этот образ уже построен.')) };
    return builtObject(state, plan.scene, selection, tr('Образ построен'));
  },

  'add-polyhedron': (state, action) => {
    const plan = planPolyhedron(state.scene, resolveScene(state.scene), action.refs);
    if (!plan.ok) return { ...state, message: note(plan.reason) };
    const selection = { kind: 'polyhedron', id: plan.id } as const;
    if (plan.existing) {
      return { ...state, created: selection, message: note(tr('Многогранник {{0}} уже построен', [plan.letters])) };
    }
    return builtObject(state, withPolyhedron(state.scene, plan.refs), selection, tr('Многогранник {{0}} построен', [plan.letters]));
  },

  /*
   * A cube or a cuboid on a rectangle: one step of history holds the four new points and the
   * polyhedron. The planner is the one behind the form (D-072); the name of the body is the
   * classifier's, so a request that asked for a cube and built something else says what it built.
   */
  'add-box': (state, action) => {
    const plan = planBox(state.scene, resolveScene(state.scene), action.request);
    if (!plan.ok) return { ...state, message: note(plan.reason) };
    const selection = { kind: 'polyhedron', id: plan.id } as const;
    if (plan.existing) return { ...state, created: selection, message: note(tr('{{0}} уже построен', [capitalize(plan.title)])) };
    return builtObject(state, plan.scene, selection, tr('{{0}} построен', [capitalize(plan.title)]));
  },

  /* One step of history: the four vertices of the completed parallelepiped and the polyhedron on the eight. */
  'complete-tetrahedron-box': (state, action) => {
    const plan = planTetrahedronBox(state.scene, resolveScene(state.scene), action.vertices);
    if (!plan.ok) return { ...state, message: note(plan.reason) };
    const selection = { kind: 'polyhedron', id: plan.id } as const;
    if (plan.existing) return { ...state, created: selection, message: note(tr('{{0}} уже построен', [capitalize(plan.title)])) };
    return builtObject(state, plan.scene, selection, tr('{{0}} построен', [capitalize(plan.title)]));
  },

  /*
   * A polyhedron on points leaves the scene with nothing after it: it owns no points or
   * segments (its edges are derived, D-092), so the removal asks nothing beyond itself.
   */
  'remove-polyhedron': (state, action) => {
    const polyhedron = state.scene.polyhedra.find((candidate) => candidate.id === action.id);
    if (!polyhedron) return state;
    const scene = withoutPolyhedron(state.scene, action.id);
    // A task field that held the object is emptied, and an answer about it is no longer on screen.
    const slots = dropMissingFromSlots(state, scene);
    const withIt = describeRemovalOf(removalOf(state, scene, { targets: [action.id] }));
    const changedTask = Object.entries(state.slots).some(([key, value]) => !sameSlotValue(value, slots[key]));
    return {
      ...state,
      scene,
      slots,
      solved: changedTask ? false : state.solved,
      revealed: changedTask ? 0 : state.revealed,
      activeStepId: changedTask ? null : state.activeStepId,
      message: undoable(
        tr('{{0}} удалён', [capitalize(describePolyhedron(state.scene, polyhedron))]) +
          (withIt ? tr('; вместе с ним: {{0}}', [withIt]) : ''),
      ),
    };
  },

  'set-polyhedron-color': (state, action) => {
    const polyhedron = state.scene.polyhedra.find((item) => item.id === action.id);
    if (!polyhedron || polyhedron.color === action.color) return state;
    return { ...state, scene: updatePolyhedron(state.scene, action.id, { color: action.color }) };
  },

  'toggle-polyhedron-bold': (state, action) => {
    const polyhedron = state.scene.polyhedra.find((item) => item.id === action.id);
    if (!polyhedron) return state;
    return { ...state, scene: updatePolyhedron(state.scene, action.id, { bold: !polyhedron.bold }) };
  },

  'set-circle-color': (state, action) => {
    const circle = state.scene.circles.find((item) => item.id === action.id);
    if (!circle || circle.color === action.color) return state;
    return { ...state, scene: updateCircle(state.scene, action.id, { color: action.color }) };
  },

  'toggle-circle-bold': (state, action) => {
    const circle = state.scene.circles.find((item) => item.id === action.id);
    if (!circle) return state;
    return { ...state, scene: updateCircle(state.scene, action.id, { bold: !circle.bold }) };
  },

  /**
   * Take a construction off the drawings or put it back on them.
   *
   * The field lies on the object itself and so survives saving, a link and a file, while
   * Ctrl+Z removes it like any scene edit. What happens meanwhile to dependent constructions
   * and to an object from the statement is decided by `visibility.ts`, and that decision is
   * one for all three drawings.
   */
  'set-object-hidden': (state, action) => {
    const scene = withHidden(state.scene, action.object, action.hidden);
    if (scene === state.scene) return state;
    return {
      ...state,
      scene,
      message: undoableAs(
        tr('Чертёж'),
        action.hidden
          ? `${describeHideable(state.scene, action.object)} ${feminine(state.scene, action.object) ? tr('скрыта') : action.object.kind === 'section' ? tr('скрыто') : tr('скрыт')}`
          : tr('{{0}} снова на чертеже', [describeHideable(state.scene, action.object)]),
      ),
    };
  },

  'show-all-objects': (state) => {
    if (!hasHiddenObjects(state)) return state;
    return {
      ...state,
      scene: withEverythingShown(state.scene),
      message: undoableAs(tr('Чертёж'), tr('Скрытые построения снова на чертеже')),
    };
  },

  'add-segment': (state, action) => {
    const plan = planSegment(state.scene, resolveScene(state.scene), edgesOf(state.scene), action.a, action.b);
    if (!plan.ok) return state;
    return {
      ...state,
      scene: plan.scene,
      ...(action.reveal
        ? { created: { kind: 'segment' as const, id: plan.id, pointIds: [action.a, action.b] as [string, string] }, message: null }
        : {}),
    };
  },

  'remove-segment': (state, action) => {
    if (state.scene.segments.find((segment) => segment.id === action.id)?.kind === 'edge') {
      return { ...state, message: note(tr('Ребро принадлежит многограннику и не может быть удалено')) };
    }
    return removeSegmentsWithOwnedPoints(state, new Set([action.id]));
  },

  'remove-drawn-segments': (state) => {
    return removeSegmentsWithOwnedPoints(
      state,
      new Set(state.scene.segments.filter((segment) => segment.kind === 'drawn').map((segment) => segment.id)),
    );
  },

  'reverse-segment': (state, action) => {
    return styleSegment(state, action.id, (segment) => ({
      ...segment,
      a: segment.b,
      b: segment.a,
    }));
  },

  'toggle-segment-extend': (state, action) => {
    return styleSegment(state, action.id, (segment) => (segment.extend ? { ...segment, extend: false } : extendedSegment(segment)));
  },

  'set-segment-color': (state, action) => {
    return styleSegment(state, action.id, (s) => ({ ...s, color: action.color }));
  },

  'toggle-segment-arrow': (state, action) => {
    // A vector and a line's extension contradict each other: a vector's end is an arrow,
    // it goes no further.
    return styleSegment(state, action.id, (s) => (s.arrow ? { ...s, arrow: false } : { ...s, arrow: true, extend: false }));
  },

  'toggle-segment-bold': (state, action) => {
    return styleSegment(state, action.id, (s) => ({ ...s, bold: !s.bold }));
  },

  'toggle-segment-dashed': (state, action) => {
    // A polyhedron's side is never dashed by its own style: its dash means "hidden from here" (D-070).
    return styleSegment(state, action.id, (s) => {
      if (s.kind !== 'drawn') return s;
      const { dashed: _dashed, ...rest } = s;
      return s.dashed ? rest : { ...rest, dashed: true };
    });
  },

  'set-edge-color': (state, action) => {
    return styleEdge(state, action.key, (style) => ({ ...style, color: action.color }));
  },

  /**
   * Paint a face or give it the ordinary fill back.
   *
   * Nothing is refused and nothing follows along: the record hangs on the face's key, and a
   * face that has ceased to exist simply stops being drawn — exactly like an edge with its
   * own `edgeStyles`. So there is neither a check «is there such a face now» nor a cascade:
   * there would be nothing to ask them of after the next change to the figure.
   */
  'set-face-color': (state, action) => {
    const key = canonicalFaceKey(action.key.split('|'));
    const rest = state.scene.faceStyles.filter((style) => style.key !== key);
    if (action.color === null) {
      return rest.length === state.scene.faceStyles.length ? state : { ...state, scene: { ...state.scene, faceStyles: rest } };
    }
    if (state.scene.faceStyles.some((style) => style.key === key && style.color === action.color)) return state;
    return {
      ...state,
      scene: { ...state.scene, faceStyles: [...rest, { key, color: action.color }] },
    };
  },

  'toggle-edge-bold': (state, action) => {
    return styleEdge(state, action.key, (style) => ({ ...style, bold: !style.bold }));
  },

  'toggle-edge-extend': (state, action) => {
    // A vector and a line's extension contradict each other — the same rule as for a drawn
    // line: a vector's end is an arrow, it goes no further.
    return styleEdge(state, action.key, (style) => {
      const { extend, arrowTo: _arrowTo, ...rest } = style;
      return extend ? rest : extendedEdgeStyle(style);
    });
  },

  'set-edge-arrow': (state, action) => {
    const { to } = action;
    if (to !== null && !action.key.split('|').includes(to)) return state;
    return styleEdge(state, action.key, (style) => {
      const { extend, arrowTo: _arrowTo, ...rest } = style;
      return to === null ? { ...rest, ...(extend ? { extend } : {}) } : { ...rest, arrowTo: to };
    });
  },
};
