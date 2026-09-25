/**
 * Сечение круглого тела плоскостью — точно, там где это возможно, и с отказом там,
 * где точности нет.
 *
 * Школьная программа спрашивает ровно два вида сечения: перпендикулярно оси и осевое.
 * Первое всегда круг, второе — прямоугольник у цилиндра, треугольник у конуса и большой
 * круг у шара. Шар при этом особенный: **любая** его плоскость даёт круг, поэтому у него
 * нет наклонного случая вовсе.
 *
 * Наклонное сечение цилиндра и конуса даёт эллипс, параболу или гиперболу, и рисовать
 * его окружностью нельзя. Такие сечения блокируются с объяснением: приближение, выданное
 * за математику, здесь запрещено правилами площадки, а конического примитива у неё нет.
 *
 * Что остаётся точным. Круг задаётся центром, плоскостью и **квадратом** радиуса — как
 * и всюду в площадке, r² живёт в точных числах там, где сам r не выражается. У осевого
 * сечения точна площадь (она сводится к произведению квадратов), а вершины требуют корня
 * из отношения и потому иногда невыразимы; тогда операция отказывает, а не округляет.
 */

import { footOnPlane, type Plane } from '../geometry/section';
import { type Rad, radDiv, radIsZero, radMul, radSign, radSqrt, radSub } from '../math/rad';
import { rat } from '../math/rational';
import {
  type V3,
  vAdd,
  vCross,
  vDot,
  vIsZero,
  vLenSq,
  vParallel,
  vScale,
  vSub,
} from '../math/vec3';
import type { BodyGeometry } from './bodies';

export interface SectionCircle {
  kind: 'circle';
  center: V3;
  normal: V3;
  radiusSq: Rad;
}

export interface SectionPolygon {
  kind: 'polygon';
  /** Вершины по обходу. */
  polygon: V3[];
}

/**
 * A refusal carries `contact` where the plane only touches the solid — tangent to a sphere,
 * through the apex of a cone: the one point it shares with the solid, exact.
 */
export type SolidSection =
  | { ok: true; section: SectionCircle | SectionPolygon; note: string }
  | { ok: false; reason: string; contact?: V3 };

const ONE: Rad = { terms: [{ r: 1n, c: rat(1n) }] };

const OBLIQUE =
  'наклонное сечение круглого тела — эллипс, парабола или гипербола; площадка строит только сечения перпендикулярно оси и осевые';

/** Ось тела и её длина в квадрате; у шара оси нет. */
function axisOf(body: BodyGeometry): { from: V3; to: V3; direction: V3 } | null {
  if (body.kind === 'sphere') return null;
  const to = body.kind === 'cylinder' ? body.top : body.apex;
  return { from: body.base, to, direction: vSub(to, body.base) };
}

export function solidSection(body: BodyGeometry, plane: Plane): SolidSection {
  if (vIsZero(plane.normal)) return { ok: false, reason: 'плоскость не определена' };

  if (body.kind === 'sphere') {
    // Расстояние до плоскости: d² = (n·(C−P))² / |n|². Круг существует, пока d² < R².
    const gap = vDot(plane.normal, vSub(body.center, plane.point));
    const distanceSq = radDiv(radMul(gap, gap), vLenSq(plane.normal));
    if (distanceSq === null) return { ok: false, reason: 'расстояние до плоскости не выражается точно' };
    const radiusSq = radSub(body.radiusSq, distanceSq);
    if (radSign(radiusSq) < 0) return { ok: false, reason: 'плоскость не пересекает шар' };
    if (radIsZero(radiusSq)) {
      const touch = footOnPlane(body.center, plane);
      return {
        ok: false,
        reason: 'плоскость касается шара в одной точке; невырожденного сечения нет',
        ...(touch ? { contact: touch } : {}),
      };
    }
    const center = footOnPlane(body.center, plane);
    if (!center) return { ok: false, reason: 'центр сечения не выражается точно' };
    return {
      ok: true,
      section: { kind: 'circle', center, normal: plane.normal, radiusSq },
      note: radIsZero(distanceSq)
        ? 'Плоскость проходит через центр: сечение — большой круг.'
        : 'Любое сечение шара плоскостью — круг.',
    };
  }

  const axis = axisOf(body) as { from: V3; to: V3; direction: V3 };

  // Перпендикулярно оси: нормаль плоскости коллинеарна оси.
  if (vParallel(plane.normal, axis.direction)) {
    return crossCut(body, axis, plane);
  }

  // Осевое: ось целиком лежит в плоскости, то есть оба её конца на плоскости.
  const fromGap = vDot(plane.normal, vSub(axis.from, plane.point));
  const toGap = vDot(plane.normal, vSub(axis.to, plane.point));
  if (radIsZero(fromGap) && radIsZero(toGap)) return axialCut(body, axis, plane);

  return { ok: false, reason: OBLIQUE };
}

/** Сечение перпендикулярно оси: круг того же центра, что и ось. */
function crossCut(
  body: BodyGeometry,
  axis: { from: V3; to: V3; direction: V3 },
  plane: Plane,
): SolidSection {
  const center = footOnPlane(axis.from, plane);
  if (!center) return { ok: false, reason: 'центр сечения не выражается точно' };

  // Доля вдоль оси: t = (n·(P−A)) / (n·(B−A)). Вне [0, 1] плоскость проходит мимо тела.
  const t = radDiv(
    vDot(plane.normal, vSub(plane.point, axis.from)),
    vDot(plane.normal, axis.direction),
  );
  if (t === null) return { ok: false, reason: 'положение плоскости не выражается точно' };
  if (radSign(t) < 0 || radSign(radSub(t, ONE)) > 0) {
    return { ok: false, reason: 'плоскость не пересекает тело' };
  }

  if (body.kind === 'cylinder') {
    return {
      ok: true,
      section: { kind: 'circle', center, normal: plane.normal, radiusSq: body.radiusSq },
      note: 'Сечение цилиндра перпендикулярно оси равно его основанию.',
    };
  }

  if (radIsZero(radSub(t, ONE))) {
    return { ok: false, reason: 'плоскость проходит через вершину конуса; сечение вырождается в точку', contact: axis.to };
  }

  // У конуса радиус убывает вдоль оси линейно: r(t) = r·(1 − t), значит r² = r²·(1 − t)².
  const shrink = radSub(ONE, t);
  return {
    ok: true,
    section: {
      kind: 'circle',
      center,
      normal: plane.normal,
      radiusSq: radMul(body.radiusSq, radMul(shrink, shrink)),
    },
    note: 'Сечение конуса перпендикулярно оси — круг, подобный основанию.',
  };
}

/**
 * Осевое сечение: прямоугольник у цилиндра, треугольник у конуса.
 *
 * Вершины лежат на концах диаметра основания, а диаметр направлен поперёк оси в
 * плоскости сечения. Его орт требует корня из отношения квадратов; извлечётся он не
 * всегда, и тогда сечение отказывает — рисовать приближённые вершины и называть их
 * точными нельзя.
 */
function axialCut(
  body: BodyGeometry,
  axis: { from: V3; to: V3; direction: V3 },
  plane: Plane,
): SolidSection {
  const across = vCross(plane.normal, axis.direction);
  if (vIsZero(across)) return { ok: false, reason: 'плоскость совпадает с осью' };

  // r·û = across·√(r² / |across|²): один корень вместо двух, и он либо точен, либо нет.
  const ratio = radDiv(body.radiusSq, vLenSq(across));
  if (ratio === null) return { ok: false, reason: 'вершины сечения не выражаются точно' };
  const factor = radSqrt(ratio);
  if (factor === null) return { ok: false, reason: 'вершины сечения не выражаются точно' };

  const arm = vScale(across, factor);
  const left = vSub(axis.from, arm);
  const right = vAdd(axis.from, arm);

  if (body.kind === 'cone') {
    return {
      ok: true,
      section: { kind: 'polygon', polygon: [left, right, axis.to] },
      note: 'Осевое сечение конуса — треугольник с основанием, равным диаметру.',
    };
  }

  const shift = axis.direction;
  return {
    ok: true,
    section: {
      kind: 'polygon',
      polygon: [left, right, vAdd(right, shift), vAdd(left, shift)],
    },
    note: 'Осевое сечение цилиндра — прямоугольник со сторонами 2r и h.',
  };
}
