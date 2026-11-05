import { tr } from '../i18n/messages';
import { isFigureless } from '../geometry/extent';
/**
 * The actions of a point that belong to the coordinate frame (D-102): the projections onto the
 * axes and the coordinate planes. They are offered on every point of every scene — the frame is
 * not a scene type — and only describe what the planners in `coordinateConstructions.ts` say.
 */

import { COORDINATE_AXES, COORDINATE_PLANES, coordinatePlaneLabel, frameTargetOnto, type FrameTarget } from '../model/coordinateFrame';
import { resolveScene } from '../model/resolveScene';
import { sectionPlaneRef } from '../model/sceneObjects';
import { SPACE_TARGET } from '../model/types';
import { planPlaneParallelToFrame } from './planeConstructions';
import type { ObjectAction, ObjectActionContext } from './objectActions';
import {
  coordinateBoxLabel,
  coordinateBoxShape,
  planCoordinateBox,
  planFrameProjection,
  planRadiusVector,
  radiusVectorName,
  type CoordinateBoxRequest,
} from './coordinateConstructions';

/** The projections in the order the inspector lists them: the planes Oxy, Oyz, Ozx, then the axes. */
const PROJECTION_TARGETS: readonly FrameTarget[] = [
  ...COORDINATE_PLANES.map((plane): FrameTarget => ({ kind: 'plane', plane })),
  ...COORDINATE_AXES.map((axis): FrameTarget => ({ kind: 'axis', axis })),
];

const targetId = (target: FrameTarget): string => `project-${target.kind === 'axis' ? target.axis : target.plane}`;

/**
 * The box entry for one request: the missing vertices and edges, or the reason there is nothing
 * left to build (the entry stays in the list, disabled). Ends that span no figure — the same
 * point, or a segment parallel to an axis — get no entry at all: nothing is built there, and
 * the request that meets them is refused in the planner's own words (`coordinateBoxShape`).
 */
export function boxAction(context: ObjectActionContext, request: CoordinateBoxRequest): ObjectAction | null {
  const { state, faces } = context;
  const resolved = resolveScene(state.scene);
  if (coordinateBoxShape(state.scene, resolved, request).kind === 'none') return null;
  const plan = planCoordinateBox(state.scene, resolved, faces, request);
  const unavailable = !plan.ok ? plan.reason : plan.done ? plan.message : undefined;
  return {
    id: request.kind === 'point' ? 'coordinate-box' : 'coordinate-box-diagonal',
    group: 'coordinates',
    label: coordinateBoxLabel(state.scene, resolved, request),
    effect: { kind: 'dispatch', actions: [{ type: 'complete-coordinate-box', box: request }] },
    disabled: unavailable !== undefined,
    hint: unavailable,
    ...(request.kind === 'point' ? { menu: true as const } : {}),
  };
}

/** The radius vector's entry: its legs along the box, and the coordinate vectors i, j, k shown with them. */
function radiusVectorAction(context: ObjectActionContext, pointId: string): ObjectAction {
  const { state, faces } = context;
  const plan = planRadiusVector(state.scene, resolveScene(state.scene), faces, pointId);
  const unavailable = !plan.ok ? plan.reason : plan.done ? plan.message : undefined;
  return {
    id: 'radius-vector',
    group: 'coordinates',
    label: tr('Разложить радиус-вектор {{0}}', [radiusVectorName(state.scene, pointId)]),
    effect: { kind: 'dispatch', actions: [{ type: 'decompose-radius-vector', point: pointId, unitVectors: true }] },
    disabled: unavailable !== undefined,
    hint: unavailable,
  };
}

/**
 * The coordinate group of a point's inspector. A refused or finished entry stays in the list,
 * disabled, with the planner's own sentence: the list does not change shape from one point to
 * the next, and the teacher learns why instead of finding a missing button.
 */
export function frameActions(context: ObjectActionContext, pointId: string): ObjectAction[] {
  const { state, faces } = context;
  if (!state.scene.points.some((point) => point.id === pointId)) return [];
  const resolved = resolveScene(state.scene);
  const projections = PROJECTION_TARGETS.map((target): ObjectAction => {
    const plan = planFrameProjection(state.scene, resolved, faces, pointId, target);
    const unavailable = !plan.ok ? plan.reason : plan.done ? plan.message : undefined;
    return {
      id: targetId(target),
      group: 'coordinates',
      label: tr('Построить проекцию {{0}}', [frameTargetOnto(target)]),
      compact: target.kind === 'axis' ? { row: 'axis', short: `O${target.axis}` } : { row: 'plane', short: coordinatePlaneLabel(target.plane) },
      effect: { kind: 'dispatch', actions: [{ type: 'project-onto-frame', point: pointId, onto: target }] },
      disabled: unavailable !== undefined,
      hint: unavailable,
    };
  });
  const box = boxAction(context, { kind: 'point', point: pointId });
  // The plane through the point parallel to a coordinate plane: a plane in space, so only where there is no polyhedron (D-103).
  const parallels =
    faces.length > 0
      ? []
      : COORDINATE_PLANES.map((plane): ObjectAction => {
          const plan = planPlaneParallelToFrame(state.scene, resolved, faces, pointId, plane);
          const unavailable = !plan.ok ? plan.reason : plan.existing ? tr('Такая плоскость уже построена.') : undefined;
          return {
            id: `plane-through-${plane}`,
            group: 'coordinates',
            label: plan.ok ? plan.label : tr('Построить плоскость через точку параллельно {{0}}', [coordinatePlaneLabel(plane)]),
            compact: { row: 'parallel', short: coordinatePlaneLabel(plane) },
            effect: plan.ok
              ? { kind: 'dispatch', actions: [{ type: 'add-section', plane: sectionPlaneRef(plan), target: SPACE_TARGET }] }
              : { kind: 'dispatch', actions: [] },
            disabled: unavailable !== undefined,
            hint: unavailable,
          };
        });
  return [...(box ? [box] : []), radiusVectorAction(context, pointId), ...projections, ...parallels];
}

/**
 * Whether the coordinate group stands open when an inspector appears: the axes are drawn and the
 * scene has neither a polyhedron's vertices nor a round body, so the coordinate method is the
 * lesson rather than a side remark. Presentation only; the group is in the list either way.
 */
export function coordinateGroupOpen(state: ObjectActionContext['state']): boolean {
  return state.presentation.flags.axes && isFigureless(state.scene.points, state.scene.bodies.length);
}
