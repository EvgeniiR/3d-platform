import { tr } from '../i18n/messages';
/**
 * The section of a round body by a plane — exact where that is possible, and refused where
 * there is no exactness.
 *
 * The school curriculum asks for exactly two kinds of section: perpendicular to the axis and
 * axial. The first is always a disk, the second is a rectangle for a cylinder, a triangle
 * for a cone and a great circle for a sphere. A sphere is special here: **any** plane gives
 * a disk, so it has no oblique case at all.
 *
 * An oblique section of a cylinder or a cone gives an ellipse, a parabola or a hyperbola,
 * and drawing it as a circle is not allowed. Such sections are blocked with an explanation:
 * an approximation passed off as mathematics is forbidden here by the platform's rules, and
 * it has no conic primitive.
 *
 * What stays exact. A disk is given by its centre, plane and the **square** of the radius —
 * as everywhere on the platform, r² lives in exact numbers where r itself is not expressible.
 * For an axial section the area is exact (it reduces to a product of squares), while the
 * vertices need a root of a ratio and are therefore sometimes inexpressible; then the
 * operation refuses rather than rounds.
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
  /** The vertices in traversal order. */
  polygon: V3[];
}

/**
 * A refusal carries `contact` where the plane only touches the solid — tangent to a sphere,
 * through the apex of a cone: the one point it shares with the solid, exact.
 */
export type SolidSection =
  | { ok: true; section: SectionCircle | SectionPolygon; note: string }
  | { ok: false; kind: 'invalid-plane' | 'inexact' | 'empty' | 'contact' | 'unsupported'; reason: string; contact?: V3 };

const ONE: Rad = { terms: [{ r: 1n, c: rat(1n) }] };

const OBLIQUE =
  tr("наклонное сечение круглого тела — эллипс, парабола или гипербола; площадка строит только сечения перпендикулярно оси и осевые");

/** The axis of the body and its squared length; a sphere has no axis. */
function axisOf(body: BodyGeometry): { from: V3; to: V3; direction: V3 } | null {
  if (body.kind === 'sphere') return null;
  const to = body.kind === 'cylinder' ? body.top : body.apex;
  return { from: body.base, to, direction: vSub(to, body.base) };
}

export function solidSection(body: BodyGeometry, plane: Plane): SolidSection {
  if (vIsZero(plane.normal)) return { ok: false, kind: 'invalid-plane', reason: tr("плоскость не определена") };

  if (body.kind === 'sphere') {
    // The distance to the plane: d² = (n·(C−P))² / |n|². A disk exists while d² < R².
    const gap = vDot(plane.normal, vSub(body.center, plane.point));
    const distanceSq = radDiv(radMul(gap, gap), vLenSq(plane.normal));
    if (distanceSq === null) return { ok: false, kind: 'inexact', reason: tr("расстояние до плоскости не выражается точно") };
    const radiusSq = radSub(body.radiusSq, distanceSq);
    if (radSign(radiusSq) < 0) return { ok: false, kind: 'empty', reason: tr("плоскость не пересекает шар") };
    if (radIsZero(radiusSq)) {
      const touch = footOnPlane(body.center, plane);
      return {
        ok: false,
        kind: 'contact',
        reason: tr("плоскость касается шара в одной точке; невырожденного сечения нет"),
        ...(touch ? { contact: touch } : {}),
      };
    }
    const center = footOnPlane(body.center, plane);
    if (!center) return { ok: false, kind: 'inexact', reason: tr("центр сечения не выражается точно") };
    return {
      ok: true,
      section: { kind: 'circle', center, normal: plane.normal, radiusSq },
      note: radIsZero(distanceSq)
        ? tr("Плоскость проходит через центр: сечение — большой круг.")
        : tr("Любое сечение шара плоскостью — круг."),
    };
  }

  const axis = axisOf(body) as { from: V3; to: V3; direction: V3 };

  // Perpendicular to the axis: the plane's normal is collinear with the axis.
  if (vParallel(plane.normal, axis.direction)) {
    return crossCut(body, axis, plane);
  }

  // Axial: the axis lies entirely in the plane, that is, both of its ends are on the plane.
  const fromGap = vDot(plane.normal, vSub(axis.from, plane.point));
  const toGap = vDot(plane.normal, vSub(axis.to, plane.point));
  if (radIsZero(fromGap) && radIsZero(toGap)) return axialCut(body, axis, plane);

  return { ok: false, kind: 'unsupported', reason: OBLIQUE };
}

/** A section perpendicular to the axis: a disk with the same centre as the axis. */
function crossCut(
  body: BodyGeometry,
  axis: { from: V3; to: V3; direction: V3 },
  plane: Plane,
): SolidSection {
  const center = footOnPlane(axis.from, plane);
  if (!center) return { ok: false, kind: 'inexact', reason: tr("центр сечения не выражается точно") };

  // The fraction along the axis: t = (n·(P−A)) / (n·(B−A)). Outside [0, 1] the plane misses the body.
  const t = radDiv(
    vDot(plane.normal, vSub(plane.point, axis.from)),
    vDot(plane.normal, axis.direction),
  );
  if (t === null) return { ok: false, kind: 'inexact', reason: tr("положение плоскости не выражается точно") };
  if (radSign(t) < 0 || radSign(radSub(t, ONE)) > 0) {
    return { ok: false, kind: 'empty', reason: tr("плоскость не пересекает тело") };
  }

  if (body.kind === 'cylinder') {
    return {
      ok: true,
      section: { kind: 'circle', center, normal: plane.normal, radiusSq: body.radiusSq },
      note: tr("Сечение цилиндра перпендикулярно оси равно его основанию."),
    };
  }

  if (radIsZero(radSub(t, ONE))) {
    return { ok: false, kind: 'contact', reason: tr("плоскость проходит через вершину конуса; сечение вырождается в точку"), contact: axis.to };
  }

  // For a cone the radius decreases linearly along the axis: r(t) = r·(1 − t), so r² = r²·(1 − t)².
  const shrink = radSub(ONE, t);
  return {
    ok: true,
    section: {
      kind: 'circle',
      center,
      normal: plane.normal,
      radiusSq: radMul(body.radiusSq, radMul(shrink, shrink)),
    },
    note: tr("Сечение конуса перпендикулярно оси — круг, подобный основанию."),
  };
}

/**
 * An axial section: a rectangle for a cylinder, a triangle for a cone.
 *
 * The vertices lie at the ends of a diameter of the base, and the diameter is directed
 * across the axis in the plane of the section. Its unit vector requires a root of a ratio
 * of squares; it is not always extractable, and then the section refuses — drawing
 * approximate vertices and calling them exact is not allowed.
 */
function axialCut(
  body: BodyGeometry,
  axis: { from: V3; to: V3; direction: V3 },
  plane: Plane,
): SolidSection {
  const across = vCross(plane.normal, axis.direction);
  if (vIsZero(across)) return { ok: false, kind: 'invalid-plane', reason: tr("плоскость совпадает с осью") };

  // r·û = across·√(r² / |across|²): one root instead of two, and it is either exact or not.
  const ratio = radDiv(body.radiusSq, vLenSq(across));
  if (ratio === null) return { ok: false, kind: 'inexact', reason: tr("вершины сечения не выражаются точно") };
  const factor = radSqrt(ratio);
  if (factor === null) return { ok: false, kind: 'inexact', reason: tr("вершины сечения не выражаются точно") };

  const arm = vScale(across, factor);
  const left = vSub(axis.from, arm);
  const right = vAdd(axis.from, arm);

  if (body.kind === 'cone') {
    return {
      ok: true,
      section: { kind: 'polygon', polygon: [left, right, axis.to] },
      note: tr("Осевое сечение конуса — треугольник с основанием, равным диаметру."),
    };
  }

  const shift = axis.direction;
  return {
    ok: true,
    section: {
      kind: 'polygon',
      polygon: [left, right, vAdd(right, shift), vAdd(left, shift)],
    },
    note: tr("Осевое сечение цилиндра — прямоугольник со сторонами 2r и h."),
  };
}
