import { tr } from '../i18n/messages';
import { capitalize } from '../math/format';
import { vEq, type V3 } from '../math/vec3';
import { planPolygon, polygonErrorText } from '../model/polygons';
import { resolveScene } from '../model/resolveScene';
import { pointName } from '../model/sceneNames';
import { addPoint, findPointByDefinition, suggestAuxName, updatePoint } from '../model/sceneObjects';
import type { PointDef, Scene } from '../model/types';
import { withDrawnSegment, type ConstructionPlan } from './parallelConstructions';

export type RayLength = Extract<PointDef, { kind: 'ray-length' }>;
export type TriangleVertexByLengths = Extract<PointDef, { kind: 'sss-point' }>;
export type TriangleLengths = Omit<TriangleVertexByLengths, 'side'>;
type LengthPoint = RayLength | TriangleVertexByLengths;

/** A preview uses the same point resolver as a saved definition, without changing the scene. */
export function previewLengthPoints(scene: Scene, defs: readonly LengthPoint[]): { points: V3[] } | { reason: string } {
  let proposed = scene;
  const ids = defs.map((def) => {
    const added = addPoint(proposed, { name: suggestAuxName(proposed), role: 'aux', def });
    proposed = added.scene;
    return added.id;
  });
  const resolved = resolveScene(proposed);
  const points: V3[] = [];
  for (const id of ids) {
    const point = resolved.byId.get(id);
    if (!point?.position) return { reason: capitalize(point?.error ?? tr('Точка не вычислена')) };
    points.push(point.position);
  }
  return { points };
}

/** Assert the selected dependency even where another point currently happens to occupy its position. */
function placeDependentPoint(scene: Scene, def: LengthPoint): { scene: Scene; id: string; fresh: boolean } {
  const existing = findPointByDefinition(scene, def);
  if (!existing) return { ...addPoint(scene, { name: suggestAuxName(scene), role: 'aux', def }), fresh: true };
  return {
    scene: existing.hidden ? updatePoint(scene, existing.id, { hidden: undefined }) : scene,
    id: existing.id,
    fresh: false,
  };
}

export function planRayLength(scene: Scene, edges: ReadonlySet<string>, def: RayLength): ConstructionPlan {
  const point = placeDependentPoint(scene, def);
  const resolved = resolveScene(point.scene);
  const result = resolved.byId.get(point.id);
  const start = resolved.byId.get(def.a)?.position;
  if (!result?.position || !start) return { ok: false, reason: capitalize(result?.error ?? tr('Точка не вычислена')) };
  const atStart = vEq(start, result.position);
  const label = tr('Отложить длину на луче');
  const alreadyHere = (id: string): ConstructionPlan => ({
    ok: true,
    scene,
    done: true,
    select: { kind: 'point', id },
    label,
    message: tr('Здесь уже есть точка {{0}}', [pointName(scene, id)]),
  });
  if (atStart && point.fresh) return alreadyHere(def.a);
  // Copying the length of AB onto its own ray gives B for every possible position of A and B.
  const source = def.length;
  if (source.kind === 'to-point' && ((source.from === def.a && source.to === def.b) || (source.from === def.b && source.to === def.a))) {
    return alreadyHere(def.b);
  }
  // A copied length can return to positive after an edit. Keep its point and any existing segment.
  const next = atStart ? point.scene : withDrawnSegment(point.scene, edges, def.a, point.id).scene;
  const name = pointName(next, point.id);
  const done = next === scene;
  return {
    ok: true,
    scene: next,
    done,
    select: { kind: 'point', id: point.id },
    label,
    message: done ? tr('Эта точка уже построена: {{0}}', [name]) : tr('Точка {{0}} построена', [name]),
  };
}

export function planTriangleByLengths(scene: Scene, def: TriangleVertexByLengths): ConstructionPlan {
  const point = placeDependentPoint(scene, def);
  const resolved = resolveScene(point.scene);
  const corner = resolved.byId.get(point.id);
  if (!corner?.position) return { ok: false, reason: capitalize(corner?.error ?? tr('Точка не вычислена')) };
  const polygon = planPolygon(point.scene, resolved, [def.a, def.b, point.id]);
  if (!polygon.ok) return { ok: false, reason: polygonErrorText(polygon.error) };
  const done = polygon.scene === scene;
  return {
    ok: true,
    scene: polygon.scene,
    done,
    select: { kind: 'polygon', id: polygon.id },
    label: tr('Построить треугольник по длинам'),
    message: done
      ? tr('Этот треугольник уже построен')
      : tr('Треугольник {{0}} построен', [[def.a, def.b, point.id].map((id) => pointName(polygon.scene, id)).join('')]),
  };
}
