/** Handlers for the tools and what a click does: the active tool and the snapping switches, picking a point, a line, a face or a surface, and drawing a segment by clicks. */
import { tr } from '../../i18n/messages';

import { displayName } from '../../math/format';
import { roundSectionOf } from '../../model/circles';
import { circlePlacement } from '../circlePlacement';
import type { CoordinateAxis } from '../../model/coordinateFrame';
import { axisClickToDef } from '../../model/onAxis';
import { gridClickToDef } from '../../model/onGrid';
import { isFigureless } from '../../geometry/extent';
import { vApprox } from '../../math/vec3';
import { bodyClickToPointDef, type BodySurfaceDef } from '../../model/bodySurface';
import { resolveBodies } from '../../model/bodies';
import { faceClickToSpot, type FaceSpot } from '../../model/onFace';
import { segmentClickToPlacement, type SegmentCrossing } from '../../model/onSegment';
import { computeFigure } from '../../model/figure';
import { sameDefinition } from '../../model/definitions';
import { findPointAt, resolveScene } from '../../model/resolveScene';
import { faceRefsForDisplay, lineEndsForDisplay, pointName } from '../../model/sceneNames';
import { addPoint, canonicalEdgeKey, sectionPlaneRef, suggestAuxName, withSegment } from '../../model/sceneObjects';
import { SPACE_TARGET, type PointDef, type Scene, type SketchLine } from '../../model/types';
import { planeClickToDef } from '../../model/onPlane';
import { sceneSnapSteps } from '../../model/snapStep';
import { sectionBasePlane } from '../../model/sections';
import { getTaskSpec, slotTakes } from '../../solve/types';
import { collectCrossings } from '../../model/crossings';
import type { FacePickHit, ScenePickHit } from '../../scene/renderFigure';
import type { DragAxis } from '../../scene/view';
import { hiddenObjects } from '../visibility';
import { bodySurfacePlacement } from '../bodySurfacePlacement';
import { edgesOf, finiteVec3, hasLiveDefinitionRefs, hasLivePointRefs } from './common';
import { captureRefusal, note } from './messages';
import { cancelPendingConstructions, cancelPendingSegment, keepsPendingConstruction } from './pending';
import { nextIncompleteQuestionField } from '../taskReadiness';
import { pushIntoSlot } from './slots';
import type { AppState, Handlers, InteractionMode } from './types';

export type ToolAction =
  | { type: 'pick-circle'; id: string; at: [number, number, number] }
  /** A click on an axis of the coordinate frame: the Point tool places a point on it by its coordinate. */
  | { type: 'pick-axis'; axis: CoordinateAxis; at: [number, number, number] }
  /** A press on the grid of a scene without a figure: a point of the plane Oxy at the snapped coordinates. */
  | { type: 'pick-grid'; at: [number, number, number] }
  /** A press of the Point or Segment tool on a plane in space: the point is written by two of its coordinates. */
  | { type: 'pick-plane'; id: string; at: [number, number, number] }
  | { type: 'set-mode'; mode: InteractionMode }
  | { type: 'set-face-snap'; value: boolean }
  | { type: 'set-sketch-anchor-snap'; value: boolean }
  | { type: 'set-sketch-grid-snap'; value: boolean }
  | { type: 'set-sketch-draw-kind'; kind: NonNullable<SketchLine['kind']> }
  | { type: 'set-drag-axis'; axis: DragAxis }
  | { type: 'pick-point'; id: string }
  | { type: 'pick-segment'; ids: [string, string]; at?: [number, number, number]; crossings?: readonly SegmentCrossing[] }
  /**
   * A click on a face. The place it landed is needed only to build a point there: a face
   * that goes into the statement fixes a plane by its own vertices, so the menu entry
   * “into the statement” comes here without a place, having nothing to do with one.
   */
  | { type: 'pick-face'; ids: string[]; hit?: FacePickHit }
  /** A solid-surface click carries its hit point for legacy-point proximity reuse. */
  | { type: 'pick-body-surface'; def: BodySurfaceDef; at?: [number, number, number] }
  /** Place a point where the press landed, whichever tool is currently in use. */
  | { type: 'place-point-at'; hit: ScenePickHit }
  | { type: 'finish-segment-at'; x: string; y: string; z: string }
  | { type: 'cancel-segment' }
  | { type: 'begin-segment-from-point'; id: string };

/** The grid is a target: it is drawn and the scene holds no figure (D-102). A hidden grid is no active area. */
export function gridIsTarget(state: AppState): boolean {
  return state.presentation.flags.grid && isFigureless(state.scene.points, state.scene.bodies.length);
}

/**
 * The point matching a click on a face: a vertex is taken as is, anything else is added to
 * the scene. Clicking the same place again does not make duplicates.
 */
function pointForSpot(
  scene: Scene,
  spot: FaceSpot,
  origin?: 'segment',
  options: { existingChecked?: boolean } = {},
): { scene: Scene; id: string; created: boolean } {
  if (spot.kind === 'existing') return { scene, id: spot.id, created: false };
  // A visibility-aware pointer resolver has already checked eligible twins. Repeating
  // the unrestricted semantic lookup here would resurrect a hidden exact twin.
  const twin = options.existingChecked ? null : (scene.points.find((p) => sameDefinition(p.def, spot.def)) ?? findPointAt(scene, spot.def));
  if (twin) return { scene, id: twin.id, created: false };
  const added = addPoint(scene, {
    name: suggestAuxName(scene),
    role: 'aux',
    def: spot.def,
    ...(origin ? { origin } : {}),
  });
  return { scene: added.scene, id: added.id, created: true };
}

/**
 * A face in the order its name is read, together with the click's angles. The angles come
 * from the same hit as the place: the fractions are computed from them, not from the scene's vertices.
 */
function displayFace(
  scene: Scene,
  ids: readonly string[],
  corners: readonly [number, number, number][],
): { ids: string[]; corners: [number, number, number][] } | null {
  const display = faceRefsForDisplay(scene, ids);
  const cornerById = new Map(ids.map((id, index) => [id, corners[index]] as const));
  const ordered = display.map((id) => cornerById.get(id)).filter((corner): corner is [number, number, number] => corner !== undefined);
  return ordered.length === display.length ? { ids: display, corners: ordered } : null;
}

/**
 * The point a click at this place gives — one rule for every way of clicking.
 *
 * Tools and the “Place point here” menu item both take it from here: snapping, naming
 * and the answer “point already here” must not depend on where the click came from.
 * `null` — the place cannot be described exactly: a degenerate face, a cone's axis, a
 * vanished vertex.
 */
export function pointAtHit(
  state: AppState,
  hit: ScenePickHit,
  options: { origin?: 'segment'; crossings?: readonly SegmentCrossing[] } = {},
): { scene: Scene; id: string; created: boolean } | null {
  const scene = state.scene;
  const snap = { snap: state.faceSnap };
  if (hit.kind === 'circle') {
    const hidden = hiddenObjects(state);
    if (hidden.circles.has(hit.id) || hidden.sections.has(hit.id)) return null;
    const placement = circlePlacement(scene, hit.id, hit.at, snap, hidden.points);
    return placement ? pointForSpot(scene, placement.spot, options.origin, { existingChecked: true }) : null;
  }
  if (hit.kind === 'face') {
    const face = displayFace(scene, hit.ids, hit.corners);
    if (!face) return null;
    const spot = faceClickToSpot({ ids: face.ids, corners: face.corners, at: hit.at }, snap);
    return spot ? pointForSpot(scene, spot, options.origin) : null;
  }
  if (hit.kind === 'plane') {
    const section = scene.sections.find((candidate) => candidate.id === hit.id);
    if (section?.target !== SPACE_TARGET || hiddenObjects(state).sections.has(section.id)) return null;
    const plane = sectionBasePlane(scene, resolveScene(scene), section);
    if (typeof plane === 'string') return null;
    return pointForSpot(
      scene,
      {
        kind: 'new',
        def: planeClickToDef(sectionPlaneRef(section), vApprox(plane.normal), hit.at, { ...snap, step: sceneSnapSteps(scene).cell }),
      },
      options.origin,
    );
  }
  if (hit.kind === 'axis') {
    // An axis has no construction to snap to: the press gives `on-line` with an exact coordinate.
    return pointForSpot(
      scene,
      { kind: 'new', def: axisClickToDef(hit.axis, hit.at, { ...snap, step: sceneSnapSteps(scene).free }) },
      options.origin,
    );
  }
  if (hit.kind === 'line') {
    const resolved = resolveScene(scene);
    const from = resolved.byId.get(hit.pointIds[0])?.position;
    const to = resolved.byId.get(hit.pointIds[1])?.position;
    if (!from || !to) return null;
    const placement = segmentClickToPlacement(
      {
        a: hit.pointIds[0],
        b: hit.pointIds[1],
        from: vApprox(from),
        to: vApprox(to),
        at: hit.at,
        crossings: options.crossings,
      },
      snap,
    );
    return placement ? pointForSpot(scene, placement.spot, options.origin) : null;
  }
  const geometry = resolveBodies(scene, resolveScene(scene)).find((body) => body.id === hit.id)?.geometry;
  if (!geometry) return null;
  const def = bodyClickToPointDef(hit.id, geometry, hit.at, undefined, snap);
  if (!def) return null;
  const placement = bodySurfacePlacement(scene, def, hit.at, hiddenObjects(state).points);
  return placement ? pointForSpot(scene, placement.spot, options.origin, { existingChecked: true }) : null;
}

/**
 * The intersections a click on this line snaps to. Tools take them from the list recomputed
 * for the scene; the menu item is one click per lesson, and it is cheaper for it to compute
 * them on the spot than to keep a second copy of the rule.
 *
 * They are asked for by the canonical key of the pair of ends: an edge has no segment
 * identifier of its own, and intersections with it are needed just as much as with a drawn line.
 */
function crossingsOnLine(state: AppState, ids: readonly [string, string]): readonly SegmentCrossing[] | undefined {
  const scene = state.scene;
  const resolved = resolveScene(scene);
  // The same question «what is on the drawing now» as for every other hit: a removed line
  // does not attract the click, while one named by the statement does, even if hidden.
  return collectCrossings(scene, resolved, computeFigure(scene, resolved).faces, hiddenObjects(state).segments).get(
    canonicalEdgeKey(ids[0], ids[1]),
  );
}

/** The board's answer to a point placed by a click — the same wherever the click came from. */
function placedPointState(state: AppState, placed: { scene: Scene; id: string; created: boolean }): AppState {
  const name = displayName(placed.scene.points.find((point) => point.id === placed.id)?.name ?? '');
  return {
    ...state,
    scene: placed.scene,
    message: placed.created ? null : note(tr('Здесь уже есть точка {{0}}', [name])),
  };
}

export function usableScenePickHit(scene: Scene, hit: ScenePickHit): boolean {
  if (hit.kind === 'circle') {
    return finiteVec3(hit.at) && (scene.circles.some((circle) => circle.id === hit.id) || roundSectionOf(scene, hit.id) !== undefined);
  }
  if (!finiteVec3(hit.at)) return false;
  if (hit.kind === 'axis') return true;
  if (hit.kind === 'plane') return scene.sections.some((section) => section.id === hit.id);
  if (hit.kind === 'line') {
    return hit.pointIds[0] !== hit.pointIds[1] && hasLivePointRefs(scene, hit.pointIds);
  }
  if (hit.kind === 'body') return scene.bodies.some((body) => body.id === hit.id);
  return hasLivePointRefs(scene, hit.ids) && hit.corners.length === hit.ids.length && hit.corners.every(finiteVec3);
}

/** The logic of building by two clicks, shared by points, segments and faces. */
function continueSegment(state: AppState, scene: Scene, id: string, created = false): AppState {
  const createdNow = created ? [id] : [];
  if (state.pendingSegmentStart === null) {
    return {
      ...state,
      scene,
      pendingSegmentStart: id,
      segmentFromContext: undefined,
      pendingSegmentPointIds: createdNow,
      message: null,
    };
  }
  if (state.pendingSegmentStart === id) return cancelPendingSegment(state, scene);
  return {
    ...state,
    scene: withSegment(scene, edgesOf(scene), state.pendingSegmentStart, id, 'drawn'),
    mode: state.segmentFromContext ? 'select' : state.mode,
    pendingSegmentStart: null,
    segmentFromContext: undefined,
    pendingSegmentPointIds: [],
    message: null,
  };
}

export const toolHandlers: Handlers<ToolAction> = {
  'set-mode': (state, action) => {
    const cancelled = keepsPendingConstruction(state, action) ? state : cancelPendingConstructions(state);
    // A construction tool and a waiting task field cannot both own the next click.
    // Selecting a tool explicitly stops task capture; arming a field uses `armSlot`
    // and switches back to Select through the same invariant in the opposite direction.
    // «Обзор» builds nothing, so an armed task field survives it exactly as an unfinished
    // construction does: on the sketch the hand claims the whole gesture and there is
    // nothing to fill a field with, while on the figure beside it a click into a field
    // bypasses the tool entirely (`taskPickActive` in `ScenePanel`), so the field keeps
    // working exactly where it already did.
    const activeSlot = action.mode === 'select' || action.mode === 'pan' ? cancelled.activeSlot : null;
    if (cancelled.mode === action.mode && cancelled.activeSlot === activeSlot) return cancelled;
    return { ...cancelled, mode: action.mode, activeSlot };
  },

  'set-face-snap': (state, action) => {
    return state.faceSnap === action.value ? state : { ...state, faceSnap: action.value };
  },

  'set-sketch-anchor-snap': (state, action) => {
    return state.sketchAnchorSnap === action.value ? state : { ...state, sketchAnchorSnap: action.value };
  },

  'set-sketch-grid-snap': (state, action) => {
    return state.sketchGridSnap === action.value ? state : { ...state, sketchGridSnap: action.value };
  },

  'set-sketch-draw-kind': (state, action) => {
    return state.sketchDrawKind === action.kind ? state : { ...state, sketchDrawKind: action.kind };
  },

  'set-drag-axis': (state, action) => {
    return state.dragAxis === action.axis ? state : { ...state, dragAxis: action.axis };
  },

  'pick-point': (state, action) => {
    if (!state.scene.points.some((point) => point.id === action.id)) return state;
    if (state.mode === 'draw') return continueSegment(state, state.scene, action.id);
    if (state.mode === 'points')
      return { ...state, message: note(tr('Здесь уже есть точка {{0}}', [displayName(pointName(state.scene, action.id))])) };
    if (state.mode !== 'select') return state;
    if (!state.activeSlot) return state;
    return pushIntoSlot(state, state.activeSlot, [action.id]);
  },

  'pick-axis': (state, action) => {
    if (state.mode !== 'points' && state.mode !== 'draw') return state;
    if (!finiteVec3(action.at)) return state;
    const placed = pointAtHit(
      state,
      { kind: 'axis', axis: action.axis, at: action.at },
      { origin: state.mode === 'draw' ? 'segment' : undefined },
    );
    if (!placed) return state;
    if (state.mode === 'draw') return continueSegment(state, placed.scene, placed.id, placed.created);
    return placedPointState(state, placed);
  },

  'pick-plane': (state, action) => {
    if (state.mode !== 'points' && state.mode !== 'draw') return state;
    if (!finiteVec3(action.at)) return state;
    const placed = pointAtHit(
      state,
      { kind: 'plane', id: action.id, at: action.at },
      { origin: state.mode === 'draw' ? 'segment' : undefined },
    );
    if (!placed) return state;
    if (state.mode === 'draw') return continueSegment(state, placed.scene, placed.id, placed.created);
    return placedPointState(state, placed);
  },

  'pick-grid': (state, action) => {
    if (state.mode !== 'points' && state.mode !== 'draw') return state;
    if (!gridIsTarget(state) || !finiteVec3(action.at)) return state;
    const placed = pointForSpot(
      state.scene,
      { kind: 'new', def: gridClickToDef(action.at, { snap: state.faceSnap, step: sceneSnapSteps(state.scene).cell }) },
      state.mode === 'draw' ? 'segment' : undefined,
    );
    if (state.mode === 'draw') return continueSegment(state, placed.scene, placed.id, placed.created);
    return placedPointState(state, placed);
  },

  'pick-segment': (state, action) => {
    // Outside selection mode a click on a segment places a point on it: on an edge, on a
    // diagonal, on a segment inside the figure and on a dashed extension — all the same.
    if (state.mode === 'points' || state.mode === 'draw') {
      if (!action.at || !finiteVec3(action.at)) return state;
      const placed = pointAtHit(
        state,
        { kind: 'line', pointIds: action.ids, at: action.at },
        { origin: state.mode === 'draw' ? 'segment' : undefined, crossings: action.crossings },
      );
      if (!placed) return state;
      if (state.mode === 'draw') return continueSegment(state, placed.scene, placed.id, placed.created);
      return placedPointState(state, placed);
    }
    if (state.mode !== 'select') return state;
    const key = state.activeSlot;
    if (!key) return state;
    const spec = getTaskSpec(state.taskKind).slots.find((s) => s.key === key);
    if (!spec || !slotTakes(spec, 'line')) return state;
    if (action.ids[0] === action.ids[1] || !hasLivePointRefs(state.scene, action.ids)) return state;
    /*
     * The ends go into the field in the order the figure names them, not in the order
     * the click reached them: the hit test answers a cube edge as A,B from one face and
     * as B,A from the other, and the field is read back as a name — in the statement, in
     * «Данные задачи», and on the direction vector the solver labels. Two clicks on the
     * same edge from two sides must give one question and one wording.
     */
    const ends = lineEndsForDisplay(state.scene, action.ids[0], action.ids[1]);
    // A line fills a line field whole, with both of its ends; into a field of three or
    // more points it puts those two ends and waits for the rest.
    if (spec.count === 2) {
      const slots = { ...state.slots, [key]: ends };
      return { ...state, slots, activeSlot: nextIncompleteQuestionField({ ...state, slots }, key) };
    }
    return pushIntoSlot(state, key, ends, 'line');
  },

  'pick-face': (state, action) => {
    if (!hasLivePointRefs(state.scene, action.ids)) return state;
    if (state.mode === 'select') {
      const key = state.activeSlot;
      if (!key) return state;
      const spec = getTaskSpec(state.taskKind).slots.find((s) => s.key === key);
      if (!spec) return state;
      // A face defines a plane — and only that. The «вершины треугольника» slot also waits
      // for three points, but someone who clicked a quadrilateral face did not mean that.
      if (!slotTakes(spec, 'plane')) {
        return { ...state, message: captureRefusal(key, tr('Здесь нужно указывать точки: {{0}}', [spec.label.toLowerCase()])) };
      }
      // A plane needs no more than the face vertices, in the traversal the face is named
      // by: the place of the click is not part of it, and the menu entry arrives without one.
      const refs = faceRefsForDisplay(state.scene, action.ids);
      if (refs.length < 3) return state;
      const slots = { ...state.slots, [key]: refs.slice(0, 3) };
      return { ...state, slots, activeSlot: nextIncompleteQuestionField({ ...state, slots }, key) };
    }

    // In drag mode a click on a face places nothing: there the mouse with a held button works.
    if (state.mode === 'move') return state;
    if (!action.hit) return state;
    if (action.hit.corners.length !== action.ids.length || !finiteVec3(action.hit.at) || !action.hit.corners.every(finiteVec3))
      return state;

    const placed = pointAtHit(
      state,
      { kind: 'face', ids: action.ids, corners: action.hit.corners, at: action.hit.at },
      { origin: state.mode === 'draw' ? 'segment' : undefined },
    );
    if (!placed) return state;
    if (state.mode === 'draw') return continueSegment(state, placed.scene, placed.id, placed.created);
    return placedPointState(state, placed);
  },

  'pick-circle': (state, action) => {
    if ((state.mode !== 'points' && state.mode !== 'draw') || !finiteVec3(action.at)) return state;
    const placed = pointAtHit(
      state,
      { kind: 'circle', id: action.id, at: action.at },
      { origin: state.mode === 'draw' ? 'segment' : undefined },
    );
    if (!placed)
      return {
        ...state,
        message: note(tr('Точку на этой окружности нельзя задать точно. Измените ракурс или выберите другую проекцию')),
      };
    if (state.mode === 'draw') return continueSegment(state, placed.scene, placed.id, placed.created);
    return placedPointState(state, placed);
  },

  'pick-body-surface': (state, action) => {
    if (state.mode !== 'points' && state.mode !== 'draw') return state;
    if (!hasLiveDefinitionRefs(state.scene, action.def)) return state;
    if (!action.at || !finiteVec3(action.at)) return state;
    const placement = bodySurfacePlacement(state.scene, action.def, action.at, hiddenObjects(state).points);
    if (!placement) return state;
    const placed = pointForSpot(state.scene, placement.spot, state.mode === 'draw' ? 'segment' : undefined, { existingChecked: true });
    if (state.mode === 'draw') return continueSegment(state, placed.scene, placed.id, placed.created);
    return placedPointState(state, placed);
  },

  /**
   * A point where the press landed — the «Поставить точку здесь» menu item.
   *
   * A separate action, not a tool click: `pick-face` and `pick-body-surface` belong to the
   * tools and in «Выбрать» mode hand the click to the task statement, whereas here the
   * teacher has switched nothing and should not have to. What exactly appears is decided by
   * the same `pointAtHit` as for an ordinary click — and it appears as one undo step,
   * because it is one action.
   */
  'place-point-at': (state, action) => {
    if (!usableScenePickHit(state.scene, action.hit)) return state;
    const placed = pointAtHit(state, action.hit, {
      crossings: action.hit.kind === 'line' ? crossingsOnLine(state, action.hit.pointIds) : undefined,
    });
    if (!placed) return { ...state, message: note(tr('Точку в этом месте нельзя задать точно')) };
    return placedPointState(state, placed);
  },

  'finish-segment-at': (state, action) => {
    if (state.pendingSegmentStart === null) return state;
    if (!state.scene.points.some((point) => point.id === state.pendingSegmentStart)) {
      return cancelPendingSegment(state);
    }
    const def: PointDef = { kind: 'coords', x: action.x, y: action.y, z: action.z };
    // If a point already exists at this place, the segment is drawn to it, not to its twin.
    const existing = findPointAt(state.scene, def);
    const target = existing
      ? { scene: state.scene, id: existing.id, created: false }
      : {
          ...addPoint(state.scene, {
            name: suggestAuxName(state.scene),
            role: 'aux',
            def,
            origin: 'segment',
          }),
          created: true,
        };
    return {
      ...state,
      scene: withSegment(target.scene, edgesOf(target.scene), state.pendingSegmentStart, target.id, 'drawn'),
      mode: state.segmentFromContext ? 'select' : state.mode,
      pendingSegmentStart: null,
      segmentFromContext: undefined,
      pendingSegmentPointIds: [],
      message: existing ? note(tr('Отрезок проведён к точке {{0}}', [displayName(existing.name)])) : null,
    };
  },

  'begin-segment-from-point': (state, action) => {
    if (!state.scene.points.some((point) => point.id === action.id)) return state;
    const singleAction = state.segmentFromContext || state.mode !== 'draw';
    const clean = cancelPendingConstructions(state);
    return {
      ...clean,
      mode: 'draw',
      activeSlot: null,
      pendingSegmentStart: action.id,
      pendingSegmentPointIds: [],
      segmentFromContext: singleAction ? true : undefined,
      message: null,
    };
  },

  'cancel-segment': (state) => {
    return cancelPendingSegment(state);
  },
};
