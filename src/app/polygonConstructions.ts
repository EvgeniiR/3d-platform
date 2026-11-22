import { footOnLine } from '../geometry/section';
import { tr } from '../i18n/messages';
import { radSign } from '../math/rad';
import { vDot, vEq, vSub, type V3 } from '../math/vec3';
import type { FigureFace, FigureGeometry } from '../model/figure';
import { edgeKeys, placeDependentPoint } from '../model/parallelPlans';
import { polygonErrorText, resolvePolygonBoundary, scenePolygons } from '../model/polygons';
import { canonicalEdgeKey, segmentId, suggestPointName } from '../model/sceneObjects';
import { edgeName, lineNameForDisplay, pointName } from '../model/sceneNames';
import type { ResolvedScene, Scene, TriangleCentre } from '../model/types';
import type { RenderFigure } from '../scene/renderFigure';
import type { Cue } from '../solve/types';
import { planTriangleCentre } from './exactConstructions';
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

export function planPolygonCentre(scene: Scene, resolved: ResolvedScene, id: string, centre: TriangleCentre): ConstructionPlan {
  const triangle = triangleAt(scene, resolved, id);
  if (typeof triangle === 'string') return { ok: false, reason: triangle };
  const plan = planTriangleCentre(scene, resolved, centre, triangle.refs);
  if (!plan.ok) return plan;
  const point = placeDependentPoint(scene, plan.def, null, undefined, suggestPointName(scene, plan.def));
  if (typeof point === 'string') return { ok: false, reason: point };
  const name = pointName(point.scene, point.id);
  return {
    ok: true,
    scene: point.scene,
    label: plan.label,
    message: point.fresh ? tr('Точка {{0}} построена', [name]) : tr('Эта точка уже построена: {{0}}', [name]),
    select: { kind: 'point', id: point.id },
    done: point.scene === scene,
  };
}

/** Which end of the base has to be extended to reach the perpendicular foot. */
function beyondBase(foot: V3, a: V3, b: V3): V3 | null {
  const direction = vSub(b, a);
  return radSign(vDot(vSub(foot, a), direction)) < 0 ? a : radSign(vDot(vSub(foot, b), direction)) > 0 ? b : null;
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

  const foot = placeDependentPoint(scene, { kind: 'foot-line', point: vertex, a, b }, target, 'segment');
  if (typeof foot === 'string') return fail(foot);
  const next = withDrawnSegment(foot.scene, edges, vertex, foot.id).scene;
  const outside = beyondBase(target, start, end) !== null;
  const altitudeName = edgeName(next, vertex, foot.id);
  const footName = pointName(next, foot.id);
  return {
    ok: true,
    scene: next,
    label,
    message: !outside
      ? tr('Высота {{0}}, основание {{1}}', [altitudeName, footName])
      : tr('Высота {{0}}, основание {{1}} на продолжении стороны', [altitudeName, footName]),
    select: { kind: 'segment', id: segmentId(vertex, foot.id), pointIds: [vertex, foot.id] },
    done: next === scene,
  };
}

/** A visible altitude carries the part of the base line needed to meet an exterior foot. */
export function triangleAltitudeSupports(scene: Scene, points: FigureGeometry['points'], segments: RenderFigure['segments']): Cue[] {
  const triangles = scenePolygons(scene).filter((polygon) => polygon.refs.length === 3);
  if (triangles.length === 0) return [];
  const positions = new Map(points.map((point) => [point.id, point.position]));
  const segmentsById = new Set(segments.map((segment) => segment.id));
  const drawnBetween = new Set(segments.map((segment) => canonicalEdgeKey(segment.aId, segment.bId)));
  const continued = new Set(segments.filter((segment) => segment.extend).map((segment) => canonicalEdgeKey(segment.aId, segment.bId)));

  return scene.points.flatMap((point): Cue[] => {
    if (point.def.kind !== 'foot-line' || point.def.axis !== undefined) return [];
    const { point: source, a, b } = point.def;
    if (!segmentsById.has(segmentId(source, point.id))) return [];
    if (!triangles.some((triangle) => [source, a, b].every((id) => triangle.refs.includes(id)))) return [];
    if (continued.has(canonicalEdgeKey(a, b))) return [];
    const [from, start, end, foot] = [source, a, b, point.id].map((id) => positions.get(id));
    if (!from || !start || !end || !foot || vEq(from, foot)) return [];
    const outside = beyondBase(foot, start, end);
    if (!outside || drawnBetween.has(canonicalEdgeKey(outside === start ? a : b, point.id))) return [];
    return [{ kind: 'segment', from: outside, to: foot, color: 'aux', dashed: true }];
  });
}
