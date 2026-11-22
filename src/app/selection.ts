import { resolvePolygonBoundary, scenePolygons } from '../model/polygons';
import { tr } from '../i18n/messages';
import { polyhedronFaceKey, selectedPolyhedronFace, type PolyhedronFaceSelection } from './polyhedronFaces';
/**
 * The object currently selected in the drawing.
 *
 * Selection is transient workspace state. It is deliberately absent from the saved
 * document and from undo history: choosing an object must not change the lesson.
 * There is exactly one such state — the drawings, the object catalogue, and the
 * inspector all speak about this value and never keep a second copy of it.
 */

import type { MeasureScale } from '../math/dimension';
import { V3_ZERO, type V3 } from '../math/vec3';
import { axisDirection, type CoordinateAxis } from '../model/coordinateFrame';
import { faceBoundaryEdges, type FigureFace } from '../model/figure';
import { faceMeasures, segmentMeasures, type Measurement } from '../model/measures';
import { faceRefsForDisplay } from '../model/sceneNames';
import type { ResolvedScene, Scene } from '../model/types';
import type { RelationObject } from '../model/relations';
import { sceneMarks } from '../model/markDefinition';
import { resolveSections } from '../model/sections';
import { planeFromPoints, type Plane } from '../geometry/section';
import { getTaskSpec, type SlotValue, type TaskKind } from '../solve/types';

export type SceneObjectSelection =
  | { kind: 'figure' }
  | { kind: 'point'; id: string }
  | { kind: 'segment'; id: string; pointIds: [string, string] }
  | { kind: 'edge'; key: string; pointIds: [string, string] }
  | { kind: 'face'; ids: string[] }
  | PolyhedronFaceSelection
  | { kind: 'circle'; id: string }
  | { kind: 'polyhedron'; id: string }
  | { kind: 'polygon'; id: string }
  | { kind: 'section'; id: string }
  | { kind: 'body'; id: string }
  /** A teacher's mark on the figure: an angle, a right angle, equal segments, parallel lines. */
  | { kind: 'mark'; id: string }
  /** An axis of the coordinate frame: an object of the drawing only while the axes are shown (D-073, D-102). */
  | { kind: 'axis'; axis: CoordinateAxis };

/**
 * The one transient selection shared by every drawing and the object inspector.
 *
 * Operations below keep it within `selectionLimit` members; the array form
 * makes stale member compaction explicit after deletion, rebuild, and undo.
 */
export type SceneObjectSelections = readonly SceneObjectSelection[];

/**
 * How many objects may be chosen at once.
 *
 * Three, because a cutting plane is named by three points and that construction — «a section
 * through three points» — is the commonest one of the whole course. Nothing the platform can do
 * takes four objects of mixed kinds, and an unbounded selection would turn a mis-click into a
 * set nobody meant to build. Only a set of points goes further (`MAX_SELECTED_POINTS`).
 *
 * The order carries meaning — the first member is the object an action was started from —
 * but the drawings do not draw it: every member gets the one selection highlight, and what
 * says which is which is the numbered list in the inspector of the set. A second highlight
 * colour would have to mean something at a glance, and «this one was first» is not something
 * a class needs to read off the figure.
 */
export const MAX_SELECTED_OBJECTS = 3;

/**
 * Points are the one thing a set may grow past three of: a polyhedron on chosen points has
 * no fixed number of them, and its vertices are only ever points. The bound is the platform's
 * own limit on the vertices of a body, so a slip of the finger still cannot gather more than
 * a polyhedron could take. A set with anything else in it stays at `MAX_SELECTED_OBJECTS`.
 */
export const MAX_SELECTED_POINTS = 40;

/** How many members this set may hold: the larger bound only for a set made of points alone. */
export function selectionLimit(selections: SceneObjectSelections): number {
  return selections.every((selection) => selection.kind === 'point') ? MAX_SELECTED_POINTS : MAX_SELECTED_OBJECTS;
}

/**
 * The kinds of object an action over several objects takes as an operand.
 *
 * A section of the polyhedron is an operand because its plane is one: a parallel plane
 * through a point is built from it. Round solids also answer explicit construction-form fields.
 */
export type OperandKind =
  | 'figure'
  | 'polyhedron'
  | 'polyhedron-face'
  | 'point'
  | 'line'
  | 'face'
  | 'circle'
  | 'section'
  | 'polygon'
  | 'body'
  | 'axis';

/** Which operand this object can be, or null when no action takes it as one. */
export function operandKind(selection: SceneObjectSelection): OperandKind | null {
  switch (selection.kind) {
    case 'figure':
    case 'polyhedron':
    case 'polyhedron-face':
      return selection.kind;
    case 'point':
      return 'point';
    case 'segment':
    case 'edge':
      return 'line';
    case 'face':
      return 'face';
    case 'polyhedron-face':
      return 'polyhedron-face';
    case 'circle':
      return 'circle';
    case 'polygon':
      return 'polygon';
    case 'section':
      return 'section';
    case 'body':
      return 'body';
    case 'axis':
      return 'axis';
    default:
      return null;
  }
}

/**
 * The text that stands for a chosen object.
 *
 * An object of the selection is rebuilt on every render, so its identity says nothing: the
 * same face chosen twice is two objects to React and one to the drawing. Everything that
 * has to notice *which* object is chosen — the inspector's remount key, the effects that
 * push the selection into WebGL — compares these strings instead, and there is one rule
 * for writing them.
 */
export function selectionKey(selection: SceneObjectSelection): string {
  if (selection.kind === 'figure') return 'figure';
  if (selection.kind === 'polyhedron-face') return `polyhedron-face:${polyhedronFaceKey(selection.polyhedronId, selection.ids)}`;
  return selection.kind === 'face'
    ? `face:${selection.ids.join('|')}`
    : selection.kind === 'edge'
      ? `edge:${selection.key}`
      : selection.kind === 'axis'
        ? `axis:${selection.axis}`
        : `${selection.kind}:${selection.id}`;
}

/** The plane through the first three non-collinear points of a list, or null when they are on one line. */
function planeOfPoints(points: readonly V3[]): Plane | null {
  const [a, b] = points;
  if (!a || !b) return null;
  for (const c of points.slice(2)) {
    const plane = planeFromPoints(a, b, c);
    if (plane) return plane;
  }
  return null;
}

/**
 * The plane a section actually stands on, the moved one included (`sectionBasePlane` is the plane
 * of its definition, before the `shift`). It is read off the resolved cut, which is made from that
 * plane: the window and a conic carry it, a circle has its centre and normal, a polygon its corners. A plane that
 * only touches, or has no cut, is not an operand.
 */
function sectionStandingPlane(scene: Scene, resolved: ResolvedScene, faces: readonly FigureFace[], id: string): Plane | null {
  const section = resolveSections(scene, resolved, faces).find((candidate) => candidate.id === id);
  const geometry = section?.geometry;
  if (!geometry) return null;
  switch (geometry.kind) {
    case 'window':
      return geometry.plane;
    case 'circle':
      return { point: geometry.center, normal: geometry.normal };
    case 'conic':
      return geometry.plane;
    case 'polygon':
      return planeOfPoints(geometry.polygon);
  }
}

/**
 * A chosen object as a relation is asked about it, in exact positions: a point, a line (by its two
 * ends, or an axis of the frame) or a plane (a face, a face of a polyhedron, a section of any body or
 * of space, on the plane it stands on). A circle or a body is no operand, and a set holding one has no
 * relation.
 */
export function relationObject(
  scene: Scene,
  resolved: ResolvedScene,
  faces: readonly FigureFace[],
  selection: SceneObjectSelection,
): RelationObject | null {
  const at = (id: string): V3 | null => resolved.byId.get(id)?.position ?? null;
  const planeOf = (plane: Plane | null): RelationObject | null => (plane ? { kind: 'plane', plane } : null);
  switch (selection.kind) {
    case 'point': {
      const position = at(selection.id);
      return position ? { kind: 'point', at: position } : null;
    }
    case 'segment':
    case 'edge': {
      const a = at(selection.pointIds[0]);
      const b = at(selection.pointIds[1]);
      return a && b ? { kind: 'line', a, b } : null;
    }
    case 'axis':
      return { kind: 'line', a: V3_ZERO, b: axisDirection(selection.axis) };
    case 'face': {
      const key = faceKey(selection.ids);
      return planeOf(planeOfPoints(faces.find((face) => faceKey(face.ids) === key)?.positions ?? []));
    }
    case 'polyhedron-face':
      return planeOf(planeOfPoints(selectedPolyhedronFace(scene, selection)?.positions ?? []));
    case 'polygon': {
      const polygon = scenePolygons(scene).find((candidate) => candidate.id === selection.id);
      return polygon ? planeOf(resolvePolygonBoundary(resolved, polygon.refs).plane) : null;
    }
    case 'section':
      return planeOf(sectionStandingPlane(scene, resolved, faces, selection.id));
    default:
      return null;
  }
}

export interface PairTask {
  kind: Extract<TaskKind, 'angle-lines' | 'distance-point-plane'>;
  label: string;
  /** The direct next step shown under the drawing; it is not inferred from `label`. */
  nextStep: string;
  slots: Record<string, SlotValue>;
}

const faceKey = (ids: readonly string[]): string => [...ids].sort().join('|');

const samePointPair = (one: readonly [string, string], two: readonly [string, string]): boolean =>
  (one[0] === two[0] && one[1] === two[1]) || (one[0] === two[1] && one[1] === two[0]);

/** Semantic equality is independent of face traversal and line direction. */
export function sameSelection(one: SceneObjectSelection, two: SceneObjectSelection): boolean {
  if (one.kind !== two.kind) return false;
  switch (one.kind) {
    case 'figure':
      return true;
    case 'point':
    case 'segment':
    case 'circle':
    case 'polyhedron':
    case 'polygon':
    case 'section':
    case 'body':
    case 'mark':
      return one.id === (two as typeof one).id;
    case 'edge':
      return one.key === (two as typeof one).key;
    case 'axis':
      return one.axis === (two as typeof one).axis;
    case 'polyhedron-face':
      return polyhedronFaceKey(one.polyhedronId, one.ids) === polyhedronFaceKey((two as typeof one).polyhedronId, (two as typeof one).ids);
    case 'face':
      return faceKey(one.ids) === faceKey((two as typeof one).ids);
  }
}

/**
 * Ordinary selection replaces the whole set. Additive selection toggles an existing
 * member, appends one while there is room, and once the set is full replaces the member
 * added last — the first one is the object an action was started from and is never the
 * one a further click takes away.
 */
export function updateSelections(
  current: SceneObjectSelections,
  selection: SceneObjectSelection,
  additive: boolean,
): SceneObjectSelections {
  if (!additive) return [selection];
  const existing = current.findIndex((candidate) => sameSelection(candidate, selection));
  if (existing >= 0) return current.filter((_, index) => index !== existing);
  const limit = selectionLimit([...current, selection]);
  if (current.length < limit) return [...current, selection];
  return [...current.slice(0, limit - 1), selection];
}

/**
 * A selection that still has a subject. Deletion, rebuilding from a template and Ctrl+Z remove
 * objects, while a selection is not a reference to an object but merely its name: left unattended,
 * it would open the inspector of something that is no longer in the scene.
 */
export function liveSelection(
  selection: SceneObjectSelection | null,
  scene: Scene,
  faces: readonly FigureFace[],
): SceneObjectSelection | null {
  if (!selection) return null;
  switch (selection.kind) {
    case 'figure':
      return faces.length > 0 ? selection : null;
    case 'point':
      return scene.points.some((point) => point.id === selection.id) ? selection : null;
    case 'segment': {
      const segment = scene.segments.find((candidate) => candidate.id === selection.id);
      if (!segment) return null;
      const pointIds: [string, string] = [segment.a, segment.b];
      return samePointPair(selection.pointIds, pointIds) ? selection : { kind: 'segment', id: segment.id, pointIds };
    }
    case 'edge': {
      const endpoints = faceBoundaryEdges(faces).find(([a, b]) => (a < b ? `${a}|${b}` : `${b}|${a}`) === selection.key);
      if (!endpoints) return null;
      return samePointPair(selection.pointIds, endpoints) ? selection : { kind: 'edge', key: selection.key, pointIds: endpoints };
    }
    case 'circle':
      return scene.circles.some((circle) => circle.id === selection.id) ? selection : null;
    case 'polygon':
      return scenePolygons(scene).some((polygon) => polygon.id === selection.id) ? selection : null;
    case 'polyhedron':
      return scene.polyhedra.some((polyhedron) => polyhedron.id === selection.id) ? selection : null;
    case 'section':
      return scene.sections.some((section) => section.id === selection.id) ? selection : null;
    case 'body':
      return scene.bodies.some((body) => body.id === selection.id) ? selection : null;
    case 'mark':
      return sceneMarks(scene).some((mark) => mark.id === selection.id) ? selection : null;
    // The frame is part of every scene; whether it is drawn is a view matter (`withoutHiddenAxes`).
    case 'axis':
      return selection;
    case 'polyhedron-face': {
      const face = selectedPolyhedronFace(scene, selection);
      if (!face) return null;
      return face.ids.every((id, index) => id === selection.ids[index]) ? selection : { ...selection, ids: [...face.ids] };
    }
    case 'face': {
      const key = faceKey(selection.ids);
      const face = faces.find((candidate) => faceKey(candidate.ids) === key);
      if (!face) return null;
      return selection.ids.length === face.ids.length && selection.ids.every((id, index) => id === face.ids[index])
        ? selection
        : { kind: 'face', ids: [...face.ids] };
    }
  }
}

/** Apply the one liveness rule to every member, compacting and de-duplicating the set. */
export function liveSelections(selections: SceneObjectSelections, scene: Scene, faces: readonly FigureFace[]): SceneObjectSelections {
  const live: SceneObjectSelection[] = [];
  for (const selection of selections) {
    const current = liveSelection(selection, scene, faces);
    if (current && !live.some((candidate) => sameSelection(candidate, current))) live.push(current);
  }
  return live.slice(0, selectionLimit(live));
}

/**
 * The selections that can still be pointed at: an axis is an object of the drawing only while
 * the axes are shown, so hiding them drops it (D-073). The construction that names an axis stays
 * valid — the reference is mathematical, the drawing is view state.
 */
export function withoutHiddenAxes(selections: SceneObjectSelections, axesShown: boolean): SceneObjectSelections {
  return axesShown || selections.every((selection) => selection.kind !== 'axis')
    ? selections
    : selections.filter((selection) => selection.kind !== 'axis');
}

/**
 * A selected line, whichever of the two kinds it is. The question about the angle between
 * two lines and the construction of their intersection both take exactly this shape.
 */
export type LineSelection = Extract<SceneObjectSelection, { kind: 'segment' | 'edge' }>;

export const isLineSelection = (selection: SceneObjectSelection): selection is LineSelection =>
  selection.kind === 'segment' || selection.kind === 'edge';

const canonicalLine = (scene: Scene, selection: LineSelection): string[] => faceRefsForDisplay(scene, selection.pointIds);

/**
 * How many points this task's field holds — the field's own answer, not a number repeated
 * here.
 *
 * A plane is three points in this document (D-092), and a quadrilateral face has four.
 * Writing all four produced a task the application accepted and its own parser refused,
 * so the lesson was saved and then rejected on the next load: «в поле „Плоскость" нужно
 * 3 точек, указано 4», and the teacher got the default cube back. The face's plane is
 * named by three of its vertices in the traversal that names the face, which is what
 * «плоскость ABC» means at the board anyway.
 */
function planePoints(kind: TaskKind, key: string, refs: readonly string[]): string[] {
  const count = getTaskSpec(kind).slots.find((slot) => slot.key === key)?.count;
  return count === undefined ? [...refs] : refs.slice(0, count);
}

/**
 * The only rule that turns a selected pair into a supported school question. The result
 * uses the canonical task slot keys and canonical endpoint/face traversals expected by the
 * existing solvers and statement builder, and never more points than a field can hold.
 */
export function pairTask(selections: SceneObjectSelections, scene: Scene): PairTask | null {
  if (selections.length !== 2) return null;
  const [first, second] = selections;
  if (isLineSelection(first) && isLineSelection(second)) {
    // The first line chosen is the first one named: the statement reads in the order the
    // teacher picked the lines, not in alphabetical order of their letters.
    const lines = [canonicalLine(scene, first), canonicalLine(scene, second)];
    return {
      kind: 'angle-lines',
      label: tr('Найти угол между прямыми'),
      nextStep: tr('можно найти угол между прямыми'),
      slots: { l1: lines[0], l2: lines[1] },
    };
  }
  const point = first.kind === 'point' ? first : second.kind === 'point' ? second : null;
  const face = first.kind === 'face' ? first : second.kind === 'face' ? second : null;
  if (!point || !face) return null;
  return {
    kind: 'distance-point-plane',
    label: tr('Найти расстояние до плоскости'),
    nextStep: tr('можно найти расстояние до плоскости'),
    slots: {
      point: [point.id],
      plane: planePoints('distance-point-plane', 'plane', faceRefsForDisplay(scene, face.ids)),
    },
  };
}

/**
 * The number the drawing writes beside the selected object itself: the length of a
 * segment or an edge, the area of a face.
 *
 * Nothing is computed here. This is the same `segmentMeasures` / `faceMeasures` call
 * that stands as the first line of the inspector, and it takes the first quantity of
 * it. The label at the line and the row in the column therefore cannot drift apart:
 * the notation, the unit of length and the scale `a` all arrive from one place, and
 * the project gains no second way to write a length down.
 */
export function selectionMeasure(
  selection: SceneObjectSelection | null,
  faces: readonly FigureFace[],
  positionOf: (id: string) => V3 | null,
  scale: MeasureScale,
): Measurement | null {
  if (!selection) return null;
  if (selection.kind === 'segment' || selection.kind === 'edge') {
    const from = positionOf(selection.pointIds[0]);
    const to = positionOf(selection.pointIds[1]);
    if (!from || !to) return null;
    return segmentMeasures(from, to, scale)[0] ?? null;
  }
  if (selection.kind === 'face') {
    const key = faceKey(selection.ids);
    const face = faces.find((candidate) => faceKey(candidate.ids) === key);
    if (!face) return null;
    return faceMeasures(face.positions, scale)[0] ?? null;
  }
  // A point, a circle, a section and a solid are named by their own measurements in the
  // inspector. None of them has a single leading quantity worth carrying to the object
  // itself: coordinates are already written by the «Координаты» switch, and a volume does
  // not live at a drawing. A section's area is deliberately among them — it is usually
  // the answer of the task, and selecting the object must not write it on the board
  // (D-059).
  return null;
}
