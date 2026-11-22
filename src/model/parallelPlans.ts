import { tr } from '../i18n/messages';
/**
 * The pure core of the constructions of a plane's parallels: what a line through a point
 * parallel to another line (X1) and the projection of a point along a line onto a plane (X2)
 * build in a scene, worked out without any word of the drawing press.
 *
 * Two askers use it and get one answer (D-072): the drawing press (`app/parallelConstructions`),
 * which words the button, refuses what is already drawn and picks the selection, and the
 * solvers of the construction tasks (`solve/constructionTasks`), which word the answer. The
 * refusals of the geometry itself — the point is on the line, the line misses the body, the
 * direction is parallel to the plane — are this module's sentences, so the press and the task
 * never disagree about them.
 *
 * Nothing is stored beyond points of the model's own definitions (D-039): a point inside an
 * edge is `cross-lines`, a point inside a face is `cross-plane`, both with the line given by
 * a point and a direction (`along`).
 */

import { planeFromPoints } from '../geometry/section';
import { radIsZero, radSign } from '../math/rad';
import { capitalize } from '../math/format';
import { vCross, vDot, vEq, vIsZero, vSub, type V3 } from '../math/vec3';
import { topologyEdgeKeys, type FigureFace } from './figure';
import { lineThroughBody, type ChordEnd } from './parallelLine';
import { copyPlaneRef, readPlaneRef, resolvePlaneDef, type PointPlaneRef } from './planeRef';
import { resolveScene } from './resolveScene';
import { faceName, faceRefsForDisplay, lineNameForDisplay, planeNames, pointName } from './sceneNames';
import { addPoint, canonicalEdgeKey, findPointByDefinition, suggestAuxName } from './sceneObjects';
import { describePlane } from './sceneWording';
import type { PointDef, ResolvedScene, Scene, ScenePoint } from './types';

/** The words a refusal about a missing coordinate is made of, kept in one place. */
export const NO_COORDINATES = tr('У одной из точек, задающих прямую, или у выбранной точки нет координат');

export function positionOf(resolved: ResolvedScene, id: string): V3 | null {
  return resolved.byId.get(id)?.position ?? null;
}

/** The edges of the figure as canonical point-pair keys. */
export const edgeKeys = (faces: readonly FigureFace[]): Set<string> =>
  new Set(
    [...topologyEdgeKeys(faces)].map((key) => {
      const [a, b] = key.split('|');
      return canonicalEdgeKey(a, b);
    }),
  );

/** A point the construction stands on: reused where it can be, added where it cannot. */
export interface Placed {
  scene: Scene;
  id: string;
  at: V3;
  /** A new point had to be added. */
  fresh: boolean;
  /** The point stood there already, built by this very definition (not merely at that place). */
  byDefinition: boolean;
}

/**
 * The point a definition asks for: the one already built by this very definition, else one
 * that simply stands there (a twin would hide the conflict, D-039; a hidden one is brought
 * back), else a new one. `expected` is the place the planner worked out for the point, and a
 * definition that resolves elsewhere — a division the two formulas do not share the radicals
 * of — is refused rather than trusted.
 */
export function placePoint(
  scene: Scene,
  def: PointDef,
  expected: V3 | null,
  origin?: ScenePoint['origin'],
  name?: string,
): Placed | string {
  return place(scene, def, expected, { reuseCoincident: true, origin, name });
}

/** Preserve the exact dependency when a differently defined point happens to occupy the same place. */
export function placeDependentPoint(
  scene: Scene,
  def: PointDef,
  expected: V3 | null,
  origin?: ScenePoint['origin'],
  name?: string,
): Placed | string {
  return place(scene, def, expected, { reuseCoincident: false, origin, name });
}

function place(
  scene: Scene,
  def: PointDef,
  expected: V3 | null,
  options: { reuseCoincident: boolean; origin?: ScenePoint['origin']; name?: string },
): Placed | string {
  const { reuseCoincident, origin, name } = options;
  const probeId = '#probe';
  const probed = resolveScene({
    ...scene,
    points: [...scene.points, { id: probeId, name: '?', role: 'aux', def }],
  });
  const target = probed.byId.get(probeId);
  if (!target?.position) return capitalize(target?.error ?? tr('Точка не вычислена'));
  const at = target.position;
  if (expected && !vEq(at, expected)) return tr('Точное положение точки не удалось выразить');
  const built = findPointByDefinition(scene, def);
  const existing = built ?? (reuseCoincident ? pointStandingAt(scene, probed, at) : null);
  if (existing) {
    const shown = existing.hidden
      ? { ...scene, points: scene.points.map((point) => (point.id === existing.id ? { ...point, hidden: undefined } : point)) }
      : scene;
    return { scene: shown, id: existing.id, at, fresh: false, byDefinition: built !== null };
  }
  const added = addPoint(scene, {
    name: name ?? suggestAuxName(scene),
    role: 'aux',
    def,
    ...(origin === undefined ? {} : { origin }),
  });
  return { scene: added.scene, id: added.id, at, fresh: true, byDefinition: false };
}

/** The point standing at this place, if any — to name it in a sentence. */
export function pointStandingAt(scene: Scene, resolved: ResolvedScene, at: V3): ScenePoint | null {
  return (
    scene.points.find((point) => {
      const position = positionOf(resolved, point.id);
      return position !== null && vEq(position, at);
    }) ?? null
  );
}

/** Where on the drawing a place on the body's surface is, in words: “at point B”, “at a point of edge AB”. */
function surfacePlace(scene: Scene, resolved: ResolvedScene, end: ChordEnd): string {
  const standing = pointStandingAt(scene, resolved, end.at);
  if (standing) return tr('в точке {{0}}', [pointName(scene, standing.id)]);
  switch (end.kind) {
    case 'vertex':
      return tr('в точке {{0}}', [pointName(scene, end.pointId)]);
    case 'edge':
      return tr('в точке ребра {{0}}{{1}}', [pointName(scene, end.a), pointName(scene, end.b)]);
    case 'face':
      return tr('в точке грани {{0}}', [faceName(scene, end.refs)]);
  }
}

/* ──────────────────────────── X1: a line through a point ──────────────────────────── */

/** One end of the segment a line through a point draws: the point standing there and where on the body it is. */
export interface PlacedEnd {
  id: string;
  at: V3;
  /** A new point was added for this end. */
  fresh: boolean;
  /** Where on the body's surface the end is; `point` for the given point itself outside the body. */
  on: ChordEnd | { kind: 'point' };
  /** How the end is defined as a point — an intersection; `null` for the given point and for a vertex. */
  def: PointDef | null;
}

export type ChordPlan =
  | { ok: false; reason: string }
  | {
      ok: true;
      /** The scene with the points of the ends added (no segment). */
      scene: Scene;
      ends: [PlacedEnd, PlacedEnd];
      /** The segment between the ends is an edge of the figure. */
      edge: boolean;
    };

/**
 * The line through `point` parallel to `line` as the chord it cuts from the body, without the
 * press's own refusals (“already drawn”, “This line is an edge”): the solver answers those.
 *
 * A point outside the body draws the line from itself to the far end of the chord; a point
 * inside or on the surface draws the whole chord. The refusals are exactly the ones a teacher
 * would give aloud: the point is on the line itself, the line misses the figure or only
 * touches it, an end is beyond the radicals the platform writes.
 */
export function planChord(
  scene: Scene,
  resolved: ResolvedScene,
  faces: readonly FigureFace[],
  point: string,
  line: readonly [string, string],
): ChordPlan {
  const fail = (reason: string): ChordPlan => ({ ok: false, reason });
  const k = positionOf(resolved, point);
  const from = positionOf(resolved, line[0]);
  const to = positionOf(resolved, line[1]);
  if (!k || !from || !to) return fail(NO_COORDINATES);
  const kName = pointName(scene, point);
  const lineText = lineNameForDisplay(scene, line[0], line[1]);
  const direction = vSub(to, from);
  if (vIsZero(direction)) {
    return fail(tr('Точки {{0}} и {{1}} совпадают: направление не задано', [pointName(scene, line[0]), pointName(scene, line[1])]));
  }
  if (vIsZero(vCross(direction, vSub(k, from)))) {
    return fail(
      tr('{{0}} лежит на прямой {{1}}: прямая через {{2}} параллельно {{3}} — сама {{4}}', [kName, lineText, kName, lineText, lineText]),
    );
  }
  const chord = lineThroughBody(faces, k, direction);
  if (!chord.ok) {
    switch (chord.reason) {
      case 'misses':
        return fail(tr('Прямая через {{0}} параллельно {{1}} не проходит через фигуру', [kName, lineText]));
      case 'touches':
        return fail(
          tr('Прямая через {{0}} параллельно {{1}} касается фигуры только {{2}}', [
            kName,
            lineText,
            surfacePlace(scene, resolved, chord.end),
          ]),
        );
      case 'inexpressible':
        return fail(tr('Точки пересечения прямой с фигурой не удалось выразить точно'));
    }
  }
  const [near, far] = chord.ends;
  // The line is what is asked, whatever is drawn of it: an edge is an edge.
  const edges = edgeKeys(faces);
  if (near.kind === 'vertex' && far.kind === 'vertex' && edges.has(canonicalEdgeKey(near.pointId, far.pointId))) {
    const stand = (end: ChordEnd & { kind: 'vertex' }): PlacedEnd => ({ id: end.pointId, at: end.at, fresh: false, on: end, def: null });
    return { ok: true, scene, ends: [stand(near), stand(far)], edge: true };
  }
  // Along the direction the ends run near → far; the point splits the line into three parts.
  const along = (at: V3) => vDot(direction, vSub(at, k));
  // A point before the first end: the segment runs from it to the far end; behind the last
  // end: from the near end to it. Otherwise it is inside the chord and the chord is drawn.
  const ends: [ChordEnd | 'point', ChordEnd | 'point'] =
    radSign(along(near.at)) > 0 ? ['point', far] : radSign(along(far.at)) < 0 ? [near, 'point'] : [near, far];

  let next = scene;
  const placed: PlacedEnd[] = [];
  for (const end of ends) {
    if (end === 'point') {
      placed.push({ id: point, at: k, fresh: false, on: { kind: 'point' }, def: null });
      continue;
    }
    // K itself where it is an end; then a vertex; otherwise the intersection the end is.
    if (vEq(end.at, k)) {
      placed.push({ id: point, at: end.at, fresh: false, on: end, def: null });
      continue;
    }
    if (end.kind === 'vertex') {
      placed.push({ id: end.pointId, at: end.at, fresh: false, on: end, def: null });
      continue;
    }
    const def: PointDef =
      end.kind === 'edge'
        ? { kind: 'cross-lines', a: point, along: [line[0], line[1]], c: end.a, d: end.b }
        : { kind: 'cross-plane', a: point, along: [line[0], line[1]], refs: faceRefsForDisplay(scene, end.refs) };
    const built = placePoint(next, def, end.at, 'segment');
    if (typeof built === 'string') return fail(built);
    next = built.scene;
    placed.push({ id: built.id, at: end.at, fresh: built.fresh, on: end, def });
  }
  const pair: [PlacedEnd, PlacedEnd] = [placed[0], placed[1]];
  return {
    ok: true,
    scene: next,
    ends: pair,
    edge: pair[0].id !== pair[1].id && edges.has(canonicalEdgeKey(pair[0].id, pair[1].id)),
  };
}

/* ─────────────────────────── X2: a projection along a direction ─────────────────────────── */

export type ImagePlan =
  | { ok: false; reason: string }
  | {
      ok: true;
      scene: Scene;
      /** The point that is the image: the given one itself when it is already in the plane. */
      id: string;
      at: V3;
      /** A new point was added for the image. */
      fresh: boolean;
      /** The point is its own image. */
      inPlane: boolean;
      /** The image stood there already, built by this very definition. */
      byDefinition: boolean;
      /** How the image is defined as a point — the crossing of the line with the plane. */
      def: PointDef;
    };

/** A plane as a record writes it. */
export interface PlaneOfRecord extends PointPlaneRef {
  shift?: string;
}

/** The normal of a plane a record writes, or the sentence saying why the record fixes none. */
function planeNormal(scene: Scene, resolved: ResolvedScene, plane: PlaneOfRecord): V3 | string {
  if (plane.form === undefined) {
    // A face cycle: the first three corners that are not on one line fix its plane.
    const corners: V3[] = [];
    for (const id of plane.refs) {
      const position = positionOf(resolved, id);
      if (!position) return NO_COORDINATES;
      corners.push(position);
    }
    for (let index = 2; index < corners.length; index += 1) {
      const fixed = planeFromPoints(corners[0], corners[1], corners[index]);
      if (fixed) return fixed.normal;
    }
    return tr('Грань вырождена: все её вершины лежат на одной прямой');
  }
  const read = readPlaneRef(plane);
  if (typeof read === 'string') return read;
  const of = resolvePlaneDef(
    read,
    (id) => {
      const position = positionOf(resolved, id);
      return position ? { position } : { error: NO_COORDINATES };
    },
    (id) => pointName(scene, id),
    planeNames(scene),
  );
  return of.ok ? of.plane.normal : of.reason;
}

/**
 * The image of one point along a direction onto a plane, in a scene that may already carry
 * earlier images: `cross-plane` with `along`, reused where a point stands (D-039). A direction
 * parallel to the plane has no image along it.
 */
export function planImage(scene: Scene, point: string, along: readonly [string, string], plane: PlaneOfRecord): ImagePlan {
  const fail = (reason: string): ImagePlan => ({ ok: false, reason });
  const resolved = resolveScene(scene);
  const at = positionOf(resolved, point);
  const start = positionOf(resolved, along[0]);
  const end = positionOf(resolved, along[1]);
  if (!at || !start || !end) return fail(NO_COORDINATES);
  const direction = vSub(end, start);
  const alongText = lineNameForDisplay(scene, along[0], along[1]);
  if (vIsZero(direction)) {
    return fail(tr('Точки {{0}} и {{1}} совпадают: направление не задано', [pointName(scene, along[0]), pointName(scene, along[1])]));
  }
  // A moved plane keeps its normal, so the parallel test reads the plane where it stands.
  const normal = planeNormal(scene, resolved, plane);
  if (typeof normal === 'string') return fail(normal);
  if (radIsZero(vDot(normal, direction))) {
    const named =
      plane.form === undefined ? faceName(scene, plane.refs) : describePlane(scene, plane, 'field');
    return fail(tr('Прямая {{0}} параллельна плоскости {{1}}: проекции вдоль неё нет', [alongText, named]));
  }
  const def: PointDef = {
    kind: 'cross-plane',
    a: point,
    along: [along[0], along[1]],
    ...copyPlaneRef(plane),
    ...(plane.shift === undefined ? {} : { shift: plane.shift }),
  };
  const placed = placePoint(scene, def, null);
  if (typeof placed === 'string') return fail(placed);
  // A point already in the plane is its own image — no second point on top of it.
  if (vEq(placed.at, at)) return { ok: true, scene, id: point, at, fresh: false, inPlane: true, byDefinition: false, def };
  return {
    ok: true,
    scene: placed.scene,
    id: placed.id,
    at: placed.at,
    fresh: placed.fresh,
    inPlane: false,
    byDefinition: placed.byDefinition,
    def,
  };
}
