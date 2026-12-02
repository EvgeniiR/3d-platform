import { tr } from '../i18n/messages';
/**
 * Constructions on the coordinate frame (D-102): the projection of a point onto an axis or a
 * coordinate plane together with its perpendicular, and the rectangular box a point or a diagonal
 * spans. Planners only — a press is a store action (`project-onto-frame`,
 * `complete-coordinate-box`) that builds the plan, so the button, the context menu and the by-name
 * route cannot word or refuse it differently (D-072).
 */

import { displayName } from '../math/format';
import { RAD_ZERO, radEq } from '../math/rad';
import { vEq, vIsZero, type V3 } from '../math/vec3';
import type { FigureFace } from '../model/figure';
import {
  axisFoot,
  frameFoot,
  frameTargetOnto,
  frameTargetPlace,
  planeFoot,
  type CoordinateAxis,
  type CoordinatePlane,
  type FrameTarget,
} from '../model/coordinateFrame';
import { NO_COORDINATES, edgeKeys, placePoint, positionOf } from '../model/parallelPlans';
import { axisPerpendicularForm, coordinatePlaneForm } from '../model/planeRef';
import { pointName } from '../model/sceneNames';
import { canonicalEdgeKey, isFreePointName, nextIndexedName, preferredIndexedName, segmentId, withSegment } from '../model/sceneObjects';
import type { PointDef, ResolvedScene, Scene } from '../model/types';
import { withDrawnSegment, type ConstructionPlan } from './parallelConstructions';

/**
 * The index a projection of M onto the target prefers, as the textbook numbers them: the feet on
 * Ox, Oy, Oz are M₁, M₂, M₃ and those on Oxy, Oyz, Ozx are M₄, M₅, M₆. A taken name falls back
 * to the least free index.
 */
function frameTargetIndex(target: FrameTarget): number {
  return target.kind === 'axis' ? { x: 1, y: 2, z: 3 }[target.axis] : { xy: 4, yz: 5, zx: 6 }[target.plane];
}

/** The definition of the foot of the perpendicular from a point to the target. */
export function frameFootDef(point: string, target: FrameTarget): PointDef {
  return target.kind === 'axis'
    ? { kind: 'foot-line', point, axis: target.axis }
    : { kind: 'foot-plane', point, refs: [], form: coordinatePlaneForm(target.plane) };
}

/**
 * The projection of `point` onto the target, with the dashed perpendicular from the point to it.
 *
 * The foot is found by its definition first (D-039); an existing segment is left as the teacher
 * styled it. A point that lies on the target is its own projection, and another point standing at
 * the foot is not taken over: the refusal names it, as `add-derived-point` does.
 */
export function planFrameProjection(
  scene: Scene,
  resolved: ResolvedScene,
  faces: readonly FigureFace[],
  point: string,
  target: FrameTarget,
): ConstructionPlan {
  const at = positionOf(resolved, point);
  if (!at) return { ok: false, reason: NO_COORDINATES };
  const source = pointName(scene, point);
  const foot = frameFoot(at, target);
  if (vEq(foot, at)) {
    return { ok: false, reason: tr('Точка {{0}} лежит {{1}}: её проекция — она сама', [source, frameTargetPlace(target)]) };
  }
  // A foot at the origin is the origin: the point O (made as the box makes it, or the one that stands there), not a twin named like M₂.
  if (vIsZero(foot)) return planProjectionToOrigin(scene, faces, point, target, source);
  const base = scene.points.find((candidate) => candidate.id === point)?.name ?? '';
  const placed = placePoint(
    scene,
    frameFootDef(point, target),
    foot,
    undefined,
    preferredIndexedName(scene, base, frameTargetIndex(target)),
  );
  if (typeof placed === 'string') return { ok: false, reason: placed };
  if (!placed.fresh && !placed.byDefinition) {
    return { ok: false, reason: tr('Здесь уже есть точка {{0}}', [pointName(scene, placed.id)]) };
  }
  const drawn = withDrawnSegment(placed.scene, edgeKeys(faces), point, placed.id, { dashed: true });
  const name = pointName(drawn.scene, placed.id);
  if (!placed.fresh && (drawn.state === 'standing' || drawn.state === 'edge')) {
    return {
      ok: true,
      scene,
      label: frameProjectionLabel(source, target),
      message: tr('Эта точка уже построена: {{0}}', [name]),
      select: { kind: 'point', id: placed.id },
      done: true,
    };
  }
  return {
    ok: true,
    scene: drawn.scene,
    label: frameProjectionLabel(source, target),
    message: placed.fresh
      ? tr('Построена проекция {{0}} точки {{1}} {{2}}; перпендикуляр проведён штриховой линией', [name, source, frameTargetOnto(target)])
      : tr('Перпендикуляр {{0}}{{1}} проведён штриховой линией', [source, name]),
    select: placed.fresh
      ? { kind: 'point', id: placed.id }
      : { kind: 'segment', id: segmentId(point, placed.id), pointIds: [point, placed.id] },
    done: false,
  };
}

/**
 * The projection of a point that lands on the origin (a point on an axis, projected onto another
 * axis or onto the plane through it): the origin point and the dashed perpendicular to it.
 */
function planProjectionToOrigin(
  scene: Scene,
  faces: readonly FigureFace[],
  point: string,
  target: FrameTarget,
  source: string,
): ConstructionPlan {
  const label = frameProjectionLabel(source, target);
  const walked = walkVertices(scene, [{ def: { kind: 'origin' }, at: { x: RAD_ZERO, y: RAD_ZERO, z: RAD_ZERO }, base: 'O' }]);
  if (typeof walked === 'string') return { ok: false, reason: walked };
  const origin = walked.ids[0];
  const drawn = withDrawnSegment(walked.scene, edgeKeys(faces), point, origin, { dashed: true });
  const fresh = walked.created.length > 0;
  if (!fresh && (drawn.state === 'standing' || drawn.state === 'edge')) {
    return {
      ok: true,
      scene,
      label,
      message: tr('Отрезок {{0}}{{1}} уже проведён', [displayName(source), displayName(pointName(scene, origin))]),
      select: { kind: 'segment', id: segmentId(point, origin), pointIds: [point, origin] },
      done: true,
    };
  }
  return {
    ok: true,
    scene: drawn.scene,
    label,
    message: tr('Проекция точки {{0}} {{1}} — начало координат {{2}}; перпендикуляр проведён штриховой линией', [
      displayName(source),
      frameTargetOnto(target),
      displayName(pointName(drawn.scene, origin)),
    ]),
    select: fresh ? { kind: 'point', id: origin } : { kind: 'segment', id: segmentId(point, origin), pointIds: [point, origin] },
    done: false,
  };
}

/** The button's own words: «Построить проекцию точки M на плоскость Oxy». */
export function frameProjectionLabel(source: string, target: FrameTarget): string {
  return tr('Построить проекцию точки {{0}} {{1}}', [source, frameTargetOnto(target)]);
}

/* ───────────────────────────── the vertices of a box ───────────────────────────── */

/**
 * One vertex of a construction on the frame: the point that already is it (the source, A or B),
 * or the definition it is built by, where it stands, and the name a new point takes its index from.
 */
export type FrameVertex = { existing: string; at: V3 } | { def: PointDef; at: V3; base: string; index?: number };

/** The vertices walked, in order, with what the walk did to the scene. */
export interface WalkedVertices {
  scene: Scene;
  /** The point standing at each vertex. */
  ids: string[];
  /** The new points, in the order they were made. */
  created: string[];
  /** The points taken for a vertex because they stand there, not because they are built so. */
  coincided: string[];
}

const isOrigin = (scene: Scene, id: string): boolean => scene.points.some((point) => point.id === id && point.def.kind === 'origin');

/** The name of the origin point: the letter O while it is free, then O1, O2, … */
const originName = (scene: Scene): string => (isFreePointName(scene, 'O') ? 'O' : nextIndexedName(scene, 'O'));

/**
 * The one walk the box and the radius vector share. A vertex is found by its definition first;
 * failing that, a point standing exactly there is taken (the source, O or a vertex of the figure
 * as much as any other) and named in the message; failing that, a point is made. So no two
 * points ever stand at one position and a second walk makes nothing (D-072). A definition that
 * does not resolve where the planner worked it out is refused with `placePoint`'s sentence.
 */
export function walkVertices(scene: Scene, vertices: readonly FrameVertex[]): WalkedVertices | string {
  let current = scene;
  const ids: string[] = [];
  const created: string[] = [];
  const coincided: string[] = [];
  // The points the press starts from are vertices by being the request's ends, not by coincidence.
  const sources = new Set(vertices.flatMap((vertex) => ('existing' in vertex ? [vertex.existing] : [])));
  for (const vertex of vertices) {
    if ('existing' in vertex) {
      ids.push(vertex.existing);
      continue;
    }
    const name =
      vertex.def.kind === 'origin'
        ? originName(current)
        : vertex.index !== undefined
          ? preferredIndexedName(current, vertex.base, vertex.index)
          : nextIndexedName(current, vertex.base);
    const placed = placePoint(current, vertex.def, vertex.at, undefined, name);
    if (typeof placed === 'string') return placed;
    current = placed.scene;
    ids.push(placed.id);
    if (placed.fresh) created.push(placed.id);
    else if (!placed.byDefinition && !created.includes(placed.id) && !sources.has(placed.id) && !coincided.includes(placed.id))
      coincided.push(placed.id);
  }
  return { scene: current, ids, created, coincided };
}

/** What a box is built on: one point and the origin, or two points that are opposite vertices. */
export type CoordinateBoxRequest = { kind: 'point'; point: string } | { kind: 'pair'; a: string; b: string };

/** The 12 edges of a box whose vertices are indexed by the bits (x, y, z): two vertices differing in one bit. */
const BOX_EDGES: readonly (readonly [number, number])[] = [0, 1, 2, 3, 4, 5, 6, 7].flatMap((from) =>
  [1, 2, 4].filter((bit) => (from & bit) === 0).map((bit): readonly [number, number] => [from, from | bit]),
);

/** The box of a point M and the origin: O, the feet on the axes, the feet on the coordinate planes, M. */
function pointBoxVertices(scene: Scene, point: string, m: V3): FrameVertex[] {
  const base = scene.points.find((candidate) => candidate.id === point)?.name ?? '';
  const onAxis = (axis: CoordinateAxis): FrameVertex => ({
    def: { kind: 'foot-line', point, axis },
    at: axisFoot(m, axis),
    base,
    index: frameTargetIndex({ kind: 'axis', axis }),
  });
  const planeAxes: Record<CoordinatePlane, readonly [CoordinateAxis, CoordinateAxis]> = { xy: ['x', 'y'], yz: ['y', 'z'], zx: ['z', 'x'] };
  // A foot on a plane that is also the foot on one of the plane's axes (M has a zero coordinate there) is that axis foot:
  // the corner is one construction and one name, whichever of the box and the radius vector comes first.
  const onPlane = (plane: CoordinatePlane): FrameVertex => {
    const at = planeFoot(m, plane);
    const axis = planeAxes[plane].find((candidate) => vEq(at, axisFoot(m, candidate)));
    if (axis) return onAxis(axis);
    return {
      def: { kind: 'foot-plane', point, refs: [], form: coordinatePlaneForm(plane) },
      at,
      base,
      index: frameTargetIndex({ kind: 'plane', plane }),
    };
  };
  // Indexed by the bits (x, y, z): 000 O, 100 Mx, 010 My, 110 Mxy, 001 Mz, 101 Mzx, 011 Myz, 111 M.
  return [
    { def: { kind: 'origin' }, at: { x: RAD_ZERO, y: RAD_ZERO, z: RAD_ZERO }, base: 'O' },
    onAxis('x'),
    onAxis('y'),
    onPlane('xy'),
    onAxis('z'),
    onPlane('zx'),
    onPlane('yz'),
    { existing: point, at: m },
  ];
}

/**
 * The box with the opposite vertices A and B and faces parallel to the coordinate planes. Each
 * of the six other vertices is the foot of A or B on the plane through the other perpendicular to
 * an axis — Atanasyan's way to a point's coordinates, defined when a point lies in a coordinate
 * plane too.
 */
function pairBoxVertices(scene: Scene, a: string, b: string, at: { a: V3; b: V3 }): FrameVertex[] {
  const nameOf = (id: string) => scene.points.find((candidate) => candidate.id === id)?.name ?? '';
  /** The vertex whose coordinate along each axis is B's where the bit is set and A's where it is not. */
  const corner = (index: number): V3 => ({
    x: (index & 1 ? at.b : at.a).x,
    y: (index & 2 ? at.b : at.a).y,
    z: (index & 4 ? at.b : at.a).z,
  });
  /** Vertex `index` as the foot of `from` on the plane through `through` perpendicular to `axis`. */
  const foot = (index: number, from: string, through: string, axis: CoordinateAxis): FrameVertex => ({
    def: { kind: 'foot-plane', point: from, refs: [through], form: axisPerpendicularForm(axis) },
    at: corner(index),
    base: nameOf(from),
  });
  // Bits (x, y, z): a set bit takes B's coordinate.
  return [
    { existing: a, at: at.a }, // 000
    foot(1, a, b, 'x'), // (xB, yA, zA)
    foot(2, a, b, 'y'), // (xA, yB, zA)
    foot(3, b, a, 'z'), // (xB, yB, zA)
    foot(4, a, b, 'z'), // (xA, yA, zB)
    foot(5, b, a, 'y'), // (xB, yA, zB)
    foot(6, b, a, 'x'), // (xA, yB, zB)
    { existing: b, at: at.b }, // 111
  ];
}

/** A plane of the frame as a level along its axis: the coordinate plane (no point), or the plane through a point perpendicular to the axis. */
export interface FrameLevel {
  axis: CoordinateAxis;
  point: string | null;
}

/**
 * The two box vertices on the line two frame planes share (D-102, D-103). The line is parallel to the third
 * axis, and its points the box already names are: the two vertices of the box of the through point, when
 * the planes pass through one point or one of them is a coordinate plane; the two vertices of the box on
 * the diagonal between the through points, when they differ. So the line coincides with the box's edge
 * and no twin of a box vertex appears. Two coordinate planes meet in an axis, which needs no vertices: the
 * caller answers that case with the axis itself.
 */
export function frameLineVertices(
  scene: Scene,
  resolved: ResolvedScene,
  one: FrameLevel,
  other: FrameLevel,
): [FrameVertex, FrameVertex] | string {
  const axes: readonly CoordinateAxis[] = ['x', 'y', 'z'];
  const bit = (axis: CoordinateAxis): number => 1 << axes.indexOf(axis);
  const third = axes.find((axis) => axis !== one.axis && axis !== other.axis) as CoordinateAxis;
  let vertices: FrameVertex[];
  let start: number;
  if (one.point === other.point || one.point === null || other.point === null) {
    // One box: the level of a plane through the point is the point's coordinate (a set bit), of a coordinate plane zero.
    const through = one.point ?? other.point;
    // Two coordinate planes meet in an axis, which is the frame's own line: nothing here names it.
    if (through === null) return NO_COORDINATES;
    const m = positionOf(resolved, through);
    if (!m) return NO_COORDINATES;
    vertices = pointBoxVertices(scene, through, m);
    start = (one.point === null ? 0 : bit(one.axis)) | (other.point === null ? 0 : bit(other.axis));
  } else {
    const a = positionOf(resolved, one.point);
    const b = positionOf(resolved, other.point);
    if (!a || !b) return NO_COORDINATES;
    // Bits not set take the first point's coordinate, set ones the second's.
    vertices = pairBoxVertices(scene, one.point, other.point, { a, b });
    start = bit(other.axis);
  }
  const first = vertices[start];
  const second = vertices[start | bit(third)];
  const at = (vertex: FrameVertex): V3 => vertex.at;
  if (vEq(at(first), at(second))) {
    return tr('Вершины параллелепипеда на этой прямой совпадают: второй её точки среди вершин нет');
  }
  return [first, second];
}

/** What a request builds, by how many coordinates of the diagonal's two ends differ. */
export type CoordinateBoxShape =
  | { kind: 'box' }
  /** Two coordinates differ: a rectangle with the diagonal, in a plane parallel to a coordinate plane. */
  | { kind: 'rectangle' }
  /** The coordinates cannot be read (a point that does not resolve): the entry stays, disabled. */
  | { kind: 'unreadable'; reason: string }
  /** Nothing to build — the ends coincide, or differ in one coordinate (a segment parallel to an axis): the entry is not offered. */
  | { kind: 'none'; reason: string };

const AXIS_NAMES: readonly string[] = ['Ox', 'Oy', 'Oz'];

/** The diagonal's name as the messages and the labels say it: «OM» for a point, «AB» for a pair. */
function diagonalName(scene: Scene, request: CoordinateBoxRequest, origin?: string): string {
  const name = (id: string) => displayName(pointName(scene, id));
  if (request.kind === 'pair') return `${name(request.a)}${name(request.b)}`;
  return origin ? `${name(origin)}${name(request.point)}` : radiusVectorName(scene, request.point);
}

/**
 * The shape a request builds, read from the coordinates alone: three differing coordinates give
 * the box, two a rectangle, one a segment parallel to an axis — no box and no rectangle, so
 * nothing is offered — and none a single position.
 */
export function coordinateBoxShape(scene: Scene, resolved: ResolvedScene, request: CoordinateBoxRequest): CoordinateBoxShape {
  let from: V3 | null;
  let to: V3 | null;
  if (request.kind === 'point') {
    from = { x: RAD_ZERO, y: RAD_ZERO, z: RAD_ZERO };
    to = positionOf(resolved, request.point);
  } else {
    from = positionOf(resolved, request.a);
    to = positionOf(resolved, request.b);
  }
  if (!from || !to) return { kind: 'unreadable', reason: NO_COORDINATES };
  const differing = ([from.x, from.y, from.z] as const).flatMap((value, axis) => (radEq(value, [to.x, to.y, to.z][axis]) ? [] : [axis]));
  if (differing.length === 3) return { kind: 'box' };
  if (differing.length === 2) return { kind: 'rectangle' };
  const diagonal = diagonalName(scene, request);
  if (differing.length === 0) {
    return {
      kind: 'none',
      reason:
        request.kind === 'point'
          ? tr('Точка совпадает с началом координат')
          : tr('Точки {{0}} и {{1}} совпадают: диагонали нет', [pointName(scene, request.a), pointName(scene, request.b)]),
    };
  }
  const axis = AXIS_NAMES[differing[0]];
  return {
    kind: 'none',
    reason:
      request.kind === 'point'
        ? tr('Точка {{0}} лежит на оси {{1}}: параллелепипеда нет, её координата — длина отрезка {{2}}', [
            displayName(pointName(scene, request.point)),
            axis,
            diagonal,
          ])
        : tr('Отрезок {{0}} параллелен оси {{1}}: параллелепипеда нет', [diagonal, axis]),
  };
}

/** The entry's own words: the box, or the rectangle that stands in its place when two coordinates are shared. */
export function coordinateBoxLabel(scene: Scene, resolved: ResolvedScene, request: CoordinateBoxRequest): string {
  const diagonal = diagonalName(scene, request);
  if (coordinateBoxShape(scene, resolved, request).kind === 'rectangle')
    return tr('Достроить прямоугольник с диагональю {{0}}', [diagonal]);
  return request.kind === 'point'
    ? tr('Достроить прямоугольный параллелепипед')
    : tr('Достроить прямоугольный параллелепипед с диагональю {{0}}', [diagonal]);
}

/**
 * The rectangular box a point spans with the origin, or two points span as a diagonal, with its
 * twelve edges dashed (D-102) — or, when the ends share a coordinate, the rectangle with that
 * diagonal and its four sides. Vertices that coincide are one point, edges with one end are not
 * drawn, a segment that stands is left as the teacher styled it, and a second press finds
 * everything built and says so. Ends that differ in one coordinate span no figure (`coordinateBoxShape`).
 */
export function planCoordinateBox(
  scene: Scene,
  resolved: ResolvedScene,
  faces: readonly FigureFace[],
  request: CoordinateBoxRequest,
): ConstructionPlan {
  const shape = coordinateBoxShape(scene, resolved, request);
  if (shape.kind === 'none' || shape.kind === 'unreadable') return { ok: false, reason: shape.reason };
  const label = coordinateBoxLabel(scene, resolved, request);
  let vertices: FrameVertex[];
  if (request.kind === 'point') {
    const m = positionOf(resolved, request.point);
    if (!m) return { ok: false, reason: NO_COORDINATES };
    vertices = pointBoxVertices(scene, request.point, m);
  } else {
    const a = positionOf(resolved, request.a);
    const b = positionOf(resolved, request.b);
    if (!a || !b) return { ok: false, reason: NO_COORDINATES };
    vertices = pairBoxVertices(scene, request.a, request.b, { a, b });
  }
  const walked = walkVertices(scene, vertices);
  if (typeof walked === 'string') return { ok: false, reason: walked };
  let next = walked.scene;
  const standing = edgeKeys(faces);
  const seen = new Set<string>();
  let changed = walked.created.length > 0 || next !== scene;
  for (const [from, to] of BOX_EDGES) {
    const a = walked.ids[from];
    const b = walked.ids[to];
    const key = canonicalEdgeKey(a, b);
    if (a === b || vEq(vertices[from].at, vertices[to].at) || seen.has(key)) continue;
    seen.add(key);
    const drawn = withDrawnSegment(next, standing, a, b, { dashed: true });
    next = drawn.scene;
    if (drawn.state === 'drawn' || drawn.state === 'restored') changed = true;
    // The line two planes share is an edge of the box now: it is dashed with the others. A segment the teacher drew keeps its look.
    const line = next.segments.find((segment) => segment.id === segmentId(a, b) && segment.extend && !segment.dashed);
    if (line) {
      next = { ...next, segments: next.segments.map((segment) => (segment === line ? { ...segment, dashed: true as const } : segment)) };
      changed = true;
    }
  }
  const rectangle = shape.kind === 'rectangle';
  if (!changed) {
    return {
      ok: true,
      scene,
      label,
      message: rectangle ? tr('Прямоугольник уже достроен') : tr('Параллелепипед уже достроен'),
      select: null,
      done: true,
    };
  }
  const names = (ids: readonly string[]): string =>
    [...ids]
      .sort(
        (a, b) =>
          Number(!isOrigin(next, a)) - Number(!isOrigin(next, b)) ||
          pointName(next, a).localeCompare(pointName(next, b), 'en', { numeric: true }),
      )
      .map((id) => displayName(pointName(next, id)))
      .join(', ');
  const diagonal = diagonalName(next, request, request.kind === 'point' ? walked.ids[0] : undefined);
  const created = walked.created.length > 0 ? names(walked.created) : null;
  const built = rectangle
    ? created
      ? tr('Построен прямоугольник с диагональю {{0}}; новые вершины: {{1}}; стороны проведены штриховыми линиями', [diagonal, created])
      : tr('Построен прямоугольник с диагональю {{0}}; стороны проведены штриховыми линиями', [diagonal])
    : created
      ? tr('Построен прямоугольный параллелепипед с диагональю {{0}}; новые вершины: {{1}}; рёбра проведены штриховыми линиями', [
          diagonal,
          created,
        ])
      : tr('Построен прямоугольный параллелепипед с диагональю {{0}}; рёбра проведены штриховыми линиями', [diagonal]);
  return {
    ok: true,
    scene: next,
    label,
    message: walked.coincided.length > 0 ? `${built}. ${tr('Совпали с вершинами: {{0}}', [names(walked.coincided)])}` : built,
    select: null,
    done: false,
  };
}

/* ───────────────────────────── the radius vector ───────────────────────────── */

/**
 * `from → to` as a vector on the scene: a figure edge gets its arrow at `to`; a drawn segment
 * is turned the right way round, loses its dash and its extension and is brought back if it was
 * hidden; a missing segment is drawn. Any other look the teacher gave it stays.
 */
export function withVector(scene: Scene, edges: ReadonlySet<string>, from: string, to: string): { scene: Scene; changed: boolean } {
  const key = canonicalEdgeKey(from, to);
  if (edges.has(key)) {
    const current = scene.edgeStyles.find((style) => style.key === key) ?? { key };
    if (current.arrowTo === to) return { scene, changed: false };
    const { extend: _extend, ...rest } = current;
    return {
      scene: { ...scene, edgeStyles: [...scene.edgeStyles.filter((style) => style.key !== key), { ...rest, arrowTo: to }] },
      changed: true,
    };
  }
  const existing = scene.segments.find((segment) => segment.id === segmentId(from, to));
  if (!existing) return { scene: withSegment(scene, edges, from, to, 'drawn', { arrow: true }), changed: true };
  const { dashed: _dashed, extend: _extend, hidden: _hidden, ...rest } = existing;
  const turned = { ...rest, a: from, b: to, arrow: true as const };
  if (JSON.stringify(turned) === JSON.stringify(existing)) return { scene, changed: false };
  return { scene: { ...scene, segments: scene.segments.map((segment) => (segment === existing ? turned : segment)) }, changed: true };
}

/** The radius vector's own name: «OM», the origin's letter first. */
export function radiusVectorName(scene: Scene, point: string): string {
  const origin = scene.points.find((candidate) => candidate.def.kind === 'origin');
  return `${displayName(origin?.name ?? originName(scene))}${displayName(pointName(scene, point))}`;
}

/**
 * OM = OMx + MxMxy + MxyM: the path from the origin along the box, each leg a vector in the
 * direction of travel, and OM itself, all built over the same vertices as the box so that the
 * points are the ones the box uses (D-072, D-102). Legs of no length are not drawn; a leg that
 * is a figure edge or a segment already there is turned into a vector, not duplicated.
 */
export function planRadiusVector(scene: Scene, resolved: ResolvedScene, faces: readonly FigureFace[], point: string): ConstructionPlan {
  const label = tr('Разложить радиус-вектор {{0}}', [radiusVectorName(scene, point)]);
  const m = positionOf(resolved, point);
  if (!m) return { ok: false, reason: NO_COORDINATES };
  if (vIsZero(m)) return { ok: false, reason: tr('Точка совпадает с началом координат') };
  const all = pointBoxVertices(scene, point, m);
  // O, Mx, Mxy and M of the box: the path of the decomposition and its end.
  const path = [0, 1, 3, 7].map((index) => all[index]);
  const walked = walkVertices(scene, path);
  if (typeof walked === 'string') return { ok: false, reason: walked };
  let next = walked.scene;
  let changed = walked.created.length > 0 || next !== scene;
  const standing = edgeKeys(faces);
  const legs: [number, number][] = [
    [0, 1],
    [1, 2],
    [2, 3],
  ];
  const drawn = new Set<string>();
  const named: string[] = [];
  for (const [from, to] of [...legs, [0, 3] as [number, number]]) {
    const a = walked.ids[from];
    const b = walked.ids[to];
    const key = canonicalEdgeKey(a, b);
    if (a === b || vEq(path[from].at, path[to].at) || drawn.has(key)) continue;
    drawn.add(key);
    const vector = withVector(next, standing, a, b);
    next = vector.scene;
    if (vector.changed) changed = true;
    if (key !== canonicalEdgeKey(walked.ids[0], walked.ids[3]))
      named.push(`${displayName(pointName(next, a))}${displayName(pointName(next, b))}`);
  }
  if (!changed) return { ok: true, scene, label, message: tr('Радиус-вектор уже разложен'), select: null, done: true };
  const name = radiusVectorName(next, point);
  return {
    ok: true,
    scene: next,
    label,
    message:
      named.length > 0
        ? coordinateBoxShape(scene, resolved, { kind: 'point', point }).kind === 'rectangle'
          ? tr('Радиус-вектор {{0}} разложен вдоль сторон прямоугольника: {{1}}', [name, named.join(', ')])
          : tr('Радиус-вектор {{0}} разложен вдоль рёбер параллелепипеда: {{1}}', [name, named.join(', ')])
        : tr('Радиус-вектор {{0}} лежит на оси: разлагать нечего, он показан вектором', [name]),
    select: null,
    done: false,
  };
}
