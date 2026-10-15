import { tr } from '../i18n/messages';
/**
 * Where the line of a segment meets a plane, and what the two questions asked about it
 * (“in what ratio the plane divides the segment”, “what is the length to the intersection point”) may say.
 *
 * The one place that decides it, exactly. `solve` reads the refusal from here once, before any
 * method runs, so every method sees only a configuration that has an answer; the coordinate
 * solution and the constructed-point derivation write their lines from the same meeting.
 */

import type { Plane } from '../geometry/section';
import { RAD_ONE, type Rad, radCmp, radDiv, radIsZero, radMul, radSign, radSquare, radSub, radToNumber } from '../math/rad';
import { escapeName, radToTex, rootValue, vecToTex, type RootValue } from '../math/format';
import { type V3, vAdd, vDot, vEq, vScale, vSub } from '../math/vec3';
import {
  dotSubstitutionLines,
  freshPointName,
  MEETING_POINT_NAMES,
  nameAmong,
  quotientSubstitutionTex,
  vectorTex,
  type ExactOrApprox,
} from './helpers';
import { getTaskSpec, type Pt } from './types';

/** The parameter `t` of `A + t·(B − A)` against the segment: `t∈(0,1)`, `t=0`, `t=1`, `t<0`, `t>1`. */
export type Where = 'inside' | 'from' | 'to' | 'before' | 'beyond';

export type SegmentPlaneMeeting =
  | { ok: true; t: Rad; point: V3; where: Where }
  /**
   * `degenerate`: the two ends coincide, there is no line. `parallel`: the line misses the
   * plane. `contained`: it lies in the plane. `inexpressible`: the parameter is not an exact
   * number of the platform's kind (D-069).
   */
  | { ok: false; cause: 'degenerate' | 'parallel' | 'contained' | 'inexpressible' };

/** Where a parameter stands against the ends of the segment. */
export function whereIs(t: Rad): Where {
  if (radSign(t) < 0) return 'before';
  if (radSign(t) === 0) return 'from';
  const against = radCmp(t, RAD_ONE);
  return against > 0 ? 'beyond' : against === 0 ? 'to' : 'inside';
}

/** `t = n·(P₀ − A) / n·(B − A)` with the plane `{point P₀, normal n}`; exact. */
export function segmentMeetsPlane(from: V3, to: V3, plane: Plane): SegmentPlaneMeeting {
  if (vEq(from, to)) return { ok: false, cause: 'degenerate' };
  const direction = vSub(to, from);
  const slope = vDot(plane.normal, direction);
  if (radIsZero(slope)) {
    return { ok: false, cause: radIsZero(vDot(plane.normal, vSub(plane.point, from))) ? 'contained' : 'parallel' };
  }
  const t = radDiv(vDot(plane.normal, vSub(plane.point, from)), slope);
  if (t === null) return { ok: false, cause: 'inexpressible' };
  return { ok: true, t, point: vAdd(from, vScale(direction, t)), where: whereIs(t) };
}

export type SegmentPlaneKind = 'segment-plane-ratio' | 'segment-plane-length';

/**
 * The refusal of this kind for this meeting, or null when the configuration is answerable.
 * `names` are display names: the two ends and the plane as its field names it.
 *
 * The ratio question presupposes that the plane divides the segment, so a meeting outside
 * it or at an end has no answer and points at the length question, which has one. The length
 * question only needs one point to measure to.
 */
export function segmentPlaneRefusal(
  kind: SegmentPlaneKind,
  meeting: SegmentPlaneMeeting,
  names: { from: string; to: string; plane: string },
): string | null {
  const line = `${names.from}${names.to}`;
  if (!meeting.ok) {
    switch (meeting.cause) {
      case 'degenerate':
        return tr('Начало и конец отрезка совпадают.');
      case 'parallel':
        return tr('Прямая {{0}} параллельна плоскости {{1}}: общих точек у них нет.', [line, names.plane]);
      case 'contained':
        return kind === 'segment-plane-ratio'
          ? tr('Отрезок {{0}} лежит в плоскости {{1}}: плоскость его не делит.', [line, names.plane])
          : tr('Прямая {{0}} лежит в плоскости {{1}}: точка пересечения не одна.', [line, names.plane]);
      case 'inexpressible':
        return tr('Точку пересечения прямой {{0}} с плоскостью {{1}} не удаётся записать точно.', [line, names.plane]);
    }
  }
  if (kind === 'segment-plane-length') return null;
  switch (meeting.where) {
    case 'from':
      return tr('Плоскость {{0}} проходит через конец отрезка {{1}}: отрезок она не делит.', [names.plane, names.from]);
    case 'to':
      return tr('Плоскость {{0}} проходит через конец отрезка {{1}}: отрезок она не делит.', [names.plane, names.to]);
    case 'before':
    case 'beyond':
      return (
        tr('Плоскость {{0}} пересекает прямую {{1}} вне отрезка — на продолжении за точкой {{2}}: отрезок она не делит. ', [
          names.plane,
          line,
          meeting.where === 'before' ? names.from : names.to,
        ]) + tr('Расстояние до этой точки находит задача «{{0}}».', [getTaskSpec('segment-plane-length').title])
      );
    case 'inside':
      // `t/(1−t)` must be an exact number too, or the ratio has nothing to be written as.
      return radDiv(meeting.t, radSub(RAD_ONE, meeting.t)) === null
        ? tr('Отношение, в котором плоскость {{0}} делит отрезок {{1}}, не удаётся записать точно.', [names.plane, line])
        : null;
  }
}

/**
 * The derivation of the point where the line `origin + t·direction` meets a plane, in
 * formulas: the plane is given by one of its points `p0` and its normal, as the plane step
 * of the coordinate method states them.
 *
 * `pointTex` is the name the meeting point is given. The lines stand alone: they name the
 * normal `\vec n` the plane step introduced and need nothing else defined earlier.
 */
export function planeMeetingLines(
  origin: Pt,
  direction: { tex: string; vec: V3 },
  p0: Pt,
  normal: V3,
  meeting: { t: Rad; point: V3 },
  pointTex: string,
): string[] {
  const start = escapeName(origin.name);
  const toPlane = vectorTex(origin, p0);
  const across = vSub(p0.position, origin.position);
  const numerator = vDot(normal, across);
  const denominator = vDot(normal, direction.vec);
  return [
    `${pointTex}=${start}+t\\,${direction.tex},\\qquad \\vec{n}\\cdot\\overrightarrow{${escapeName(p0.name)}${pointTex}}=0`,
    `t=\\dfrac{\\vec{n}\\cdot${toPlane}}{\\vec{n}\\cdot${direction.tex}}`,
    ...dotSubstitutionLines(`\\vec{n}\\cdot${toPlane}`, normal, across, numerator),
    ...dotSubstitutionLines(`\\vec{n}\\cdot${direction.tex}`, normal, direction.vec, denominator),
    `t=${quotientSubstitutionTex([{ tex: radToTex(numerator) }], [radToTex(denominator)])}=${radToTex(meeting.t)}`,
    `${pointTex}=${start}+t\\,${direction.tex}=${vecToTex(meeting.point)}`,
  ];
}

/**
 * The name of the meeting point: the scene's own when a point stands there, else the first
 * free letter. A meeting at the start is the start itself, and a second name for it would
 * say nothing. Every method names it this way, so every method prints the same answer.
 */
export function meetingPointName(known: readonly Pt[], meeting: { point: V3; where: Where }): { name: string; fromScene: boolean } {
  const sceneName = meeting.where === 'from' ? null : nameAmong(known)(meeting.point);
  return sceneName === null ? { name: freshPointName(known, MEETING_POINT_NAMES), fromScene: false } : { name: sceneName, fromScene: true };
}

/** The ratio `t/(1−t)` in which the meeting divides the segment, or null when it has no exact form. */
export function divisionRatio(t: Rad): ExactOrApprox | null {
  const ratio = radDiv(t, radSub(RAD_ONE, t));
  return ratio === null ? null : { exact: ratio, tex: radToTex(ratio), approx: radToNumber(ratio) };
}

/** The length `|t|·|AB|` from the start to the meeting point, given the squared length of `AB`. */
export function meetingDistance(t: Rad, lengthSquared: Rad): RootValue {
  return rootValue(radMul(radSquare(t), lengthSquared));
}
