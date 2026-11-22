/** Handlers for plane sections: building, naming the corners and sides of, shifting and removing them, and a section picked into a task field. */
import { tr } from '../../i18n/messages';
import { describeRemovalOf, dropMissingFromSlots, removalOf } from '../removal';

import { capitalize } from '../../math/format';
import {
  EQUATION_PLANE_TASK,
  FRAME_PLANE_TASK,
  PERPENDICULAR_PLANE_TASK,
  TANGENT_PLANE_TASK,
  coordinatePlaneOf,
  isSolverBlindForm,
  type PointPlaneRef,
} from '../../model/planeRef';
import { computeFigure } from '../../model/figure';
import { coordinatePlaneLabel } from '../../model/coordinateFrame';
import { coordinatePlaneForm } from '../../model/planeRef';
import { planeShare, sameShare, shareText } from '../../model/definitions';
import { resolveScene } from '../../model/resolveScene';
import { sectionId, sectionPlaneRef, updateSection, validSectionPlaneRef, withSection, withoutSection } from '../../model/sceneObjects';
import { describeSection } from '../../model/sceneWording';
import { SPACE_TARGET, type Scene, type SceneSection } from '../../model/types';
import type { SegmentColor } from '../../scene/palette';
import { getTaskSpec, sameSlotValue, isSectionTask, slotPlaneRef, slotTakes, threePointPlaneOnly } from '../../solve/types';
import { createSceneStatement } from '../../tasks/statement';
import { liveSelections, type SceneObjectSelections } from '../selection';
import {
  planAxialSection,
  planTransverseSection,
  planSectionByDefinition,
  planSectionCenter,
  planParallelSectionPair,
  planSectionFromTask,
  planSectionParts,
  planSectionPlane,
  sectionOwnConstructions,
  sectionPartSegments,
  sectionShifted,
  withAxisPointsAt,
  staleSectionParts,
  withSectionStyle,
} from '../sectionConstructions';
import { ALL_COORDINATE_PLANES_STAND, planBisectorPlane, planCoordinatePlanes } from '../planeConstructions';
import { shiftAllowed } from '../sectionShift';
import { planSectionPolyhedra } from '../sectionPolyhedra';
import { followLiquidLevel, isLevelSection, planLiquid, type LiquidLeftovers, type LiquidTarget } from '../liquidLevel';
import { planTangentPlane } from '../tangentPlanes';
import { resolveBodies } from '../../model/bodies';
import type { ScenePickHit } from '../../scene/renderFigure';
import { pointAtHit, usableScenePickHit } from './tools';
import { planCutOff } from '../cutOffBody';
import { builtRoundSection, builtSection, builtSectionPair } from './built';
import { orphanedPoints, withoutPoints } from './common';
import { captureRefusal, note, undoable, undoableAs } from './messages';
import { nextIncompleteQuestionField } from '../taskReadiness';
import { armSlot, replacingTask, sectionSlotValue } from './slots';
import type { AppState, Handlers } from './types';

export type SectionAction =
  | { type: 'add-axial-section'; bodyId: string }
  | { type: 'add-transverse-section'; bodyId: string }
  /**
   * A section by a plane given the way the teacher gave it (D-092, D-097): three scene points,
   * or points together with the lines or the plane it is parallel to (`PlaneRef`).
   */
  | { type: 'add-section'; plane: PointPlaneRef; target?: string }
  | { type: 'add-bisector-plane'; a: string; b: string }
  /**
   * The tangent plane of a round solid at the point a press landed on: the point and the plane are one history
   * step, and nothing at all is built where the plane is not defined (an end of the solid, its axis).
   */
  | { type: 'add-tangent-plane-at'; bodyId: string; hit: ScenePickHit }
  /**
   * Two parallel sections through a pair of skew lines: the plane through `a` parallel to `b`
   * and the plane through `b` parallel to `a`. The ends of the lines come in the order they
   * are named on the drawing; whichever of the two already exists, the missing one is added.
   */
  | { type: 'add-parallel-section-pair'; a: readonly [string, string]; b: readonly [string, string] }
  /** “Construct center” — a round section has no vertices, but it does have a centre. */
  | { type: 'add-section-center'; id: string }
  /** A section by two named objects: a line and a point off it, or two non-intersecting lines. */
  | { type: 'add-section-from-pair'; selections: SceneObjectSelections }
  /** Every coordinate plane the scene does not hold yet, in one history step. */
  | { type: 'add-coordinate-planes' }
  /** A section by the plane already filled in the task field. */
  | { type: 'add-section-from-task' }
  /** Ask for the area of this section: the task type and its fields come from the object itself. */
  | { type: 'set-task-from-section'; id: string }
  /** The cone or the pyramid cut off by a section parallel to its base: an ordinary body, one history step. */
  | { type: 'add-cut-off-body'; id: string }
  | { type: 'pour-liquid'; target: LiquidTarget }
  /**
   * A section clicked while a plane field waits: the field takes that section's plane, in
   * the construction the section was given by (D-097).
   */
  | { type: 'pick-section'; id: string }
  /** Named vertices and sides of a section — one press, one undo step. */
  | { type: 'add-section-parts'; id: string }
  /** Both solid parts of a transverse cut, including new section corners, in one history step. */
  | { type: 'add-section-polyhedra'; id: string }
  | { type: 'remove-section-parts'; id: string }
  | { type: 'rebuild-section-parts'; id: string }
  | { type: 'remove-section'; id: string }
  | { type: 'set-section-color'; id: string; color: SegmentColor }
  /** The letter a plane in space is called by: refused when empty or already taken by another plane. */
  | { type: 'rename-plane'; id: string; name: string }
  | { type: 'toggle-section-bold'; id: string }
  /**
   * “Translation”: move the section's plane to this exact share of the body's
   * extent (`SceneSection.shift`); `'0'` puts it back on its three points.
   *
   * `gesture` names one slider gesture — a pointer held down, or a run of arrow keys in one
   * visit to the slider — and every step of it is one undo step together (`editKey`).
   * Without it the press is a step of its own: «−», «+» and “Reset”.
   */
  | { type: 'set-section-shift'; id: string; shift: string; gesture?: string };

/**
 * Why a moved section cannot become the task, or fill a plane field: one sentence for the
 * button and the reducer. The field names the plane by the construction it was given by,
 * and a moved plane no longer passes through those points.
 */
export const SHIFTED_SECTION_TASK = tr(
  'Плоскость сечения перенесена и не проходит через точки, которыми задана: верните её кнопкой «Вернуть», чтобы задать задачу',
);

/** The same refusal for the plane of a liquid level, which is set by a height and never by three points. */
const LEVEL_SECTION_TASK = tr(
  'Плоскость уровня жидкости задана высотой, а не тремя точками: для задачи о площади возьмите сечение, заданное точками',
);

/** Why a moved section cannot be a task: the level of a liquid says its own reason. */
export function shiftedSectionReason(scene: Scene, section: SceneSection): string {
  return isLevelSection(scene, section) ? LEVEL_SECTION_TASK : SHIFTED_SECTION_TASK;
}

/** The section's own sides redrawn in the section's colour — one place, two callers. */
function sectionStyled(scene: Scene, id: string): Scene {
  const resolved = resolveScene(scene);
  return withSectionStyle(scene, resolved, computeFigure(scene, resolved).faces, id);
}

/** The corners and sides of a previous pour that no one else holds, taken off the drawing with the new water. */
function withoutLeftovers(state: AppState, scene: Scene, leftovers: LiquidLeftovers | undefined): Scene {
  if (!leftovers || leftovers.points.length + leftovers.segments.length === 0) return scene;
  const gone = new Set(leftovers.segments);
  const remaining = scene.segments.filter((segment) => !gone.has(segment.id));
  const deletable = orphanedPoints({ ...state, scene }, remaining, new Set(leftovers.points));
  return withoutPoints({ ...scene, segments: remaining }, deletable);
}

function removeSectionParts(
  state: AppState,
  segmentIds: readonly string[],
  sectionId: string,
  alsoPoints: readonly string[] = [],
): AppState {
  const ids = new Set(segmentIds);
  const remaining = state.scene.segments.filter((segment) => !ids.has(segment.id));
  const candidates = new Set([
    ...state.scene.points.filter((point) => point.role === 'aux' && point.origin === 'segment').map((point) => point.id),
    ...alsoPoints,
  ]);
  const deletable = orphanedPoints(state, remaining, candidates);
  const scene = withoutPoints({ ...state.scene, segments: remaining }, deletable);
  const section = state.scene.sections.find((candidate) => candidate.id === sectionId);
  const removedSegments = state.scene.segments.length - scene.segments.length;
  const removedPoints = state.scene.points.length - scene.points.length;
  /*
   * Nothing removed is nothing announced.
   *
   * The scenes cannot be compared by reference here: `{ ...state.scene, segments }` a line
   * above is a new object whatever it holds, so the old guard never fired. A press on the
   * red button of a section whose every corner is a vertex of the figure announced a
   * removal — “removed — ” with an empty list — and pushed a step onto the undo history,
   * having touched nothing on the drawing.
   */
  if (removedSegments === 0 && removedPoints === 0) return state;
  const parts = [
    removedSegments > 0 ? tr('сторон: {{0}}', [removedSegments]) : null,
    removedPoints > 0 ? tr('вершин: {{0}}', [removedPoints]) : null,
  ].filter((part): part is string => part !== null);
  return {
    ...state,
    scene,
    slots: dropMissingFromSlots(state, scene),
    message: undoable(
      tr('{{0}}: убрано — {{1}}', [capitalize(section ? describeSection(state.scene, section) : tr('сечение')), parts.join(', ')]),
    ),
  };
}

export const sectionHandlers: Handlers<SectionAction> = {
  /**
   * «Построить осевое сечение» — an object, not a set of points and segments.
   *
   * This command used to materialize the cut: it placed rim points and drew the sides.
   * That was a snapshot of the answer — exactly what D-092 rejected for the polyhedron — and
   * the board could say «section» in two ways. Now there is one way: the object, and the
   * letters come from its own «Построить вершины и стороны». It is removed by the ordinary
   * «Удалить сечение», so there is no reverse command here any more.
   */
  'add-axial-section': (state, action) => {
    const resolved = resolveScene(state.scene);
    const plan = planAxialSection(state.scene, resolved, action.bodyId);
    if (!plan.ok) return { ...state, message: note(plan.reason) };
    if (plan.existing) return { ...state, message: note(tr('Осевое сечение уже построено')) };
    return builtRoundSection(state, plan);
  },

  /**
   * «Построить поперечное сечение» — an object, not an immediate task setup.
   *
   * This press used to fill the task fields and draw nothing: the cut existed only inside
   * the solution. Now it builds the same object as for a polyhedron, and the same
   * «Найти площадь этого сечения» carries it into the task. One way there and one way back,
   * whatever is being cut.
   */
  'add-transverse-section': (state, action) => {
    const plan = planTransverseSection(state.scene, action.bodyId);
    if (!plan.ok) return { ...state, message: note(plan.reason) };
    if (plan.existing) return { ...state, message: note(tr('Поперечное сечение уже построено')) };
    return builtRoundSection(state, plan);
  },

  /**
   * A section by a plane as an object of the scene.
   *
   * The definition is stored — the plane as it was given — and the polygon is recomputed from
   * the current figure (D-092). So only the definition is checked here: that it is
   * well-formed and made of points the scene has. That the plane misses the figure or merely
   * touches it is explained by `resolveSections`, and the object lives in the document with its own reason.
   */
  'add-section': (state, action) => {
    if (action.plane.form !== 'equation' && !validSectionPlaneRef(state.scene, action.plane)) return state;
    const resolved = resolveScene(state.scene);
    const faces = computeFigure(state.scene, resolved).faces;
    // The form refuses before the press; the reducer asks the same function again, so a
    // dispatch that arrives any other way cannot slip past that answer (D-072).
    const plan = planSectionByDefinition(state.scene, resolved, faces, action.plane, action.target);
    if (!plan.ok) return { ...state, message: note(plan.reason) };
    if (plan.existing)
      return {
        ...state,
        message: note(plan.target === SPACE_TARGET ? tr('Такая плоскость уже построена.') : tr('Такое сечение уже построено')),
      };
    const plane = sectionPlaneRef(plan);
    return builtSection(state, withSection(state.scene, plane, plan.target), sectionId(plane, plan.target));
  },

  'add-bisector-plane': (state, action) => {
    const resolved = resolveScene(state.scene);
    const faces = computeFigure(state.scene, resolved).faces;
    const plan = planBisectorPlane(state.scene, resolved, faces, action.a, action.b);
    if (!plan.ok) return { ...state, message: note(plan.reason) };
    if (plan.existing) return { ...state, message: note(tr('Такая плоскость уже построена.')) };
    return builtSection(state, plan.scene, plan.id);
  },

  'add-tangent-plane-at': (state, action) => {
    const body = state.scene.bodies.find((candidate) => candidate.id === action.bodyId);
    if (!body || action.hit.kind !== 'body' || action.hit.id !== body.id || !usableScenePickHit(state.scene, action.hit)) return state;
    const placed = pointAtHit(state, action.hit);
    if (!placed) return { ...state, message: note(tr('Точку в этом месте нельзя задать точно')) };
    const resolved = resolveScene(placed.scene);
    const geometry = resolveBodies(placed.scene, resolved).find((candidate) => candidate.id === body.id)?.geometry;
    const faces = computeFigure(placed.scene, resolved).faces;
    const tangent = geometry ? planTangentPlane(placed.scene, resolved, faces, body, geometry, placed.id) : null;
    if (!tangent) return { ...state, message: note(tr('Точка не лежит на поверхности тела.')) };
    if (!tangent.ok) return { ...state, message: note(tangent.reason) };
    const plan = planSectionByDefinition(placed.scene, resolved, faces, tangent.ref, SPACE_TARGET);
    if (!plan.ok) return { ...state, message: note(plan.reason) };
    if (plan.existing) return { ...state, message: note(tr('Такая плоскость уже построена.')) };
    const plane = sectionPlaneRef(plan);
    return builtSection(state, withSection(placed.scene, plane, plan.target), sectionId(plane, plan.target));
  },

  /**
   * A pair of parallel sections through two skew lines — one history step.
   *
   * Skewness, refusals, and which of the two sections is already built are decided by
   * `planParallelSectionPair` — the same module the button asks for its label.
   * The one built is selected first among the new ones: the plane through the first line.
   */
  'add-parallel-section-pair': (state, action) => {
    const resolved = resolveScene(state.scene);
    const faces = computeFigure(state.scene, resolved).faces;
    const known = (ends: readonly [string, string]) => ends.every((id) => state.scene.points.some((point) => point.id === id));
    if (!known(action.a) || !known(action.b)) return state;
    const plan = planParallelSectionPair(state.scene, resolved, faces, [action.a, action.b]);
    if (!plan.ok) return { ...state, message: note(plan.reason) };
    return builtSectionPair(state, plan);
  },

  /**
   * A section by two named objects.
   *
   * The plane, its refusals and the order of the three remembered points are decided by
   * `planSectionPlane` — the same module the panel asks what to write on the button.
   * There is no second command model here (D-072).
   */
  'add-section-from-pair': (state, action) => {
    const resolved = resolveScene(state.scene);
    const faces = computeFigure(state.scene, resolved).faces;
    const selections = liveSelections(action.selections, state.scene, faces);
    if (selections.length !== 2) return state;
    // Without a polyhedron there is nothing to cut, and the pair fixes a plane in space (D-103).
    const target = faces.length === 0 ? SPACE_TARGET : undefined;
    const plan = planSectionPlane(state.scene, resolved, faces, [selections[0], selections[1]], target);
    if (!plan.ok) return { ...state, message: note(plan.reason) };
    const plane = sectionPlaneRef(plan);
    const scene = withSection(state.scene, plane, target);
    if (scene === state.scene) return { ...state, message: note(tr('Такое сечение уже построено')) };
    return builtSection(state, scene, sectionId(plane, target));
  },

  /**
   * «Показать координатные плоскости»: the coordinate planes still missing, each its own plane with its own colour
   * (`withSection` takes the least used one), all in one history step. What is missing is decided by
   * `planCoordinatePlanes`, the module the buttons ask for their state.
   */
  'add-coordinate-planes': (state) => {
    const resolved = resolveScene(state.scene);
    const faces = computeFigure(state.scene, resolved).faces;
    const plan = planCoordinatePlanes(state.scene, resolved, faces);
    if (!plan.ok) return { ...state, message: note(plan.reason) };
    if (plan.missing.length === 0) return { ...state, message: note(ALL_COORDINATE_PLANES_STAND) };
    let scene = state.scene;
    for (const plane of plan.missing) scene = withSection(scene, { refs: [], form: coordinatePlaneForm(plane) }, SPACE_TARGET);
    const names = plan.missing.map(coordinatePlaneLabel).join(', ');
    const sentence =
      plan.missing.length === 1
        ? tr('Координатная плоскость {{0}} построена', [names])
        : tr('Координатные плоскости {{0}} построены', [names]);
    return { ...state, scene, message: undoableAs(tr('Построено'), sentence) };
  },

  /**
   * «Построить сечение на чертеже» — the cut of the plane the task has already named.
   *
   * What may be built is decided by `planSectionFromTask`, the same module the panel asks
   * whether the press is available and what to write under it (D-072). A task that cuts a
   * round solid is therefore refused here rather than putting a cross-section of the
   * polyhedron on the drawing under that task's own name.
   */
  'add-section-from-task': (state) => {
    if (!isSectionTask(state.taskKind)) return state;
    const plane = slotPlaneRef(state.slots.plane);
    if (!plane || !validSectionPlaneRef(state.scene, plane)) {
      return { ...state, message: note(tr('Заполните все три точки секущей плоскости')) };
    }
    const resolved = resolveScene(state.scene);
    const faces = computeFigure(state.scene, resolved).faces;
    const plan = planSectionFromTask(state.scene, resolved, faces, state.taskKind, state.slots);
    if (!plan) return state;
    if (!plan.ok) return { ...state, message: note(plan.reason) };
    if (plan.existing) return { ...state, message: note(tr('Такое сечение уже построено')) };
    const planeRef = sectionPlaneRef(plan);
    return builtSection(state, withSection(state.scene, planeRef, plan.target), sectionId(planeRef, plan.target));
  },

  /**
   * «Найти площадь этого сечения» — the reverse bridge: the object fills the task fields.
   *
   * The confirmation of replacing the task is asked by the panel in the same words as the
   * other quick paths into a task (`taskReplacementConfirmation`), so there is none here.
   */
  'set-task-from-section': (state, action) => {
    const section = state.scene.sections.find((candidate) => candidate.id === action.id);
    const plane = section ? sectionSlotValue(section) : null;
    if (!section || section.target === SPACE_TARGET || plane === null) return state;
    // The task holds the plane's construction, and a moved plane does not pass through its
    // points: filling the fields from it would ask about a different section from the one
    // on the drawing.
    if (sectionShifted(section)) return { ...state, message: note(shiftedSectionReason(state.scene, section)) };
    const next: AppState = {
      ...state,
      taskKind: 'section',
      // The «Рассекаемое тело» field repeats what the object cuts: empty means a polyhedron —
      // exactly the same as the absence of `target` on the section itself.
      slots: {
        target: section.target === undefined ? [] : [section.target],
        plane,
      },
      activeSlot: null,
      solved: false,
      revealed: 0,
      activeStepId: null,
      message: null,
    };
    return replacingTask(state, { ...next, statement: createSceneStatement(next, 'section') });
  },

  /** «Налить до уровня»: a horizontal section and the part below it as water, one history step. */
  'pour-liquid': (state, action) => {
    const resolved = resolveScene(state.scene);
    const faces = computeFigure(state.scene, resolved).faces;
    const plan = planLiquid(state.scene, resolved, faces, action.target);
    if (!plan.ok) return { ...state, message: note(plan.reason) };
    if (plan.done) return { ...state, created: plan.selection, message: note(plan.message) };
    return {
      ...state,
      scene: withoutLeftovers(state, plan.scene, plan.leftovers),
      created: plan.selection,
      message: undoableAs(tr('Налито'), plan.message),
    };
  },

  'add-cut-off-body': (state, action) => {
    const resolved = resolveScene(state.scene);
    const faces = computeFigure(state.scene, resolved).faces;
    const plan = planCutOff(state.scene, resolved, faces, action.id);
    if (!plan.ok) return { ...state, message: note(plan.reason) };
    if (plan.done) return { ...state, created: plan.selection, message: note(plan.message) };
    return { ...state, scene: plan.scene, created: plan.selection, message: undoableAs(tr('Построено'), plan.message) };
  },

  /** Both solid sides of a transverse cut, including its named corners, in one undoable scene change. */
  'add-section-polyhedra': (state, action) => {
    const resolved = resolveScene(state.scene);
    const faces = computeFigure(state.scene, resolved).faces;
    const plan = planSectionPolyhedra(state.scene, resolved, faces, action.id);
    if (!plan.ok) return { ...state, message: note(plan.reason) };
    if (plan.done) return { ...state, message: note(plan.message) };
    return {
      ...state,
      scene: plan.scene,
      created: { kind: 'polyhedron', id: plan.fresh[0] ?? plan.bodies[0] },
      message: undoableAs(tr('Построено'), plan.message),
    };
  },

  /** Named vertices and sides of a section, with every new point in the same undo step. */
  'add-section-parts': (state, action) => {
    const resolved = resolveScene(state.scene);
    const faces = computeFigure(state.scene, resolved).faces;
    const plan = planSectionParts(state.scene, resolved, faces, action.id);
    if (!plan.ok) return { ...state, message: note(plan.reason) };
    if (plan.done) return { ...state, message: note(plan.message) };
    // A construction is not a loss, so the line offers the way back under its own
    // heading rather than under «Удалено» (`undoableAs`).
    return { ...state, scene: plan.scene, message: undoableAs(tr('Построено'), plan.message) };
  },

  /**
   * The centre of a round section.
   *
   * One press — one undo step, and the definition is taken from the same module that writes
   * the button: for a sphere it is the foot of the perpendicular from the centre, for a
   * cylinder and a cone — the point where the axis meets the plane. There are no new kinds of definition here (D-039).
   */
  'add-section-center': (state, action) => {
    const resolved = resolveScene(state.scene);
    const faces = computeFigure(state.scene, resolved).faces;
    const plan = planSectionCenter(state.scene, resolved, faces, action.id);
    if (!plan) return state;
    if (!plan.ok) return { ...state, message: note(plan.reason) };
    if (plan.done) return { ...state, message: note(plan.message) };
    return { ...state, scene: plan.scene, message: undoableAs(tr('Построено'), plan.message) };
  },

  'remove-section-parts': (state, action) => {
    const resolved = resolveScene(state.scene);
    const faces = computeFigure(state.scene, resolved).faces;
    return removeSectionParts(state, sectionPartSegments(state.scene, resolved, faces, action.id), action.id);
  },

  /**
   * Rebuild: remove what is left of the figure's previous shape and build anew.
   *
   * One press and one undo step — the teacher corrected a size, and did not agree to lose
   * the labels and draw them again.
   */
  'rebuild-section-parts': (state, action) => {
    const resolved = resolveScene(state.scene);
    const faces = computeFigure(state.scene, resolved).faces;
    const stale = staleSectionParts(state.scene, resolved, faces, action.id);
    const cleaned =
      stale.points.length === 0 && stale.segments.length === 0 ? state : removeSectionParts(state, stale.segments, action.id, stale.points);
    const afterResolved = resolveScene(cleaned.scene);
    const afterFaces = computeFigure(cleaned.scene, afterResolved).faces;
    const plan = planSectionParts(cleaned.scene, afterResolved, afterFaces, action.id);
    if (!plan.ok) return { ...state, message: note(plan.reason) };
    if (plan.scene === state.scene) return { ...state, message: note(plan.message) };
    return {
      ...state,
      scene: plan.scene,
      slots: dropMissingFromSlots(state, plan.scene),
      message: undoableAs(tr('Перестроено'), plan.message),
    };
  },

  'remove-section': (state, action) => {
    const section = state.scene.sections.find((candidate) => candidate.id === action.id);
    if (!section) return state;
    const scene = withoutSection(state.scene, action.id);
    const slots = dropMissingFromSlots(state, scene);
    const lost = describeRemovalOf(removalOf(state, scene, { targets: [action.id] }));
    const changedTask = Object.entries(state.slots).some(([key, value]) => !sameSlotValue(value, slots[key]));
    const name = capitalize(describeSection(state.scene, section));
    const plane = section.target === SPACE_TARGET;
    let message = plane ? tr('{{0}} удалена', [name]) : tr('{{0}} удалено{{1}}', [name, '']);
    if (lost) {
      message += plane ? tr('; вместе с ней: {{0}}', [lost]) : tr('; вместе с ним: {{0}}', [lost]);
    } else if (!plane) {
      const resolved = resolveScene(state.scene);
      const faces = computeFigure(state.scene, resolved).faces;
      const own = sectionOwnConstructions(state.scene, resolved, faces, action.id);
      if (own.points.length + own.segments.length > 0) {
        message = tr('{{0}} удалено{{1}}', [name, tr('; его вершины и стороны остались на чертеже обычными построениями')]);
      }
    }
    return {
      ...state,
      scene,
      slots,
      solved: changedTask ? false : state.solved,
      revealed: changedTask ? 0 : state.revealed,
      activeStepId: changedTask ? null : state.activeStepId,
      message: undoable(message),
    };
  },

  /*
   * A section's look carries the sides its own press drew.
   *
   * After «Построить вершины и стороны» the outline is drawn by ordinary segments, and
   * without this the object would split in two: the swatch says «синий», the fill obeys
   * it, and the line the class is looking at keeps the colour it was born with. The rule
   * is written once, in `withSectionStyle` (D-092).
   */
  'set-section-color': (state, action) => {
    const section = state.scene.sections.find((item) => item.id === action.id);
    if (!section || section.color === action.color) return state;
    return { ...state, scene: sectionStyled(updateSection(state.scene, action.id, { color: action.color }), action.id) };
  },

  'rename-plane': (state, action) => {
    const section = state.scene.sections.find((item) => item.id === action.id);
    if (!section || section.target !== SPACE_TARGET || coordinatePlaneOf(sectionPlaneRef(section)) !== null) return state;
    const name = action.name.trim();
    if (name === '' || section.name === name) return state;
    if (state.scene.sections.some((other) => other.id !== section.id && other.target === SPACE_TARGET && other.name === name)) {
      return { ...state, message: note(tr('Буква «{{0}}» уже занята другой плоскостью', [name])) };
    }
    return { ...state, scene: updateSection(state.scene, action.id, { name }), message: null };
  },

  'toggle-section-bold': (state, action) => {
    const section = state.scene.sections.find((item) => item.id === action.id);
    if (!section) return state;
    return { ...state, scene: sectionStyled(updateSection(state.scene, action.id, { bold: !section.bold }), action.id) };
  },

  /*
   * «Параллельный перенос»: the section keeps its identity — the id comes from the three
   * points (D-039) — and only the share it is moved by changes, like its colour does.
   *
   * The share is exact; the slider only ever offers such shares (`shiftStops`). Whether a
   * share other than 0 may stand at all is asked of the same range the slider is drawn
   * from (D-072), so a stale press cannot move an axial cut the panel refuses to move.
   */
  'set-section-shift': (state, action) => {
    const section = state.scene.sections.find((item) => item.id === action.id);
    const share = planeShare(action.shift);
    if (!section || section.target === SPACE_TARGET || share === null) return state;
    const shift = shareText(share);
    if (sameShare(section.shift, shift)) return state;
    if (shift !== undefined) {
      const resolved = resolveScene(state.scene);
      const faces = computeFigure(state.scene, resolved).faces;
      if (!shiftAllowed(state.scene, resolved, faces, section, share)) return state;
    }
    const sections = state.scene.sections.map((item) => {
      if (item.id !== action.id) return item;
      const next = { ...item };
      if (shift === undefined) delete next.shift;
      else next.shift = shift;
      return next;
    });
    // Whatever stands on the level (the centre of a poured cylinder, the corners of poured water) goes with the plane.
    const moved = followLiquidLevel(withAxisPointsAt({ ...state.scene, sections }, section, shift), section, shift);
    return { ...state, scene: withoutLeftovers(state, moved.scene, moved.leftovers) };
  },

  /**
   * A section clicked while a plane field waits. The field takes the section's plane as the
   * section holds it — three points as a list, a plane given by parallelism as its
   * construction — so the task and the object name one plane, and `sectionOfTaskField`
   * recognises the section in the field. Refused in words: a field that wants points, a
   * moved plane (it no longer passes through its points), and a parallel construction in a
   * field that keeps three points.
   */
  'pick-section': (state, action) => {
    const section = state.scene.sections.find((candidate) => candidate.id === action.id);
    if (!section || state.mode !== 'select') return state;
    const key = state.activeSlot;
    if (!key) return state;
    const spec = getTaskSpec(state.taskKind).slots.find((s) => s.key === key);
    if (!spec) return state;
    if (!slotTakes(spec, 'plane')) {
      return { ...state, message: captureRefusal(key, tr('Здесь нужно указывать точки: {{0}}', [spec.label.toLowerCase()])) };
    }
    if (sectionShifted(section)) return { ...state, message: captureRefusal(key, shiftedSectionReason(state.scene, section)) };
    if (section.form === 'perpendicular-line') return { ...state, message: captureRefusal(key, PERPENDICULAR_PLANE_TASK) };
    if (isSolverBlindForm(section.form)) {
      const reason = section.form === 'equation'
        ? EQUATION_PLANE_TASK
        : section.form === 'tangent-generator' ? TANGENT_PLANE_TASK : FRAME_PLANE_TASK;
      return { ...state, message: captureRefusal(key, reason) };
    }
    if (section.form !== undefined && !spec.planeDefinitions) return { ...state, message: captureRefusal(key, threePointPlaneOnly(spec)) };
    const value = sectionSlotValue(section);
    if (value === null) return { ...state, message: captureRefusal(key, FRAME_PLANE_TASK) };
    const slots = { ...state.slots, [key]: value };
    const activeSlot = nextIncompleteQuestionField({ ...state, slots }, key);
    if (sameSlotValue(value, state.slots[key])) return armSlot(state, activeSlot);
    return armSlot({ ...state, slots, solved: false, revealed: 0, activeStepId: null }, activeSlot);
  },
};
