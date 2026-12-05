import { tr } from '../i18n/messages';
/**
 * The section of a round body by a plane — exact where that is possible, and refused where
 * there is no exactness.
 *
 * Four cuts are exact. Perpendicular to the axis the section is always a disk. An axial plane
 * gives a rectangle for a cylinder, a triangle for a cone, an isosceles trapezoid for a frustum
 * and a great circle for a sphere. A plane parallel to a cylinder's axis gives a rectangle off the
 * axis, and a plane through a cone's apex that meets the base gives an isosceles triangle. A sphere
 * is special here: **any** plane gives a disk, so it has no oblique case at all.
 *
 * Every other plane cuts a cylinder or a cone in an ellipse, a parabola or a hyperbola. This
 * function answers `unsupported` for it, so the solutions (which argue only the exact cuts) refuse
 * in words; the section object keeps the exact plane and body and the drawing samples the true
 * curve numerically (`conicSection`, D-003, D-069). A frustum keeps to the disk and the axial trapezoid: any other plane is refused.
 *
 * What stays exact. A disk is given by its centre, plane and the **square** of the radius —
 * as everywhere on the platform, r² lives in exact numbers where r itself is not expressible.
 * For an axial section the area is exact (it reduces to a product of squares), while the
 * vertices need a root of a ratio and are therefore sometimes inexpressible; then the
 * operation refuses rather than rounds.
 */

import { footOnPlane, type Plane } from '../geometry/section';
import { type Rad, radAdd, radDiv, radIsZero, radMul, radSign, radSqrt, radSub } from '../math/rad';
import { rat } from '../math/rational';
import { type V3, vAdd, vCross, vDot, vIsZero, vLenSq, vParallel, vScale, vSub } from '../math/vec3';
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
  /**
   * Which exact cut this is. The solutions argue only the `axial` one (the axis lies in the plane);
   * a rectangle off the axis and a triangle through the apex have no school argument here.
   */
  shape: 'axial' | 'parallel-to-axis' | 'through-apex';
}

/**
 * A refusal carries `contact` where the plane only touches the solid: the one point it shares
 * with it (tangent to a sphere, through the apex of a cone) or the two ends of the generator it
 * touches along (tangent to a cylinder or a cone), exact.
 */
export type SolidSection =
  | { ok: true; section: SectionCircle | SectionPolygon; note: string }
  | { ok: false; kind: 'invalid-plane' | 'inexact' | 'empty' | 'contact' | 'unsupported'; reason: string; contact?: V3[] };

const ONE: Rad = { terms: [{ r: 1n, c: rat(1n) }] };
const TWO: Rad = { terms: [{ r: 1n, c: rat(2n) }] };

const OBLIQUE = tr('сечение — эллипс, парабола или гипербола');
const FRUSTUM_OTHER = tr(
  'у усечённого конуса площадка строит сечения только перпендикулярные оси и осевые; другие плоскости она не рассекает',
);

/** The axis of the body and its squared length; a sphere has no axis. */
function axisOf(body: BodyGeometry): { from: V3; to: V3; direction: V3 } | null {
  if (body.kind === 'sphere') return null;
  const to = body.kind === 'cone' ? body.apex : body.top;
  return { from: body.base, to, direction: vSub(to, body.base) };
}

export function solidSection(body: BodyGeometry, plane: Plane): SolidSection {
  if (vIsZero(plane.normal)) return { ok: false, kind: 'invalid-plane', reason: tr('плоскость не определена') };

  if (body.kind === 'sphere') {
    // The distance to the plane: d² = (n·(C−P))² / |n|². A disk exists while d² < R².
    const gap = vDot(plane.normal, vSub(body.center, plane.point));
    const distanceSq = radDiv(radMul(gap, gap), vLenSq(plane.normal));
    if (distanceSq === null) return { ok: false, kind: 'inexact', reason: tr('расстояние до плоскости не выражается точно') };
    const radiusSq = radSub(body.radiusSq, distanceSq);
    if (radSign(radiusSq) < 0) return { ok: false, kind: 'empty', reason: tr('плоскость не пересекает шар') };
    if (radIsZero(radiusSq)) {
      const touch = footOnPlane(body.center, plane);
      return {
        ok: false,
        kind: 'contact',
        reason: tr('плоскость касается шара в одной точке; невырожденного сечения нет'),
        ...(touch ? { contact: [touch] } : {}),
      };
    }
    const center = footOnPlane(body.center, plane);
    if (!center) return { ok: false, kind: 'inexact', reason: tr('центр сечения не выражается точно') };
    return {
      ok: true,
      section: { kind: 'circle', center, normal: plane.normal, radiusSq },
      note: radIsZero(distanceSq)
        ? tr('Плоскость проходит через центр: сечение — большой круг.')
        : tr('Плоскость пересекает внутренность шара, поэтому сечение — круг.'),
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

  if (body.kind === 'frustum') return { ok: false, kind: 'unsupported', reason: FRUSTUM_OTHER };
  // Parallel to a cylinder's axis, or through a cone's apex: a rectangle and a triangle, exact.
  if (body.kind === 'cylinder' && radIsZero(vDot(plane.normal, axis.direction))) return parallelCut(body, axis, plane);
  if (body.kind === 'cone' && radIsZero(toGap)) return apexCut(body, axis, plane);

  return { ok: false, kind: 'unsupported', reason: OBLIQUE };
}

/** A section perpendicular to the axis: a disk with the same centre as the axis. */
function crossCut(body: BodyGeometry, axis: { from: V3; to: V3; direction: V3 }, plane: Plane): SolidSection {
  const center = footOnPlane(axis.from, plane);
  if (!center) return { ok: false, kind: 'inexact', reason: tr('центр сечения не выражается точно') };

  // The fraction along the axis: t = (n·(P−A)) / (n·(B−A)). Outside [0, 1] the plane misses the body.
  const t = radDiv(vDot(plane.normal, vSub(plane.point, axis.from)), vDot(plane.normal, axis.direction));
  if (t === null) return { ok: false, kind: 'inexact', reason: tr('положение плоскости не выражается точно') };
  if (radSign(t) < 0 || radSign(radSub(t, ONE)) > 0) {
    return { ok: false, kind: 'empty', reason: tr('плоскость не пересекает тело') };
  }

  if (body.kind === 'cylinder') {
    return {
      ok: true,
      section: { kind: 'circle', center, normal: plane.normal, radiusSq: body.radiusSq },
      note: tr('Сечение цилиндра перпендикулярно оси равно его основанию.'),
    };
  }

  if (body.kind === 'frustum') {
    // The radius is linear along the axis: r(t) = (1 − t)·r + t·r₂, so r(t)² = (1 − t)²·r² + t²·r₂² + 2t(1 − t)·r·r₂.
    const product = radSqrt(radMul(body.radiusSq, body.topRadiusSq));
    if (product === null) return { ok: false, kind: 'inexact', reason: tr('радиус сечения не выражается точно') };
    const rest = radSub(ONE, t);
    const radiusSq = radAdd(
      radAdd(radMul(radMul(rest, rest), body.radiusSq), radMul(radMul(t, t), body.topRadiusSq)),
      radMul(radMul(radMul(t, rest), product), TWO),
    );
    return {
      ok: true,
      section: { kind: 'circle', center, normal: plane.normal, radiusSq },
      note: tr('Сечение усечённого конуса перпендикулярно оси — круг, радиус которого меняется вдоль оси линейно.'),
    };
  }

  if (radIsZero(radSub(t, ONE))) {
    return {
      ok: false,
      kind: 'contact',
      reason: tr('плоскость проходит через вершину конуса; сечение вырождается в точку'),
      contact: [axis.to],
    };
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
    note: tr('Сечение конуса перпендикулярно оси — круг, подобный основанию.'),
  };
}

/**
 * An axial section: a rectangle for a cylinder, a triangle for a cone, a trapezoid for a frustum.
 *
 * The vertices lie at the ends of a diameter of the base, and the diameter is directed
 * across the axis in the plane of the section. Its unit vector requires a root of a ratio
 * of squares; it is not always extractable, and then the section refuses — drawing
 * approximate vertices and calling them exact is not allowed.
 */
function axialCut(body: BodyGeometry, axis: { from: V3; to: V3; direction: V3 }, plane: Plane): SolidSection {
  const across = vCross(plane.normal, axis.direction);
  if (vIsZero(across)) return { ok: false, kind: 'invalid-plane', reason: tr('ось тела не определена') };

  // r·û = across·√(r² / |across|²): one root instead of two, and it is either exact or not.
  const ratio = radDiv(body.radiusSq, vLenSq(across));
  if (ratio === null) return { ok: false, kind: 'inexact', reason: tr('вершины сечения не выражаются точно') };
  const factor = radSqrt(ratio);
  if (factor === null) return { ok: false, kind: 'inexact', reason: tr('вершины сечения не выражаются точно') };

  const arm = vScale(across, factor);
  const left = vSub(axis.from, arm);
  const right = vAdd(axis.from, arm);

  if (body.kind === 'frustum') {
    // The upper base's diameter lies in the same plane across the axis, so the trapezoid is isosceles.
    const topRatio = radDiv(body.topRadiusSq, vLenSq(across));
    const topFactor = topRatio === null ? null : radSqrt(topRatio);
    if (topFactor === null) return { ok: false, kind: 'inexact', reason: tr('вершины сечения не выражаются точно') };
    const topArm = vScale(across, topFactor);
    return {
      ok: true,
      section: { kind: 'polygon', shape: 'axial', polygon: [left, right, vAdd(axis.to, topArm), vSub(axis.to, topArm)] },
      note: tr('Осевое сечение усечённого конуса — равнобедренная трапеция с основаниями 2r и 2r₂.'),
    };
  }

  if (body.kind === 'cone') {
    return {
      ok: true,
      section: { kind: 'polygon', shape: 'axial', polygon: [left, right, axis.to] },
      note: tr('Осевое сечение конуса — треугольник с основанием, равным диаметру.'),
    };
  }

  const shift = axis.direction;
  return {
    ok: true,
    section: {
      kind: 'polygon',
      shape: 'axial',
      polygon: [left, right, vAdd(right, shift), vAdd(left, shift)],
    },
    note: tr('Осевое сечение цилиндра — прямоугольник со сторонами 2r и h.'),
  };
}

/**
 * A plane parallel to a cylinder's axis (n·d = 0) but not through it: a rectangle of the height
 * of the cylinder, whose width is the chord the plane cuts from the base circle.
 *
 * With g = n·(A − P) the plane lies at distance |g|/|n| from the axis; the chord has half-length
 * √(r² − g²/|n|²) along d × n (which lies in the plane and in the base plane). Beyond the radius
 * the plane misses the cylinder, at the radius it touches it along one generator.
 */
function parallelCut(
  body: Extract<BodyGeometry, { kind: 'cylinder' }>,
  axis: { from: V3; to: V3; direction: V3 },
  plane: Plane,
): SolidSection {
  const gap = vDot(plane.normal, vSub(axis.from, plane.point));
  const distanceSq = radDiv(radMul(gap, gap), vLenSq(plane.normal));
  if (distanceSq === null) return { ok: false, kind: 'inexact', reason: tr('расстояние до плоскости не выражается точно') };
  const remainder = radSub(body.radiusSq, distanceSq);
  if (radSign(remainder) < 0) return { ok: false, kind: 'empty', reason: tr('плоскость не пересекает тело') };

  // The foot of the axis's base centre on the plane: the middle of the chord.
  const foot = footOnPlane(axis.from, plane);
  if (!foot) return { ok: false, kind: 'inexact', reason: tr('середина хорды сечения не выражается точно') };
  if (radIsZero(remainder)) {
    return {
      ok: false,
      kind: 'contact',
      reason: tr('плоскость касается цилиндра по образующей; невырожденного сечения нет'),
      contact: [foot, vAdd(foot, axis.direction)],
    };
  }

  const along = vCross(axis.direction, plane.normal);
  const ratio = radDiv(remainder, vLenSq(along));
  const factor = ratio === null ? null : radSqrt(ratio);
  if (factor === null) return { ok: false, kind: 'inexact', reason: tr('вершины сечения не выражаются точно') };
  const arm = vScale(along, factor);
  const left = vSub(foot, arm);
  const right = vAdd(foot, arm);
  return {
    ok: true,
    section: {
      kind: 'polygon',
      shape: 'parallel-to-axis',
      polygon: [left, right, vAdd(right, axis.direction), vAdd(left, axis.direction)],
    },
    note: tr(
      'Плоскость параллельна оси цилиндра: сечение — прямоугольник, высота которого равна высоте цилиндра, а ширина — хорде основания.',
    ),
  };
}

/**
 * A plane through a cone's apex that is neither axial nor across the axis: an isosceles triangle
 * on a chord of the base circle, or only the apex or one generator when the plane misses the base.
 *
 * With n_b the part of the normal inside the base plane and c = n·(A − P), the plane meets the base
 * plane in a line at distance |c|/|n_b| from the base centre; |n_b|² = |n|² − (n·d)²/|d|².
 */
function apexCut(body: Extract<BodyGeometry, { kind: 'cone' }>, axis: { from: V3; to: V3; direction: V3 }, plane: Plane): SolidSection {
  const level = vDot(plane.normal, vSub(axis.from, plane.point));
  const alongAxis = radDiv(vDot(plane.normal, axis.direction), vLenSq(axis.direction));
  if (alongAxis === null) return { ok: false, kind: 'inexact', reason: tr('положение плоскости не выражается точно') };
  const inBase = vSub(plane.normal, vScale(axis.direction, alongAxis));
  const distanceSq = radDiv(radMul(level, level), vLenSq(inBase));
  if (distanceSq === null) return { ok: false, kind: 'inexact', reason: tr('расстояние до плоскости не выражается точно') };
  const remainder = radSub(body.radiusSq, distanceSq);
  if (radSign(remainder) < 0) {
    return {
      ok: false,
      kind: 'contact',
      reason: tr('плоскость проходит через вершину конуса и не пересекает основание; общая точка — только вершина'),
      contact: [axis.to],
    };
  }

  // The foot of the base centre on the line the plane leaves in the base plane: the middle of the chord.
  const shift = radDiv(level, vLenSq(inBase));
  if (shift === null) return { ok: false, kind: 'inexact', reason: tr('середина хорды сечения не выражается точно') };
  const middle = vSub(axis.from, vScale(inBase, shift));
  if (radIsZero(remainder)) {
    return {
      ok: false,
      kind: 'contact',
      reason: tr('плоскость касается конуса по образующей; невырожденного сечения нет'),
      contact: [axis.to, middle],
    };
  }

  const along = vCross(axis.direction, plane.normal);
  const ratio = radDiv(remainder, vLenSq(along));
  const factor = ratio === null ? null : radSqrt(ratio);
  if (factor === null) return { ok: false, kind: 'inexact', reason: tr('вершины сечения не выражаются точно') };
  const arm = vScale(along, factor);
  return {
    ok: true,
    section: { kind: 'polygon', shape: 'through-apex', polygon: [vSub(middle, arm), vAdd(middle, arm), axis.to] },
    note: tr('Плоскость проходит через вершину конуса: сечение — равнобедренный треугольник, основание которого — хорда основания конуса.'),
  };
}
