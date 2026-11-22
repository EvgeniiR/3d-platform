/**
 * Turning a scene's definitions into coordinates: `resolveScene` and the lookup of a point by
 * position.
 */

import { tr } from '../i18n/messages';
import { displayName } from '../math/format';
import { parseExact } from '../math/parse';
import { radDiv, radFromRat, radIsZero, radNeg, radSign, radSqrt } from '../math/rad';
import { rat } from '../math/rational';
import {
  type V3,
  V3_ZERO,
  vAdd,
  vCentroid,
  vCross,
  vDivide,
  vEq,
  vIsZero,
  vLenSq,
  vMid,
  vScale,
  vScaleRat,
  vSub,
  vDot,
  vParallel,
} from '../math/vec3';
import { contourCornerIds, convexHullFaces } from '../geometry/hull';
import { crossFailureText, crossLines, crossPlane, crossPlanes, crossPlanesFailureText, pointOnCrossing } from '../geometry/cross';
import { footOnLine, footOnPlane, planeSweep, pointOfPlane, shiftPlane, type Plane } from '../geometry/section';
import { traceEndpoint } from './faceTrace';
import { faceCircumcircle, faceIncircle } from './faceCircles';
import { dihedralDirection, dihedralTip } from './dihedral';
import { bisectorFoot, commonPerpendicular, commonPerpendicularFailureText, triangleCentre } from './triangleCentres';
import { type BodyGeometry, sceneBodyLookup } from './bodies';
import { circleGeometryLookup } from './circles';
import { intersectLineCircle } from './circleIntersection';
import { intersectLineSphere, SPHERE_INTERSECTION_MISS } from './sphereIntersection';
import { circleFrameLookup, pointOnCircle } from './onCircle';
import { bodySurfacePoint } from './bodySurface';
import { recognizePolyhedronCenter } from './polyhedronCenter';
import { coneSphere, polyhedronSphere } from './sphereCenters';
import { axisDirection, axisFoot, axisLabel } from './coordinateFrame';
import { coordinatePlaneForm, formatPlane, readPlaneRef, resolvePlaneDef, type PlaneDef, type PointPlaneRef } from './planeRef';
import {
  SPACE_TARGET,
  type FaceTraceSource,
  type PointDef,
  type ResolvedPoint,
  type ResolvedScene,
  type Scene,
  type ScenePoint,
  type TriangleSupportPlane,
} from './types';
import { definitionPlaneRef, parseHomothetyFactor, parseRatioParts, planeShare } from './definitions';
import { planeNames } from './sceneNames';
import { rayLengthPosition, squaredLength, triangleFacePlane, triangleVerticesByLengths } from './lengthConstructions';
import { sectionPlaneRef } from './sceneObjects';
import { targetSweep, type SectionTarget } from './sections';
import { developSurfaceRoute, type SurfaceRouteGeometry } from './surfaceRoute';
import type { FigureFace } from './figure';

type PointResolution = { position: V3 | null; error: string | null; surfaceRoute?: SurfaceRouteGeometry };

/**
 * A definition's plane read into its roles, or why it cannot be read.
 *
 * Without a form the refs are a face cycle or three points, and only the first three fix the
 * plane — read as they always were, so a record written before the forms resolves to the
 * very plane it did. A form is read by `readPlaneRef`, structure first.
 */
function definitionPlane(def: PointPlaneRef): PlaneDef | string {
  if (def.form === undefined) {
    return def.refs.length < 3 ? tr('Для плоскости нужны три точки') : { form: 'points', points: def.refs };
  }
  return readPlaneRef(definitionPlaneRef(def));
}

/** Computing the coordinates of all points with their dependencies (a midpoint of a midpoint, etc.). */
export function resolveScene(scene: Scene): ResolvedScene {
  const byId = new Map<string, ScenePoint>();
  for (const p of scene.points) byId.set(p.id, p);

  const cache = new Map<string, PointResolution>();
  const visiting = new Set<string>();

  const nameOf = (id: string) => displayName(byId.get(id)?.name ?? '?');

  function resolve(id: string): PointResolution {
    const cached = cache.get(id);
    if (cached) return cached;
    if (visiting.has(id)) {
      const result = { position: null, error: tr('Точки заданы друг через друга по кругу') };
      cache.set(id, result);
      return result;
    }
    const point = byId.get(id);
    if (!point) return { position: null, error: tr('Точка не найдена') };

    visiting.add(id);
    const result = computePoint(point.def);
    visiting.delete(id);
    cache.set(id, result);
    return result;
  }

  function dependency(refId: string): { position: V3 } | { error: string } {
    if (!byId.has(refId)) return { error: tr('зависит от удалённой точки') };
    const r = resolve(refId);
    if (!r.position) return { error: tr('точка {{0}} задана неверно', [nameOf(refId)]) };
    return { position: r.position };
  }

  /**
   * The plane of a moved section, as `resolveSections` moves it: by a share of the
   * polyhedron's extent across the plane, measured over the vertices of the figure.
   *
   * The polyhedron is its vertices (D-030), and the least and greatest n·v over a convex
   * body are reached at vertices, so this is the same sweep the section takes over the
   * faces of the hull. A vertex that does not resolve makes the whole figure unresolved,
   * and the point then says which vertex it waits for.
   *
   * A scene without a polyhedron has no vertices; a plane across the axis of a cylinder or a cone is
   * then moved over the axis segment, the very extent the section of a round solid sweeps
   * (`targetSweep`), so a point on the axis follows the section when its plane is moved.
   */
  function movedPlane(plane: Plane, shift: string, axis?: readonly [V3, V3]): Plane | string {
    const share = planeShare(shift);
    if (share === null) return tr('Перенос плоскости записан неверно');
    const vertices: V3[] = [];
    for (const point of scene.points) {
      if (point.role !== 'vertex') continue;
      const found = dependency(point.id);
      if ('error' in found) return found.error;
      vertices.push(found.position);
    }
    const alongAxis = vertices.length === 0 && axis !== undefined && vParallel(plane.normal, vSub(axis[1], axis[0]));
    const sweep = planeSweep(plane.normal, alongAxis ? axis : vertices);
    if (!sweep) return tr('В сцене нет многогранника, поперёк которого переносится плоскость');
    return shiftPlane(plane, radFromRat(share), sweep) ?? tr('Перенесённая плоскость не выражается точно');
  }

  /** Every body resolved once for all surface-point definitions; a body may take its radius from another one. */
  const positionOf = (id: string): V3 | string => {
    const result = dependency(id);
    return 'error' in result ? result.error : result.position;
  };
  const bodyLookup = sceneBodyLookup(scene.bodies, positionOf);
  const circleLookup = circleGeometryLookup(scene, positionOf, bodyLookup);
  const circleFrameOf = circleFrameLookup(scene, positionOf, circleLookup);

  function bodyGeometryOf(bodyId: string): BodyGeometry | string {
    if (!scene.bodies.some((item) => item.id === bodyId)) return tr('Тело, на котором стояла точка, удалено');
    return bodyLookup(bodyId);
  }

  function trianglePlane(support: TriangleSupportPlane): Plane | string {
    if (support.kind === 'face') return triangleFacePlane(support.refs, dependency);
    const section = support.kind === 'section' ? scene.sections.find((item) => item.id === support.id) : undefined;
    const ref =
      support.kind === 'coordinate' ? { refs: [], form: coordinatePlaneForm(support.plane) } : section ? sectionPlaneRef(section) : null;
    if (ref === null) return tr('Плоскость треугольника удалена');
    const read = readPlaneRef(ref);
    if (typeof read === 'string') return read;
    const outcome = resolvePlaneDef(read, dependency, nameOf, planeNames(scene));
    if (!outcome.ok) return outcome.reason;
    if (section?.shift === undefined) return outcome.plane;
    const share = planeShare(section.shift);
    if (share === null) return tr('Перенос плоскости записан неверно');
    const amount = radFromRat(share);
    if (radIsZero(amount)) return outcome.plane;
    if (section.target === undefined) return movedPlane(outcome.plane, section.shift);
    let target: SectionTarget;
    if (section.target === SPACE_TARGET) target = { kind: 'space', points: [] };
    else {
      const geometry = bodyGeometryOf(section.target);
      if (typeof geometry === 'string') return geometry;
      target = { kind: 'body', id: section.target, geometry };
    }
    const sweep = targetSweep(outcome.plane.normal, target, []);
    return typeof sweep === 'string'
      ? sweep
      : (shiftPlane(outcome.plane, amount, sweep) ?? tr('Перенесённая плоскость не выражается точно'));
  }

  // Wait until a route actually needs the hull. Both the point and its folded path
  // lose their meaning if either stored face ceases to be a face of the current figure.
  let routeFaces: FigureFace[] | undefined;
  function facesForSurfaceRoutes(): FigureFace[] {
    if (routeFaces) return routeFaces;
    const vertices = [];
    const positions = new Map<string, V3>();
    for (const point of scene.points) {
      if (point.role !== 'vertex') continue;
      const result = dependency(point.id);
      if ('error' in result) return [];
      positions.set(point.id, result.position);
      vertices.push({ id: point.id, position: result.position });
    }
    routeFaces = convexHullFaces(vertices).faces.map((ids) => ({ ids, positions: ids.map((id) => positions.get(id)!) }));
    return routeFaces;
  }

  // The hull depends only on its source vertices. Resolve them through the same dependency walk
  // as the trace endpoints, so a malformed document cannot create a second, recursive resolve.
  const traceHulls = new Map<string | undefined, ReadonlySet<string>>();
  const faceKey = (refs: readonly string[]) => JSON.stringify([...refs].sort());
  function hullFacesOf(owner: string | undefined): ReadonlySet<string> {
    const cached = traceHulls.get(owner);
    if (cached) return cached;
    const ids =
      owner === undefined
        ? scene.points.filter((point) => point.role === 'vertex').map((point) => point.id)
        : scene.polyhedra.find((candidate) => candidate.id === owner)?.refs;
    if (!ids) return new Set();
    const positions = new Map<string, V3>();
    for (const id of ids) {
      const vertex = dependency(id);
      if ('error' in vertex) return new Set();
      positions.set(id, vertex.position);
    }
    const hull = convexHullFaces([...positions].map(([id, position]) => ({ id, position })));
    const faces = hull.faces.map((ids) => ({ ids, positions: ids.map((id) => positions.get(id)!) }));
    const valid = !hull.warning && (owner === undefined || contourCornerIds(faces).size === ids.length);
    const keys = new Set(valid ? hull.faces.map(faceKey) : []);
    traceHulls.set(owner, keys);
    return keys;
  }

  function traceFaceError(source: FaceTraceSource): string | null {
    try {
      if (hullFacesOf(source.owner).has(faceKey(source.refs))) return null;
    } catch {
      return tr('Пересечение с гранью не удаётся вычислить точно.');
    }
    return tr('Выбранная грань больше не входит в границу многогранника. Выберите текущую грань и постройте пересечение заново.');
  }

  function computePoint(def: PointDef): PointResolution {
    try {
      switch (def.kind) {
        case 'coords': {
          const x = parseExact(def.x);
          const y = parseExact(def.y);
          const z = parseExact(def.z);
          return { position: { x, y, z }, error: null };
        }
        case 'origin':
          return { position: V3_ZERO, error: null };
        case 'on-plane': {
          const read = definitionPlane(def);
          if (typeof read === 'string') return { position: null, error: read };
          const resolvedPlane = resolvePlaneDef(read, dependency, nameOf, planeNames(scene));
          if (!resolvedPlane.ok) return { position: null, error: resolvedPlane.reason };
          const at = pointOfPlane(resolvedPlane.plane, def.solve, parseExact(def.first), parseExact(def.second));
          return at === null
            ? {
                position: null,
                error: tr('Плоскость параллельна оси {{0}}: по двум другим координатам точку на ней найти нельзя', [axisLabel(def.solve)]),
              }
            : { position: at, error: null };
        }
        case 'translate': {
          const from = dependency(def.point);
          if ('error' in from) return { position: null, error: from.error };
          const a = dependency(def.a);
          if ('error' in a) return { position: null, error: a.error };
          const b = dependency(def.b);
          if ('error' in b) return { position: null, error: b.error };
          return { position: vAdd(from.position, vSub(b.position, a.position)), error: null };
        }
        case 'ray-length':
        case 'sss-point': {
          const a = dependency(def.a);
          if ('error' in a) return { position: null, error: a.error };
          const b = dependency(def.b);
          if ('error' in b) return { position: null, error: b.error };
          if (def.kind === 'ray-length') {
            const at = rayLengthPosition(a.position, b.position, def.length, dependency);
            return typeof at === 'string' ? { position: null, error: at } : { position: at, error: null };
          }
          const plane = trianglePlane(def.plane);
          if (typeof plane === 'string') return { position: null, error: plane };
          const fromA = squaredLength(def.fromA, dependency);
          if (typeof fromA === 'string') return { position: null, error: fromA };
          const fromB = squaredLength(def.fromB, dependency);
          if (typeof fromB === 'string') return { position: null, error: fromB };
          const vertices = triangleVerticesByLengths(a.position, b.position, plane, fromA, fromB);
          return typeof vertices === 'string'
            ? { position: null, error: vertices }
            : { position: vertices[def.side === 1 ? 0 : 1], error: null };
        }
        case 'tetrahedron-box': {
          // (x + y + z − w) / 2: the vertex of the parallelepiped on the diagonals of the tetrahedron's faces.
          const terms: V3[] = [];
          for (const id of [...def.plus, def.minus]) {
            const term = dependency(id);
            if ('error' in term) return { position: null, error: term.error };
            terms.push(term.position);
          }
          const sum = vSub(vAdd(vAdd(terms[0], terms[1]), terms[2]), terms[3]);
          return { position: vScaleRat(sum, rat(1n, 2n)), error: null };
        }
        case 'midpoint': {
          const a = dependency(def.a);
          const b = dependency(def.b);
          if ('error' in a) return { position: null, error: a.error };
          if ('error' in b) return { position: null, error: b.error };
          return { position: vMid(a.position, b.position), error: null };
        }
        case 'ratio': {
          const a = dependency(def.a);
          const b = dependency(def.b);
          if ('error' in a) return { position: null, error: a.error };
          if ('error' in b) return { position: null, error: b.error };
          const { m, n, bothZero } = parseRatioParts(def.m, def.n);
          if (!m.ok) return { position: null, error: m.error };
          if (!n.ok) return { position: null, error: n.error };
          if (bothZero) return { position: null, error: tr('Отношение задано неверно') };
          return { position: vDivide(a.position, b.position, m.value, n.value), error: null };
        }
        case 'polyhedron-center': {
          const positions: V3[] = [];
          for (const refId of def.refs) {
            const point = dependency(refId);
            if ('error' in point) return { position: null, error: point.error };
            positions.push(point.position);
          }
          const support = recognizePolyhedronCenter(positions);
          if (!support.supported || support.definition !== def.definition) {
            return {
              position: null,
              error: support.supported ? tr('Фигура изменилась и теперь имеет другой математический центр') : support.reason,
            };
          }
          return { position: support.position, error: null };
        }
        case 'polyhedron-sphere-center': {
          const hull = [];
          for (const id of def.refs) {
            const point = dependency(id);
            if ('error' in point) return { position: null, error: point.error };
            hull.push({ id, position: point.position });
          }
          const outcome = polyhedronSphere(hull, def.sphere);
          return outcome.ok ? { position: outcome.center, error: null } : { position: null, error: outcome.reason };
        }
        case 'cone-sphere-center': {
          const body = scene.bodies.find((item) => item.id === def.bodyId);
          if (!body) return { position: null, error: tr('Конус, по которому построен центр шара, удалён') };
          if (body.kind !== 'cone') return { position: null, error: tr('Центр такого шара строится только для конуса') };
          const geometry = bodyGeometryOf(def.bodyId);
          if (typeof geometry === 'string') return { position: null, error: geometry };
          if (geometry.kind !== 'cone') return { position: null, error: tr('Центр такого шара строится только для конуса') };
          const outcome = coneSphere(geometry, def.sphere);
          return outcome.ok ? { position: outcome.center, error: null } : { position: null, error: outcome.reason };
        }
        case 'face-center': {
          const positions: V3[] = [];
          for (const refId of def.refs) {
            const r = dependency(refId);
            if ('error' in r) return { position: null, error: r.error };
            positions.push(r.position);
          }
          if (positions.length === 0) return { position: null, error: tr('Не выбраны точки') };
          return { position: vCentroid(positions), error: null };
        }
        case 'face-incenter':
        case 'face-common-circle-center':
        case 'face-circumcenter': {
          const positions: V3[] = [];
          for (const refId of def.refs) {
            const r = dependency(refId);
            if ('error' in r) return { position: null, error: r.error };
            positions.push(r.position);
          }
          if (def.kind === 'face-common-circle-center') {
            const inside = faceIncircle(positions);
            const around = faceCircumcircle(positions);
            if (!inside.ok) return { position: null, error: tr('Вписанная окружность не построена: {{0}}', [inside.reason]) };
            if (!around.ok) return { position: null, error: tr('Описанная окружность не построена: {{0}}', [around.reason]) };
            if (!vEq(inside.circle.center, around.circle.center)) {
              return { position: null, error: tr('Центры вписанной и описанной окружностей грани больше не совпадают') };
            }
            return { position: inside.circle.center, error: null };
          }
          const inscribed = def.kind === 'face-incenter';
          const outcome = inscribed ? faceIncircle(positions) : faceCircumcircle(positions);
          // The reason is the whole point of these definitions: a face without such a
          // circle must say so, not receive a point that merely looks like the answer.
          if (outcome.ok) return { position: outcome.circle.center, error: null };
          const circle = inscribed ? tr('Вписанная') : tr('Описанная');
          return { position: null, error: tr('{{0}} окружность не построена: {{1}}', [circle, outcome.reason]) };
        }
        case 'triangle-point': {
          const corners: V3[] = [];
          for (const refId of def.refs) {
            const found = dependency(refId);
            if ('error' in found) return { position: null, error: found.error };
            corners.push(found.position);
          }
          const outcome = triangleCentre(def.centre, [corners[0], corners[1], corners[2]]);
          return outcome.ok ? { position: outcome.at, error: null } : { position: null, error: outcome.reason };
        }
        case 'bisector-foot': {
          const vertex = dependency(def.at);
          if ('error' in vertex) return { position: null, error: vertex.error };
          const a = dependency(def.a);
          if ('error' in a) return { position: null, error: a.error };
          const b = dependency(def.b);
          if ('error' in b) return { position: null, error: b.error };
          const outcome = bisectorFoot(vertex.position, a.position, b.position);
          return outcome.ok ? { position: outcome.at, error: null } : { position: null, error: outcome.reason };
        }
        case 'dihedral-arm': {
          const positions: V3[] = [];
          for (const id of [...def.edge, def.at, def.witness]) {
            const point = dependency(id);
            if ('error' in point) return { position: null, error: point.error };
            positions.push(point.position);
          }
          const [a, b, vertex, witness] = positions;
          const direction = dihedralDirection(a, b, vertex, witness);
          return typeof direction === 'string'
            ? { position: null, error: direction }
            : { position: dihedralTip(vertex, direction, def.divisor), error: null };
        }
        case 'common-perpendicular': {
          const ends: V3[] = [];
          for (const refId of [...def.on, ...def.other]) {
            const found = dependency(refId);
            if ('error' in found) return { position: null, error: found.error };
            ends.push(found.position);
          }
          const outcome = commonPerpendicular(ends[0], vSub(ends[1], ends[0]), ends[2], vSub(ends[3], ends[2]));
          return outcome.ok
            ? { position: outcome.first, error: null }
            : { position: null, error: commonPerpendicularFailureText(outcome.why) };
        }
        case 'cross-circle': {
          const a = dependency(def.a);
          const b = dependency(def.b);
          if ('error' in a) return { position: null, error: a.error };
          if ('error' in b) return { position: null, error: b.error };
          const geometry = circleLookup(def.circleId);
          if (typeof geometry === 'string') return { position: null, error: geometry };
          const outcome = intersectLineCircle(geometry, a.position, b.position);
          if (!outcome.ok) return { position: null, error: outcome.reason };
          const intersection = outcome.intersections.find((item) => item.branch === def.branch);
          return intersection
            ? { position: intersection.position, error: null }
            : {
                position: null,
                error:
                  def.branch === 'second' ? tr('Второй точки пересечения прямой с окружностью нет') : tr('Прямая не пересекает окружность'),
              };
        }
        case 'cross-sphere': {
          const sphere = bodyGeometryOf(def.bodyId);
          if (typeof sphere === 'string') return { position: null, error: sphere };
          if (sphere.kind !== 'sphere') return { position: null, error: tr('Укажите сферу') };
          const a = dependency(def.a);
          const b = dependency(def.b);
          if ('error' in a) return { position: null, error: a.error };
          if ('error' in b) return { position: null, error: b.error };
          const outcome = intersectLineSphere(sphere, a.position, b.position);
          if (!outcome.ok) return { position: null, error: outcome.reason };
          const hit = outcome.intersections.find((item) => item.branch === def.branch);
          if (hit) return { position: hit.position, error: null };
          const reason =
            outcome.intersections.length === 0 ? SPHERE_INTERSECTION_MISS : tr('Второй точки пересечения прямой со сферой нет');
          return { position: null, error: reason };
        }
        case 'on-circle': {
          const frame = circleFrameOf(def.circleId);
          if (typeof frame === 'string') return { position: null, error: frame };
          const position = pointOnCircle(frame, def);
          return typeof position === 'string' ? { position: null, error: position } : { position, error: null };
        }
        case 'surface-route-crossing': {
          const from = dependency(def.from);
          const to = dependency(def.to);
          if ('error' in from) return { position: null, error: from.error };
          if ('error' in to) return { position: null, error: to.error };
          const route = developSurfaceRoute(def, facesForSurfaceRoutes(), from.position, to.position);
          return route.ok
            ? { position: route.position, error: null, surfaceRoute: route.geometry }
            : { position: null, error: route.reason };
        }
        case 'on-face': {
          if (def.refs.length < 3) return { position: null, error: tr('Для точки на грани нужны три вершины') };
          // The basis is the two edges leaving the first vertex of the face; the mouse click
          // is decomposed in exactly the same way by faceParameters in model/onFace.ts.
          const base: V3[] = [];
          for (const refId of [def.refs[0], def.refs[1], def.refs[def.refs.length - 1]]) {
            const r = dependency(refId);
            if ('error' in r) return { position: null, error: r.error };
            base.push(r.position);
          }
          const [p0, p1, p2] = base;
          const legA = vSub(p1, p0);
          const legB = vSub(p2, p0);
          if (vIsZero(vCross(legA, legB))) {
            return { position: null, error: tr('Грань вырождена: три её вершины лежат на одной прямой') };
          }
          const u = parseExact(def.u);
          const v = parseExact(def.v);
          return { position: vAdd(p0, vAdd(vScale(legA, u), vScale(legB, v))), error: null };
        }
        case 'on-line': {
          if (def.axis !== undefined) return { position: vScale(axisDirection(def.axis), parseExact(def.t)), error: null };
          const a = dependency(def.a);
          const b = dependency(def.b);
          if ('error' in a) return { position: null, error: a.error };
          if ('error' in b) return { position: null, error: b.error };
          const direction = vSub(b.position, a.position);
          if (vIsZero(direction)) return { position: null, error: tr('Точки, задающие прямую, совпадают') };
          const t = parseExact(def.t);
          return { position: vAdd(a.position, vScale(direction, t)), error: null };
        }
        case 'on-body':
        case 'rim-angle':
        case 'sphere-angle':
        case 'side-angle': {
          const geometry = bodyGeometryOf(def.bodyId);
          if (typeof geometry === 'string') return { position: null, error: geometry };
          const position = bodySurfacePoint(geometry, def);
          return typeof position === 'string' ? { position: null, error: position } : { position, error: null };
        }
        case 'cross-lines': {
          const ends = [def.a, ...(def.b === undefined ? def.along : [def.b]), def.c, def.d].map(dependency);
          for (const end of ends) if ('error' in end) return { position: null, error: end.error };
          const positions = ends.map((end) => (end as { position: V3 }).position);
          const [p1, p3, p4] = [positions[0], positions[positions.length - 2], positions[positions.length - 1]];
          const first = lineThrough(def, positions, nameOf);
          if (typeof first === 'string') return { position: null, error: first };
          const result = crossLines(p1, first, p3, vSub(p4, p3));
          if (!result.ok) {
            return { position: null, error: tr('Пересечения нет: {{0}}', [crossFailureText(result.why)]) };
          }
          return { position: result.at, error: null };
        }
        case 'cross-axis-plane': {
          const read = definitionPlane(def.plane);
          if (typeof read === 'string') return { position: null, error: read };
          const plane = resolvePlaneDef(read, dependency, nameOf, planeNames(scene));
          if (!plane.ok) return { position: null, error: plane.reason };
          const outcome = crossPlane(V3_ZERO, axisDirection(def.axis), plane.plane);
          if (outcome.ok) return { position: outcome.at, error: null };
          return {
            position: null,
            error:
              outcome.why === 'inexpressible'
                ? crossFailureText(outcome.why)
                : tr('Ось параллельна плоскости или лежит в ней: одной общей точки нет.'),
          };
        }
        case 'cross-planes': {
          const [first, second] = def.planes.map(definitionPlane);
          if (typeof first === 'string') return { position: null, error: first };
          if (typeof second === 'string') return { position: null, error: second };
          const alpha = resolvePlaneDef(first, dependency, nameOf, planeNames(scene));
          if (!alpha.ok) return { position: null, error: alpha.reason };
          const beta = resolvePlaneDef(second, dependency, nameOf, planeNames(scene));
          if (!beta.ok) return { position: null, error: beta.reason };
          const outcome = crossPlanes(alpha.plane, beta.plane);
          return outcome.ok
            ? { position: pointOnCrossing(outcome, def.offset), error: null }
            : { position: null, error: crossPlanesFailureText(outcome.why) };
        }
        case 'cross-plane': {
          const read = definitionPlane(def);
          if (typeof read === 'string') return { position: null, error: read };
          const line = [def.a, ...(def.b === undefined ? def.along : [def.b])].map(dependency);
          for (const end of line) if ('error' in end) return { position: null, error: end.error };
          const linePositions = line.map((end) => (end as { position: V3 }).position);
          const p1 = linePositions[0];
          const direction = lineThrough(def, linePositions, nameOf);
          if (typeof direction === 'string') return { position: null, error: direction };

          const resolvedPlane = resolvePlaneDef(read, dependency, nameOf, planeNames(scene));
          if (!resolvedPlane.ok) return { position: null, error: resolvedPlane.reason };
          const through = resolvedPlane.plane;
          const plane =
            def.shift === undefined
              ? through
              : movedPlane(through, def.shift, def.b === undefined ? undefined : [linePositions[0], linePositions[1]]);
          if (typeof plane === 'string') return { position: null, error: plane };

          if (def.b !== undefined && def.bounds) {
            const faceError = traceFaceError(def.bounds);
            if (faceError) return { position: null, error: faceError };
            const vertices: V3[] = [];
            for (const id of def.bounds.refs) {
              const vertex = dependency(id);
              if ('error' in vertex) return { position: null, error: vertex.error };
              vertices.push(vertex.position);
            }
            const { refs, tip } = def.bounds;
            const endpoint = traceEndpoint(
              vertices,
              refs.indexOf(def.a),
              refs.indexOf(def.b),
              tip === undefined ? -1 : refs.indexOf(tip),
              plane,
            );
            return typeof endpoint === 'string' ? { position: null, error: endpoint } : { position: endpoint, error: null };
          }
          const result = crossPlane(p1, direction, plane);
          if (!result.ok) {
            return { position: null, error: tr('Пересечения нет: {{0}}', [crossFailureText(result.why)]) };
          }
          return { position: result.at, error: null };
        }
        case 'foot-plane':
        case 'reflect-plane': {
          const from = dependency(def.point);
          if ('error' in from) return { position: null, error: from.error };
          const read = definitionPlane(def);
          if (typeof read === 'string') return { position: null, error: read };
          const resolvedPlane = resolvePlaneDef(read, dependency, nameOf, planeNames(scene));
          if (!resolvedPlane.ok) return { position: null, error: resolvedPlane.reason };
          const plane = resolvedPlane.plane;
          const foot = footOnPlane(from.position, plane);
          if (!foot) return { position: null, error: tr('Точное значение проекции не выражается') };
          // The reflection is the same projection, continued by the same distance beyond the plane.
          const position = def.kind === 'foot-plane' ? foot : vSub(vAdd(foot, foot), from.position);
          return { position, error: null };
        }
        case 'normal-offset': {
          const from = dependency(def.point);
          if ('error' in from) return { position: null, error: from.error };
          const toward = dependency(def.toward);
          if ('error' in toward) return { position: null, error: toward.error };
          const read = definitionPlane(def);
          if (typeof read === 'string') return { position: null, error: read };
          const resolvedPlane = resolvePlaneDef(read, dependency, nameOf, planeNames(scene));
          if (!resolvedPlane.ok) return { position: null, error: resolvedPlane.reason };
          const { plane } = resolvedPlane;
          const heightSq = squaredLength(def.length, dependency, tr('Длина перпендикуляра должна быть положительной'));
          if (typeof heightSq === 'string') return { position: null, error: heightSq };
          // |h·n/|n|| = h: the step along the normal is k = √(h²/|n|²), which the field may not hold.
          const ratio = radDiv(heightSq, vLenSq(plane.normal));
          const step = ratio && radSqrt(ratio);
          if (!step) return { position: null, error: tr('Этот перпендикуляр не выражается точно') };
          const side = radSign(vDot(vSub(toward.position, plane.point), plane.normal));
          if (side === 0) {
            return {
              position: null,
              error: tr('Точка {{0}} лежит в плоскости {{1}}: сторона не определена', [
                nameOf(def.toward),
                formatPlane(read, planeNames(scene), 'field'),
              ]),
            };
          }
          const sign = def.opposite === true ? -side : side;
          return { position: vAdd(from.position, vScale(plane.normal, sign > 0 ? step : radNeg(step))), error: null };
        }
        case 'foot-line': {
          const from = dependency(def.point);
          if (def.axis !== undefined) {
            return 'error' in from ? { position: null, error: from.error } : { position: axisFoot(from.position, def.axis), error: null };
          }
          const a = dependency(def.a);
          const b = dependency(def.b);
          if ('error' in from) return { position: null, error: from.error };
          if ('error' in a) return { position: null, error: a.error };
          if ('error' in b) return { position: null, error: b.error };
          const foot = footOnLine(from.position, a.position, b.position);
          if (!foot) {
            return { position: null, error: tr('Проекции нет: прямая вырождена или значение не выражается') };
          }
          return { position: foot, error: null };
        }
        case 'homothety': {
          const point = dependency(def.point);
          const center = dependency(def.center);
          if ('error' in point) return { position: null, error: point.error };
          if ('error' in center) return { position: null, error: center.error };
          const factor = parseHomothetyFactor(def.factor);
          if (!factor.ok) return { position: null, error: factor.error };
          return {
            position: vAdd(center.position, vScale(vSub(point.position, center.position), factor.value)),
            error: null,
          };
        }
        case 'reflect-point': {
          const from = dependency(def.point);
          const center = dependency(def.center);
          if ('error' in from) return { position: null, error: from.error };
          if ('error' in center) return { position: null, error: center.error };
          return {
            position: vSub(vAdd(center.position, center.position), from.position),
            error: null,
          };
        }
      }
    } catch (error) {
      return { position: null, error: error instanceof Error ? error.message : tr('Ошибка вычисления') };
    }
  }

  const points: ResolvedPoint[] = scene.points.map((p) => {
    const r = resolve(p.id);
    return { id: p.id, name: p.name, role: p.role, ...r };
  });

  const resolvedById = new Map(points.map((p) => [p.id, p]));
  const valid = points.filter((p): p is ResolvedPoint & { position: V3 } => p.position !== null);
  const errors = points.filter((p) => p.error !== null).map((p) => ({ pointId: p.id, name: p.name, message: p.error as string }));

  const faceTraceErrors = new Map<string, string>();
  for (const segment of scene.segments) {
    if (!segment.faceTrace) continue;
    const error = traceFaceError(segment.faceTrace) ?? resolvedById.get(segment.a)?.error ?? resolvedById.get(segment.b)?.error;
    if (error) faceTraceErrors.set(segment.id, error);
  }
  return { points, byId: resolvedById, valid, errors, faceTraceErrors };
}

/**
 * A scene point standing exactly where this definition would put it.
 *
 * Positions are compared, not records: "centre of ABCD", "on face ABCD, u = v = 1/2" and
 * "coordinates (2; 2; 0)" are three different records of one place, and without this check
 * they would coexist as three points at one point. The comparison is exact (vEq);
 * approximation has nothing to do with it.
 *
 * The definition is evaluated as a temporary scene point, that is, by the same code as
 * everything else — otherwise a second way of computing coordinates would appear.
 */
export function findPointAt(scene: Scene, def: PointDef): ScenePoint | null {
  // The grid does not go through `idFromName`, so such an id cannot belong to a scene point.
  const probeId = '#probe';
  const probe: ScenePoint = { id: probeId, name: '?', role: 'aux', def };
  const resolved = resolveScene({ ...scene, points: [...scene.points, probe] });

  const target = resolved.byId.get(probeId)?.position;
  if (!target) return null;
  for (const point of scene.points) {
    const at = resolved.byId.get(point.id)?.position;
    if (at && vEq(at, target)) return point;
  }
  return null;
}

/**
 * The direction of the first line of a `cross-lines` / `cross-plane` definition, given the
 * positions of its point ids in `definitionRefs` order: `b − a`, or `along[1] − along[0]` for
 * a line «through a, parallel to `along`», which refuses when the two ends coincide.
 */
function lineThrough(
  def: { a: string; b?: string; along?: [string, string] },
  positions: readonly V3[],
  nameOf: (id: string) => string,
): V3 | string {
  const [from, second, third] = positions;
  if (def.b !== undefined) return vSub(second, from);
  const direction = vSub(third, second);
  return vIsZero(direction)
    ? tr('Точки {{0}} и {{1}} совпадают: направление не задано', [nameOf(def.along?.[0] ?? ''), nameOf(def.along?.[1] ?? '')])
    : direction;
}
