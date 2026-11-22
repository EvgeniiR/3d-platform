import { footOnLine } from '../geometry/section';
import { tr } from '../i18n/messages';
import { radSign } from '../math/rad';
import { vDot, vEq, vSub } from '../math/vec3';
import type { FigureFace } from '../model/figure';
import { edgeKeys, placePoint, pointStandingAt } from '../model/parallelPlans';
import { polygonErrorText, resolvePolygonBoundary, scenePolygons } from '../model/polygons';
import { canonicalEdgeKey, findPointByDefinition, segmentId } from '../model/sceneObjects';
import { edgeName, lineNameForDisplay, pointName } from '../model/sceneNames';
import type { PointDef, ResolvedScene, Scene } from '../model/types';
import { withDrawnSegment, type ConstructionPlan } from './parallelConstructions';

function triangleRefs(scene: Scene, id: string): [string, string, string] | null {
  const polygon = scenePolygons(scene).find((candidate) => candidate.id === id);
  return polygon?.refs.length === 3 ? [polygon.refs[0], polygon.refs[1], polygon.refs[2]] : null;
}

function triangleAt(scene: Scene, resolved: ResolvedScene, id: string) {
  const refs = triangleRefs(scene, id);
  if (!refs) return tr('Выберите треугольник');
  const boundary = resolvePolygonBoundary(resolved, refs);
  return boundary.error === undefined ? { refs, positions: boundary.positions } : polygonErrorText(boundary.error);
}

function triangleSide(scene: Scene, edges: ReadonlySet<string>, a: string, b: string): Extract<ConstructionPlan, { ok: true }> {
  const { scene: next, state } = withDrawnSegment(scene, edges, a, b);
  const key = canonicalEdgeKey(a, b);
  const name = lineNameForDisplay(scene, a, b);
  return {
    ok: true,
    scene: next,
    label: tr('Выбрать сторону {{0}}', [name]),
    message: next === scene ? tr('Сторона {{0}} уже на чертеже', [name]) : tr('Сторона {{0}} проведена', [name]),
    select: state === 'edge' ? { kind: 'edge', key, pointIds: [a, b] } : { kind: 'segment', id: segmentId(a, b), pointIds: [a, b] },
    done: next === scene,
  };
}

export function planTriangleSide(
  scene: Scene,
  resolved: ResolvedScene,
  faces: readonly FigureFace[],
  polygonId: string,
  a: string,
  b: string,
): ConstructionPlan {
  const triangle = triangleAt(scene, resolved, polygonId);
  if (typeof triangle === 'string') return { ok: false, reason: triangle };
  if (a === b || !triangle.refs.includes(a) || !triangle.refs.includes(b))
    return { ok: false, reason: tr('Выберите сторону треугольника') };
  return triangleSide(scene, edgeKeys(faces), a, b);
}

export function triangleAltitudeLabel(scene: Scene, vertex: string, a: string, b: string): string {
  return tr('Провести высоту из {{0}} к стороне {{1}}', [pointName(scene, vertex), lineNameForDisplay(scene, a, b)]);
}

export function planTriangleAltitude(
  scene: Scene,
  resolved: ResolvedScene,
  faces: readonly FigureFace[],
  polygonId: string,
  vertex: string,
): ConstructionPlan {
  const fail = (reason: string): ConstructionPlan => ({ ok: false, reason });
  const triangle = triangleAt(scene, resolved, polygonId);
  if (typeof triangle === 'string') return fail(triangle);
  const { refs, positions } = triangle;
  const index = refs.indexOf(vertex);
  if (index === -1) return fail(tr('Выберите вершину треугольника'));
  const i = (index + 1) % 3;
  const j = (index + 2) % 3;
  const a = refs[i];
  const b = refs[j];
  const from = positions[index];
  const start = positions[i];
  const end = positions[j];
  const target = footOnLine(from, start, end);
  if (!target) return fail(tr('Не удалось точно построить основание высоты'));
  const label = triangleAltitudeLabel(scene, vertex, a, b);
  const edges = edgeKeys(faces);

  // In a right triangle the altitude along a leg is already a side. Reuse that side.
  const endpoint = vEq(target, start) ? a : vEq(target, end) ? b : null;
  if (endpoint) {
    return {
      ...triangleSide(scene, edges, vertex, endpoint),
      label,
      message: tr('Высота совпадает со стороной {{0}}', [lineNameForDisplay(scene, vertex, endpoint)]),
    };
  }

  const def: PointDef = { kind: 'foot-line', point: vertex, a, b };
  const standing = pointStandingAt(scene, resolved, target);
  if (standing && !findPointByDefinition(scene, def)) {
    return fail(tr('Основание высоты совпадает с точкой {{0}}, заданной другим построением', [pointName(scene, standing.id)]));
  }
  const foot = placePoint(scene, def, target);
  if (typeof foot === 'string') return fail(foot);
  const altitude = withDrawnSegment(foot.scene, edges, vertex, foot.id);
  const outside =
    radSign(vDot(vSub(target, start), vSub(end, start))) < 0 ? a : radSign(vDot(vSub(target, end), vSub(start, end))) < 0 ? b : null;
  const next = outside === null ? altitude.scene : withDrawnSegment(altitude.scene, edges, outside, foot.id, { dashed: true }).scene;
  const altitudeName = edgeName(next, vertex, foot.id);
  const footName = pointName(next, foot.id);
  return {
    ok: true,
    scene: next,
    label,
    message:
      outside === null
        ? tr('Высота {{0}}, основание {{1}}', [altitudeName, footName])
        : tr('Высота {{0}}, основание {{1}} на продолжении стороны', [altitudeName, footName]),
    select: { kind: 'segment', id: segmentId(vertex, foot.id), pointIds: [vertex, foot.id] },
    done: next === scene,
  };
}
