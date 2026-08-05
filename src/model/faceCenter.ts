/** Точное распознавание граней, у которых в школьной геометрии однозначно задан центр. */

import { radEq } from '../math/rad';
import { vAdd, vCentroid, vDot, vEq, vSub, type V3 } from '../math/vec3';
import type { PointDef } from './types';

export type FaceCenterDefinition = Extract<PointDef, { kind: 'face-center' }>['definition'];

export type FaceCenterSupport =
  | { supported: true; definition: FaceCenterDefinition; label: string }
  | { supported: false; reason: string };

function squaredDistance(a: V3, b: V3) {
  const delta = vSub(a, b);
  return vDot(delta, delta);
}

/** Вершины должны уже пройти проверку плоскостности, выпуклости и порядка обхода. */
export function recognizeFaceCenter(points: readonly V3[]): FaceCenterSupport {
  if (points.length === 3) {
    return { supported: true, definition: 'triangle-medians', label: 'пересечение медиан' };
  }

  if (points.length === 4 && vEq(vAdd(points[0], points[2]), vAdd(points[1], points[3]))) {
    return { supported: true, definition: 'parallelogram-diagonals', label: 'пересечение диагоналей' };
  }

  if (points.length >= 5) {
    const center = vCentroid(points);
    const side = squaredDistance(points[0], points[1]);
    const radius = squaredDistance(points[0], center);
    const regular = points.every((point, index) =>
      radEq(squaredDistance(point, points[(index + 1) % points.length]), side) &&
      radEq(squaredDistance(point, center), radius),
    );
    if (regular) {
      return {
        supported: true,
        definition: 'regular-polygon-symmetry',
        label: 'центр симметрии правильного многоугольника',
      };
    }
  }

  return {
    supported: false,
    reason: 'центр не определён однозначно: поддерживаются треугольник, параллелограмм и точно распознанный правильный многоугольник',
  };
}
