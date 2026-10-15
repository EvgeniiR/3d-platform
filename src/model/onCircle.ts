import { tr } from '../i18n/messages';
/** Exact points on face circles, with numeric clicks converted to relative charts. */
import { footOnLine } from '../geometry/section';
import { RAD_ONE, radDiv, radIsZero, type Rad } from '../math/rad';
import { RAT_ONE, rat, ratAdd, ratDiv, ratMul, ratSub } from '../math/rational';
import { type V3, vAdd, vApprox, vCross, vLen, vScale, vScaleRat, vSub } from '../math/vec3';
import { faceCircumcircle, faceIncircle } from './faceCircles';
import { decimalString, quarterString, type Vec } from './onFace';
import { parseRationalPart } from './definitions';
import type { PointDef, SceneCircle } from './types';

export type CirclePointDef = Extract<PointDef, { kind: 'on-circle' }>;
export interface CirclePointFrame {
  center: V3;
  /** Equal-length orthogonal radius vectors; neither requires extracting the radius. */
  first: V3;
  second: V3;
  normal: V3;
  radiusSq: Rad;
}

export function circlePointFrame(circle: SceneCircle, corners: readonly V3[]): CirclePointFrame | string {
  const outcome = circle.kind === 'face-incircle' ? faceIncircle(corners) : faceCircumcircle(corners);
  if (!outcome.ok) return outcome.reason;
  const { center, radiusSq } = outcome.circle;
  const normal = vCross(vSub(corners[1], corners[0]), vSub(corners[2], corners[0]));
  const length = vLen(normal);
  const inverse = length && !radIsZero(length) ? radDiv(RAD_ONE, length) : null;
  if (!inverse) return tr('Направление плоскости окружности не выражается точно');
  // A circumcircle already has an exact point. The incircle supplies one by tangency.
  const seed = circle.kind === 'face-circumcircle' ? corners[0] : footOnLine(center, corners[0], corners[1]);
  if (!seed) return tr('Точка касания окружности не выражается точно');
  const first = vSub(seed, center);
  return { center, first, second: vCross(vScale(normal, inverse), first), normal, radiusSq };
}

export function pointOnCircle(frame: CirclePointFrame, def: CirclePointDef): V3 | string {
  const parsed = parseRationalPart(def.u);
  if (!parsed.ok) return parsed.error;
  const u = parsed.value;
  const square = ratMul(u, u);
  const denominator = ratAdd(RAT_ONE, square);
  const x = ratDiv(def.chart === 'negative' ? ratSub(square, RAT_ONE) : ratSub(RAT_ONE, square), denominator);
  const y = ratDiv(ratMul(rat(2n), u), denominator);
  return vAdd(frame.center, vAdd(vScaleRat(frame.first, x), vScaleRat(frame.second, y)));
}

/** The bounded half-chart avoids a singular parameter at the opposite radius. */
export function circleClickToPointDef(
  circleId: string,
  frame: CirclePointFrame,
  target: Vec,
  options: { snap?: boolean } = {},
): CirclePointDef | null {
  const center = vApprox(frame.center);
  const first = vApprox(frame.first);
  const second = vApprox(frame.second);
  const offset = target.map((value, index) => value - center[index]);
  const dot = (direction: Vec) => offset.reduce((sum, value, index) => sum + value * direction[index], 0);
  const x = dot(first);
  const y = dot(second);
  const length = Math.hypot(x, y);
  if (!Number.isFinite(length) || length === 0) return null;
  const negative = x < 0;
  const u = y / (length + Math.abs(x));
  return {
    kind: 'on-circle',
    circleId,
    chart: negative ? 'negative' : 'positive',
    u: options.snap === false ? decimalString(u) : quarterString(Math.round(u * 4) / 4),
  };
}
