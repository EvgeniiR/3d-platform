import { tr } from '../i18n/messages';
/** Exact points on circles, with numeric clicks converted to relative charts. */
import { footOnLine } from '../geometry/section';
import { RAD_ONE, radDiv, radSqrt, type Rad } from '../math/rad';
import { RAT_ONE, rat, ratAdd, ratDiv, ratMul, ratSub } from '../math/rational';
import { type V3, vAdd, vApprox, vCross, vIsZero, vLenSq, vScale, vScaleRat, vSub, v3int } from '../math/vec3';
import {
  circleGeometry,
  circleGeometryLookup,
  resolvedCirclePositions,
  type CircleGeometry,
  type CircleLookup,
  type PositionLookup,
} from './circles';
import { decimalString, quarterString, type Vec } from './onFace';
import { parseRationalPart } from './definitions';
import type { CircleDefinition, PointDef, ResolvedScene, Scene } from './types';

export type CirclePointDef = Extract<PointDef, { kind: 'on-circle' }>;
export interface CirclePointFrame {
  center: V3;
  /** Equal-length orthogonal radius vectors; neither requires extracting the radius. */
  first: V3;
  second: V3;
  normal: V3;
  radiusSq: Rad;
}

export function circleFrameLookup(
  scene: Scene,
  positionOf: PositionLookup,
  geometryOf: CircleLookup = circleGeometryLookup(scene, positionOf),
) {
  return (id: string): CirclePointFrame | string => {
    const geometry = geometryOf(id);
    if (typeof geometry === 'string') return geometry;
    try {
      const circle = scene.circles.find((candidate) => candidate.id === id);
      if (!circle || circle.kind === 'center-radius') return frameFromGeometry(geometry);

      const corner = positionOf(circle.refs[0]);
      if (typeof corner === 'string') return corner;
      const next = positionOf(circle.refs[1]);
      if (typeof next === 'string') return next;
      return frameFromCorners(geometry, circle.kind, corner, next);
    } catch {
      return tr('Точку на окружности нельзя построить точно');
    }
  };
}

export function resolvedCircleFrame(scene: Scene, resolved: ResolvedScene, id: string): CirclePointFrame | string {
  return circleFrameLookup(scene, resolvedCirclePositions(resolved))(id);
}

export function circlePointFrame(
  circle: Exclude<CircleDefinition, { kind: 'center-radius' }> & { id?: string },
  corners: readonly V3[],
): CirclePointFrame | string {
  const geometry = circleGeometry(circle, corners);
  return typeof geometry === 'string' ? geometry : frameFromCorners(geometry, circle.kind, corners[0], corners[1]);
}

function frameFromCorners(geometry: CircleGeometry, kind: CircleDefinition['kind'], a: V3, b: V3): CirclePointFrame | string {
  const seed = kind === 'face-incircle' ? footOnLine(geometry.center, a, b) : a;
  return seed ? frameFromGeometry(geometry, vSub(seed, geometry.center)) : tr('Точка касания окружности не выражается точно');
}

function frameFromGeometry(geometry: CircleGeometry, first?: V3): CirclePointFrame | string {
  const { center, normal, radiusSq } = geometry;
  const length = radSqrt(vLenSq(normal));
  const inverse = length && radDiv(RAD_ONE, length);
  if (!inverse) return tr('Направление плоскости окружности не выражается точно');
  if (!first) {
    const axes = [v3int(1, 0, 0), v3int(0, 1, 0), v3int(0, 0, 1)];
    for (const axis of axes) {
      const along = vCross(normal, axis);
      if (vIsZero(along)) continue;
      const factorSq = radDiv(radiusSq, vLenSq(along));
      const factor = factorSq && radSqrt(factorSq);
      if (!factor) continue;
      first = vScale(along, factor);
      break;
    }
    if (!first) return tr('Точку на окружности нельзя построить точно');
  }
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
