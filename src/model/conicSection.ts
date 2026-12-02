import { tr } from '../i18n/messages';
/**
 * The oblique section of a cylinder or a cone: an ellipse, a parabola or a hyperbola.
 *
 * Which of the three it is, whether the plane meets the solid at all, and the one measure the
 * field can carry are decided here from exact expressions. The curve itself has no exact
 * representation on the platform: the section keeps the exact plane and the exact body, and the
 * drawing samples the true curve numerically (`geometry/conicOutline.ts`, D-003). That is the
 * curve, not a substitute for it (D-069): nothing about it is read off the samples.
 *
 * The classification compares the angle between the plane and the axis with the half-angle α of
 * a cone, tan α = r/h. With n the normal and d the axis, sin β = |n·d| / (|n||d|) for the angle
 * β between the plane and the axis, and β > α ⟺ sin²β > r²/(r² + h²):
 * `(n·d)²(r² + |d|²) − r²|d|²|n|²` is positive for an ellipse, zero for a parabola and negative
 * for a hyperbola. A cylinder has no other conic than the ellipse.
 */

import type { Plane } from '../geometry/section';
import { type Rad, RAD_ONE, radAdd, radDiv, radMul, radNeg, radSign, radSqrt, radSub, radToNumber } from '../math/rad';
import { type V3, vAdd, vDot, vLenSq, vScale, vSub } from '../math/vec3';
import type { BodyGeometry } from './bodies';

/** The area of an ellipse that lies whole inside a cylinder, as a factor of π. */
export type ConicArea = { kind: 'exact'; overPi: Rad } | { kind: 'approximate'; overPi: number };

export type ConicCut =
  | {
      ok: true;
      curve: 'ellipse' | 'parabola' | 'hyperbola';
      /** Present only for an ellipse that lies whole inside a cylinder (π·a·b); every other area is not computed. */
      area: ConicArea | null;
      note: string;
    }
  | { ok: false; kind: 'empty' | 'contact' | 'inexact'; reason: string; contact?: V3[] };

const INEXACT = tr('положение плоскости относительно тела не выражается точно');

export type ConicBody = Extract<BodyGeometry, { kind: 'cylinder' | 'cone' }>;

export function isConicBody(body: BodyGeometry): body is ConicBody {
  return body.kind === 'cylinder' || body.kind === 'cone';
}

/**
 * Classifies the oblique plane `plane` against a cylinder or a cone it is not an exact cut of
 * (`solidSection` answered `unsupported`): not across the axis, not axial, not parallel to a
 * cylinder's axis and not through a cone's apex.
 */
export function conicSection(body: ConicBody, plane: Plane): ConicCut {
  const end = body.kind === 'cone' ? body.apex : body.top;
  const axis = vSub(end, body.base);
  const axisSq = vLenSq(axis);
  const normalSq = vLenSq(plane.normal);
  const alongAxis = vDot(plane.normal, axis);

  // The part of the normal across the axis: |n_b|² = |n|² − (n·d)²/|d|².
  const crossSq = radDiv(radMul(alongAxis, alongAxis), axisSq);
  if (crossSq === null) return { ok: false, kind: 'inexact', reason: INEXACT };
  const normalAcrossSq = radSub(normalSq, crossSq);

  // The levels of the plane at the base centre and at the other end of the axis.
  const baseLevel = vDot(plane.normal, vSub(body.base, plane.point));
  const endLevel = radAdd(baseLevel, alongAxis);
  const reachSq = radMul(body.radiusSq, normalAcrossSq);

  const touching = touchOrMiss(body, plane, baseLevel, endLevel, reachSq, normalAcrossSq);
  if (touching) return touching;

  if (body.kind === 'cylinder') {
    return {
      ok: true,
      curve: 'ellipse',
      area: cylinderEllipseArea(body, axisSq, normalSq, alongAxis, baseLevel, reachSq),
      note: tr('Плоскость наклонена к оси цилиндра: сечение — эллипс или его часть между основаниями.'),
    };
  }

  const discriminant = radSub(
    radMul(radMul(alongAxis, alongAxis), radAdd(body.radiusSq, axisSq)),
    radMul(radMul(body.radiusSq, axisSq), normalSq),
  );
  const sign = radSign(discriminant);
  const parallelToAxis = radSign(alongAxis) === 0;
  return {
    ok: true,
    curve: sign > 0 ? 'ellipse' : sign === 0 ? 'parabola' : 'hyperbola',
    area: null,
    note:
      sign > 0
        ? tr(
            'Угол плоскости с осью конуса больше угла образующей с осью: сечение конуса — эллипс (или его часть, ограниченная основанием).',
          )
        : sign === 0
          ? tr(
              'Угол плоскости с осью конуса равен углу образующей с осью, плоскость параллельна одной образующей: сечение — парабола, ограниченная хордой основания.',
            )
          : parallelToAxis
            ? tr('Плоскость параллельна оси конуса и не содержит её: сечение — ветвь гиперболы, ограниченная хордой основания.')
            : tr(
                'Угол плоскости с осью конуса меньше угла образующей с осью: сечение конуса — ветвь гиперболы, ограниченная хордой основания.',
              ),
  };
}

/**
 * Whether the plane misses the solid or only touches it (a supporting plane). Over a convex solid
 * n·x is least and greatest at the ends of the axis and on the rims, where the rim adds ± r·|n_b|;
 * comparing squares keeps the radical out of the comparison. A touch at the rim is a point, exact
 * when its coefficient is.
 */
function touchOrMiss(
  body: ConicBody,
  plane: Plane,
  baseLevel: Rad,
  endLevel: Rad,
  reachSq: Rad,
  normalAcrossSq: Rad,
): Extract<ConicCut, { ok: false }> | null {
  const miss = tr('плоскость не пересекает тело');
  // The solid lies on one side of the plane when its nearest level is beyond the rim's reach.
  for (const side of [1, -1] as const) {
    const near = (level: Rad) => radSign(level) * side > 0;
    // A cylinder's two caps and a cone's apex and base: the rim of a cap at level c is out of the plane when c² > r²|n_b|².
    const rims = body.kind === 'cylinder' ? [baseLevel, endLevel] : [baseLevel];
    const beyond = rims.every((level) => near(level) && radSign(radSub(radMul(level, level), reachSq)) >= 0);
    if (!beyond || (body.kind === 'cone' && !near(endLevel))) continue;
    // The nearest rim: the one whose level has the least magnitude.
    const nearest = rims.reduce((best, level) => (radSign(radSub(radMul(level, level), radMul(best, best))) < 0 ? level : best));
    if (radSign(radSub(radMul(nearest, nearest), reachSq)) > 0) return { ok: false, kind: 'empty', reason: miss };
    return {
      ok: false,
      kind: 'contact',
      reason: tr('плоскость касается тела в одной точке окружности основания; невырожденного сечения нет'),
      ...rimTouch(body, plane, nearest === baseLevel, side, normalAcrossSq),
    };
  }
  return null;
}

/** The touched point of the rim: the cap centre moved against the in-base part of the normal by r/|n_b|. */
function rimTouch(body: ConicBody, plane: Plane, atBase: boolean, side: 1 | -1, normalAcrossSq: Rad): { contact?: V3[] } {
  const end = body.kind === 'cone' ? body.apex : body.top;
  const axis = vSub(end, body.base);
  const along = radDiv(vDot(plane.normal, axis), vLenSq(axis));
  if (along === null) return {};
  const across = vSub(plane.normal, vScale(axis, along));
  const coefficient = radDiv(body.radiusSq, normalAcrossSq);
  const factor = coefficient === null ? null : radSqrt(coefficient);
  if (factor === null) return {};
  const centre = atBase ? body.base : end;
  const arm = vScale(across, factor);
  return { contact: [side > 0 ? vSub(centre, arm) : vAdd(centre, arm)] };
}

/**
 * π·a·b for an ellipse cut whole from a cylinder: the plane meets the axis at the fraction
 * τ₀ = −c/(n·d) and the rim shifts it by ±ρ, ρ² = r²|n_b|²/(n·d)², so the ellipse is inside while
 * ρ ≤ min(τ₀, 1 − τ₀). Its area is π r²/cos φ = π r² |n||d|/|n·d|, exact while that root is.
 */
function cylinderEllipseArea(
  body: Extract<ConicBody, { kind: 'cylinder' }>,
  axisSq: Rad,
  normalSq: Rad,
  alongAxis: Rad,
  baseLevel: Rad,
  reachSq: Rad,
): ConicArea | null {
  const alongSq = radMul(alongAxis, alongAxis);
  const fraction = radDiv(radNeg(baseLevel), alongAxis);
  const spreadSq = radDiv(reachSq, alongSq);
  if (fraction === null || spreadSq === null) return null;
  const room = radSign(radSub(fraction, radSub(RAD_ONE, fraction))) <= 0 ? fraction : radSub(RAD_ONE, fraction);
  if (radSign(room) < 0 || radSign(radSub(spreadSq, radMul(room, room))) > 0) return null;

  const product = radSqrt(radMul(normalSq, axisSq));
  const exact = product === null ? null : radDiv(radMul(body.radiusSq, product), absolute(alongAxis));
  if (exact !== null) return { kind: 'exact', overPi: exact };
  const approximate =
    (radToNumber(body.radiusSq) * Math.sqrt(radToNumber(normalSq) * radToNumber(axisSq))) / Math.abs(radToNumber(alongAxis));
  return Number.isFinite(approximate) ? { kind: 'approximate', overPi: approximate } : null;
}

function absolute(value: Rad): Rad {
  return radSign(value) < 0 ? radNeg(value) : value;
}
