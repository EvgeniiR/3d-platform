import { tr } from '../i18n/messages';
/**
 * The tangent plane of a round solid at a point of its surface, as a plane in space (D-103).
 *
 * A sphere's is the plane through the point perpendicular to the radius (the existing form `perpendicular-line`). A
 * cylinder's and a cone's is the form `tangent-generator`: the plane through the point with normal (u × v) × u, which
 * needs no radius and no root. Which part of the surface the point stands on is decided exactly, on the squared radius
 * (`Rad`), so a point is never taken for a surface point that it only nearly is.
 */

import { RAD_ZERO, radEq, radIsZero, radMul, radSign, radSub, type Rad } from '../math/rad';
import { vDot, vEq, vSub, type V3 } from '../math/vec3';
import { resolveBodies, type BodyGeometry } from '../model/bodies';
import type { FigureFace } from '../model/figure';
import type { PointPlaneRef } from '../model/planeRef';
import { resolveScene } from '../model/resolveScene';
import { pointName } from '../model/sceneNames';
import { SPACE_TARGET, type ResolvedScene, type Scene, type SceneBody } from '../model/types';
import type { ObjectAction, ObjectActionContext } from './objectActions';
import { planSectionByDefinition } from './sectionConstructions';

/** Where a point stands on a round solid, as far as a tangent plane is concerned. */
export type SurfaceSpot = 'lateral' | 'sphere' | 'centre' | 'base' | 'apex' | 'axis';

/** The spot of the point on the solid, or null when it is on neither the surface nor the axis. */
export function surfaceSpot(geometry: BodyGeometry, at: V3): SurfaceSpot | null {
  if (geometry.kind === 'sphere') {
    const offset = vSub(at, geometry.center);
    const distance = vDot(offset, offset);
    if (radIsZero(distance)) return 'centre';
    return radEq(distance, geometry.radiusSq) ? 'sphere' : null;
  }
  const end = geometry.kind === 'cone' ? geometry.apex : geometry.top;
  const axis = vSub(end, geometry.base);
  const length: Rad = vDot(axis, axis);
  const from = vSub(at, geometry.base);
  const along: Rad = vDot(from, axis);
  // The squared distance to the axis, times the squared length of the axis.
  const away: Rad = radSub(radMul(vDot(from, from), length), radMul(along, along));
  const inside = radSign(along) >= 0 && radSign(radSub(length, along)) >= 0;
  const onAxis = radIsZero(away) && inside;
  const flat = (level: Rad) => radEq(along, level) && radSign(radSub(away, radMul(geometry.radiusSq, length))) <= 0;
  if (flat(RAD_ZERO) || (geometry.kind === 'cylinder' && flat(length))) return 'base';
  if (geometry.kind === 'cone' && vEq(at, geometry.apex)) return 'apex';
  if (onAxis) return 'axis';
  if (!inside || radIsZero(along) || radEq(along, length)) return null;
  if (geometry.kind === 'cylinder') return radEq(away, radMul(geometry.radiusSq, length)) ? 'lateral' : null;
  // A cone's radius falls linearly: r² L² = R² (L − s)², and away = r² L.
  const left = radSub(length, along);
  return radEq(radMul(away, length), radMul(geometry.radiusSq, radMul(left, left))) ? 'lateral' : null;
}

const REFUSALS: Record<Exclude<SurfaceSpot, 'lateral' | 'sphere'>, string> = {
  centre: tr('Центр шара: касательной плоскости в нём нет, он лежит не на поверхности.'),
  base: tr('Точка лежит на основании: касательная плоскость к боковой поверхности в ней не определена.'),
  apex: tr('Вершина конуса: касательной плоскости в ней нет.'),
  axis: tr('Точка лежит на оси тела: касательной плоскости в ней нет.'),
};

export type TangentPlan = { ok: true; ref: PointPlaneRef; label: string; existing: boolean } | { ok: false; reason: string };

/** The tangent plane of one solid at a point, or the sentence why there is none. */
export function planTangentPlane(
  scene: Scene,
  resolved: ResolvedScene,
  faces: readonly FigureFace[],
  body: SceneBody,
  geometry: BodyGeometry,
  pointId: string,
): TangentPlan | null {
  // A frustum has no apex of its own to carry the generator through: no tangent plane is offered on it.
  if (body.kind === 'frustum') return null;
  const at = resolved.byId.get(pointId)?.position;
  if (!at) return null;
  const spot = surfaceSpot(geometry, at);
  if (spot === null) return null;
  if (spot !== 'lateral' && spot !== 'sphere') return { ok: false, reason: REFUSALS[spot] };
  const ref: PointPlaneRef =
    body.kind === 'sphere'
      ? { refs: [pointId, body.center, pointId], form: 'perpendicular-line' }
      : body.kind === 'cylinder'
        ? { refs: [pointId, body.base, body.top, pointId], form: 'tangent-generator' }
        : { refs: [pointId, body.apex, pointId, body.base], form: 'tangent-generator' };
  const plan = planSectionByDefinition(scene, resolved, faces, ref, SPACE_TARGET);
  if (!plan.ok) return { ok: false, reason: plan.reason };
  const noun = body.kind === 'sphere' ? tr('шару') : body.kind === 'cylinder' ? tr('цилиндру') : tr('конусу');
  return {
    ok: true,
    ref,
    existing: plan.existing,
    label: tr('Построить касательную плоскость к {{0}} в точке {{1}}', [noun, pointName(scene, pointId)]),
  };
}

/** The tangent plane of the solid a point stands on, as the point's inspector offers it: absent for a point on no solid. */
export function tangentPlaneActions(context: ObjectActionContext, pointId: string): ObjectAction[] {
  const { state, faces } = context;
  const scene = state.scene;
  if (scene.bodies.length === 0) return [];
  const resolved = resolveScene(scene);
  const bodies = resolveBodies(scene, resolved);
  for (const body of scene.bodies) {
    const geometry = bodies.find((candidate) => candidate.id === body.id)?.geometry;
    if (!geometry || body.hidden) continue;
    const plan = planTangentPlane(scene, resolved, faces, body, geometry, pointId);
    if (plan === null) continue;
    const label = plan.ok ? plan.label : tr('Построить касательную плоскость');
    return [
      {
        id: 'tangent-plane',
        group: 'planes',
        label,
        effect: plan.ok
          ? { kind: 'dispatch', actions: [{ type: 'add-section', plane: plan.ref, target: SPACE_TARGET }] }
          : { kind: 'dispatch', actions: [] },
        disabled: !plan.ok || plan.existing,
        hint: plan.ok ? (plan.existing ? tr('Такая плоскость уже построена.') : undefined) : plan.reason,
      },
    ];
  }
  return [];
}
