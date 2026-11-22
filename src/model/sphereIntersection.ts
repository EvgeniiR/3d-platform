import { tr } from '../i18n/messages';
import { lineSphereIntersections, type OrderedIntersections } from '../geometry/lineSphere';
import { vIsZero, vSub, type V3 } from '../math/vec3';
import type { BodyGeometry } from './bodies';

export const SPHERE_INTERSECTION_MISS = tr('Прямая не пересекает сферу');

type SphereIntersections = { ok: true; intersections: OrderedIntersections } | { ok: false; reason: string };

export function intersectLineSphere(sphere: Extract<BodyGeometry, { kind: 'sphere' }>, a: V3, b: V3): SphereIntersections {
  const direction = vSub(b, a);
  if (vIsZero(direction)) return { ok: false, reason: tr('Для прямой нужны две различные точки') };
  const intersections = lineSphereIntersections(sphere, a, direction);
  return intersections === null
    ? { ok: false, reason: tr('Точки пересечения прямой со сферой не выражаются точно') }
    : { ok: true, intersections };
}
