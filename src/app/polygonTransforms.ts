/** Exact images of an auxiliary polygon. The form and the reducer plan the same scene edit. */
import { tr } from '../i18n/messages';
import { canonicalExpression } from '../math/parse';
import { RAD_ONE, radEq, radIsOne, radNeg } from '../math/rad';
import { vEq } from '../math/vec3';
import { parseHomothetyFactor } from '../model/definitions';
import { planPolygon, polygonErrorText, resolvePolygonBoundary, scenePolygons } from '../model/polygons';
import { resolveScene } from '../model/resolveScene';
import { addPoint, findPointByDefinition, suggestAuxName } from '../model/sceneObjects';
import type { PointDef, ResolvedScene, Scene } from '../model/types';

export type PolygonTransform =
  | { kind: 'translation'; from: string; to: string }
  | { kind: 'symmetry'; center: string }
  | { kind: 'homothety'; center: string; factor: string };

type PolygonTransformPlan = { ok: true; scene: Scene; id: string } | { ok: false; reason: string };
type VertexImage = (id: string) => string | PointDef;

function vertexImage(resolved: ResolvedScene, request: PolygonTransform): VertexImage | string {
  if (request.kind === 'translation') {
    const from = resolved.byId.get(request.from)?.position;
    const to = resolved.byId.get(request.to)?.position;
    if (!from || !to) return tr('Выберите две точки, задающие вектор переноса.');
    if (vEq(from, to)) return tr('Вектор переноса нулевой. Образ совпадает с исходной фигурой.');
    // For this vertex P = A, P + (B − A) = B for every position of A and B.
    return (point) => (point === request.from ? request.to : { kind: 'translate', point, a: request.from, b: request.to });
  }

  const { center } = request;
  if (!resolved.byId.get(center)?.position) return tr('Выберите точку, которая будет центром преобразования.');
  const reflect: VertexImage = (point) => (point === center ? center : { kind: 'reflect-point', point, center });
  if (request.kind === 'symmetry') return reflect;

  const factor = canonicalExpression(request.factor);
  const parsed = parseHomothetyFactor(factor);
  if (!parsed.ok) return parsed.error;
  if (radIsOne(parsed.value)) return tr('При коэффициенте 1 образ совпадает с исходной фигурой.');
  if (radEq(parsed.value, radNeg(RAD_ONE))) return reflect;
  return (point) => (point === center ? center : { kind: 'homothety', point, center, factor });
}

export function planPolygonTransform(
  scene: Scene,
  resolved: ResolvedScene,
  polygonId: string,
  request: PolygonTransform,
): PolygonTransformPlan {
  const polygon = scenePolygons(scene).find((item) => item.id === polygonId);
  if (!polygon) return { ok: false, reason: tr('Исходная фигура больше недоступна.') };
  const source = resolvePolygonBoundary(resolved, polygon.refs);
  if (source.error !== undefined) return { ok: false, reason: polygonErrorText(source.error) };
  const image = vertexImage(resolved, request);
  if (typeof image === 'string') return { ok: false, reason: image };

  let next = scene;
  // The image of each consecutive side is a consecutive side, including when the rays reverse.
  const refs = polygon.refs.map((ref) => {
    const def = image(ref);
    if (typeof def === 'string') return def;
    const existing = findPointByDefinition(next, def);
    if (existing) return existing.id;
    const added = addPoint(next, { name: suggestAuxName(next), role: 'aux', def });
    next = added.scene;
    return added.id;
  });
  const plan = planPolygon(next, next === scene ? resolved : resolveScene(next), refs);
  return plan.ok ? plan : { ok: false, reason: polygonErrorText(plan.error) };
}
