/**
 * Точная сторона выносного чертежа: что на нём можно подписать.
 *
 * Раскладку чертежа считает `src/geometry/project.ts` в обычных числах — иначе орты
 * плоскости не построить. Но проекция, в отличие от развёртки, ещё и **сокращает**:
 * длина ребра сохраняется, только если ребро параллельно плоскости чертежа, угол —
 * только если обе его стороны ей параллельны. Подписать сокращённую длину настоящим
 * значением значило бы соврать, а приблизить — потерять то, ради чего площадка и
 * считает точно.
 *
 * Поэтому решение «подписывать или нет» принимается здесь и точно: параллельность —
 * это равенство скалярного произведения нулю, а не сравнение с epsilon.
 */

import type { DrawingBase } from '../geometry/project';
import type { Plane } from '../geometry/section';
import { angleAnswer, formatNumber, radToPlain } from '../math/format';
import { radAbs, radDiv, radIsZero, radMul } from '../math/rad';
import {
  vApprox,
  vCentroid,
  vCross,
  vDot,
  vIsZero,
  vLen,
  vSub,
  type V3,
} from '../math/vec3';
import type { FigureGeometry } from './figure';

/** Нормаль грани по первым трём невырожденным вершинам — как её берёт и раскладка. */
function faceNormal(positions: readonly V3[]): V3 | null {
  if (positions.length < 3) return null;
  const base = vSub(positions[1], positions[0]);
  for (let i = 2; i < positions.length; i += 1) {
    const normal = vCross(base, vSub(positions[i], positions[0]));
    if (!vIsZero(normal)) return normal;
  }
  return null;
}

/**
 * Центр фигуры — тот же, что берёт раскладка: сперва по вершинам, потом по всем
 * точкам, потом по граням. Разойтись эти два счёта не имеют права: по центру
 * определяется направление взгляда, и подписи считались бы к другой плоскости.
 */
function figureCentre(geometry: FigureGeometry): V3 | null {
  const vertices = geometry.points.filter((point) => point.role === 'vertex');
  if (vertices.length > 0) return vCentroid(vertices.map((point) => point.position));
  if (geometry.points.length > 0) return vCentroid(geometry.points.map((point) => point.position));
  const corners = geometry.faces.flatMap((face) => face.positions);
  return corners.length > 0 ? vCentroid(corners) : null;
}

/**
 * Точная плоскость чертежа. Сторона нормали значения не имеет: расстояние берётся
 * по модулю, а параллельность и прямой угол от направления не зависят.
 */
export function projectionPlaneOf(geometry: FigureGeometry, base: DrawingBase): Plane | null {
  // A step's plane arrives exact: the solver derived it from the task, so the labels are
  // decided on the very values the step computed with.
  if (base.kind === 'direction') return vIsZero(base.direction) ? null : { point: base.through, normal: base.direction };
  if (base.kind === 'vertex') {
    const point = geometry.points.find((candidate) => candidate.id === base.id);
    const centre = figureCentre(geometry);
    if (!point || !centre) return null;
    const normal = vSub(centre, point.position);
    return vIsZero(normal) ? null : { point: point.position, normal };
  }

  // Плоскость чертежа по телу подписывать нечем: у него нет ни грани, ни вершины,
  // от которых считались бы истинные величины.
  if (base.kind !== 'face') return null;
  const wanted = [...base.ids].sort().join('|');
  const face = geometry.faces.find((candidate) => [...candidate.ids].sort().join('|') === wanted);
  if (!face) return null;
  const normal = faceNormal(face.positions);
  return normal ? { point: face.positions[0], normal } : null;
}

/** Подписи чертежа: всё, что можно сказать про фигуру точно. */
export interface ProjectionLabels {
  /** Расстояние от точки до плоскости чертежа; null — точка лежит в ней. */
  heightOf(id: string): string | null;
  /** Сохраняет ли чертёж длину этого отрезка: отрезок параллелен плоскости. */
  undistorted(a: string, b: string): boolean;
  /** Виден ли угол при вершине прямым — и прямой ли он на самом деле. */
  rightAngle(vertex: string, a: string, b: string): boolean;
  /** Табличный угол при вершине — «60°»; null, если он не табличный, прямой или сокращён. */
  angleText(vertex: string, a: string, b: string): string | null;
}

export function projectionLabels(
  geometry: FigureGeometry,
  base: DrawingBase,
): ProjectionLabels | null {
  const plane = projectionPlaneOf(geometry, base);
  if (!plane) return null;

  const at = new Map(geometry.points.map((point) => [point.id, point.position]));
  const legs = (vertex: string, a: string, b: string): [V3, V3] | null => {
    const o = at.get(vertex);
    const u = at.get(a);
    const v = at.get(b);
    if (!o || !u || !v) return null;
    return [vSub(u, o), vSub(v, o)];
  };
  /** Отрезок параллелен плоскости ⟺ его вектор перпендикулярен нормали. */
  const flat = (leg: V3): boolean => radIsZero(vDot(leg, plane.normal));

  return {
    heightOf(id) {
      const point = at.get(id);
      if (!point) return null;
      const raised = vDot(plane.normal, vSub(point, plane.point));
      if (radIsZero(raised)) return null;

      const size = vLen(plane.normal);
      const exact = size ? radDiv(radAbs(raised), size) : null;
      if (exact) return radToPlain(exact);

      const [nx, ny, nz] = vApprox(plane.normal);
      const [lx, ly, lz] = vApprox(vSub(point, plane.point));
      return `≈ ${formatNumber(Math.abs(lx * nx + ly * ny + lz * nz) / Math.hypot(nx, ny, nz))}`;
    },

    undistorted(a, b) {
      const from = at.get(a);
      const to = at.get(b);
      return Boolean(from && to && flat(vSub(to, from)));
    },

    rightAngle(vertex, a, b) {
      const pair = legs(vertex, a, b);
      if (!pair) return false;
      // Прямой угол показывается прямым, только если обе стороны не сокращены.
      return flat(pair[0]) && flat(pair[1]) && radIsZero(vDot(pair[0], pair[1]));
    },

    angleText(vertex, a, b) {
      const pair = legs(vertex, a, b);
      if (!pair || !flat(pair[0]) || !flat(pair[1])) return null;

      const product = vDot(pair[0], pair[1]);
      if (radIsZero(product)) return null;

      const lengths = [vLen(pair[0]), vLen(pair[1])];
      if (!lengths[0] || !lengths[1]) return null;
      const cosine = radDiv(product, radMul(lengths[0], lengths[1]));
      if (!cosine) return null;

      // Непрозрачный угол вроде arccos(√2⁄3) на чертеже не пишем: чертёж не решение,
      // а приближение здесь только сбивало бы с толку.
      const answer = angleAnswer('arccos', cosine);
      return answer.exactDegrees ? `${answer.degrees}°` : null;
    },
  };
}
