import type { Plane } from '../geometry/section';
import { tr } from '../i18n/messages';
import { parseExact } from '../math/parse';
import { radAdd, radDiv, radFromInt, radIsZero, radMul, radNeg, radSign, radSqrt, radSub, type Rad } from '../math/rad';
import { vAdd, vCross, vDot, vIsZero, vLenSq, vParallel, vScale, vSub, V3_ZERO, type V3 } from '../math/vec3';
import type { OffsetLength } from './types';

const positiveLength = () => tr('Длина должна быть положительной');
type PointLookup = (id: string) => { position: V3 } | { error: string };

/** Work with squared distances so an unnecessary intermediate square root cannot rule out an exact construction. */
export function squaredLength(length: OffsetLength, point: PointLookup, zeroReason = positiveLength()): Rad | string {
  if (length.kind === 'expr') {
    const value = parseExact(length.value);
    return radSign(value) > 0 ? radMul(value, value) : zeroReason;
  }
  const from = point(length.from);
  if ('error' in from) return from.error;
  const to = point(length.to);
  if ('error' in to) return to.error;
  const square = vLenSq(vSub(to.position, from.position));
  return radIsZero(square) ? zeroReason : square;
}

export function rayLengthPosition(a: V3, b: V3, length: OffsetLength, point: PointLookup): V3 | string {
  const direction = vSub(b, a);
  const square = vLenSq(direction);
  if (radIsZero(square)) return tr('Точки луча совпадают: направление не определено');

  let lengthSq: Rad;
  if (length.kind === 'expr') {
    const value = parseExact(length.value);
    const sign = radSign(value);
    if (sign < 0) return tr('Длина не может быть отрицательной');
    if (sign === 0) return a;
    // Preserve an entered exact value even when the square-root routine cannot reconstruct it from its square.
    const norm = radSqrt(square);
    const share = norm === null ? null : radDiv(value, norm);
    if (share !== null) return vAdd(a, vScale(direction, share));
    lengthSq = radMul(value, value);
  } else {
    const from = point(length.from);
    if ('error' in from) return from.error;
    const to = point(length.to);
    if ('error' in to) return to.error;
    const source = vSub(to.position, from.position);
    lengthSq = vLenSq(source);
    if (radIsZero(lengthSq)) return a;
    if (vParallel(direction, source)) {
      // Parallel vectors supply the scale from a component. The source length is undirected.
      const axis = !radIsZero(direction.x) ? 'x' : !radIsZero(direction.y) ? 'y' : 'z';
      const share = radDiv(source[axis], direction[axis]);
      if (share !== null) return vAdd(a, vScale(direction, radSign(share) > 0 ? share : radNeg(share)));
    }
  }
  const quotient = radDiv(lengthSq, square);
  const share = quotient === null ? null : radSqrt(quotient);
  return share === null ? tr('Положение точки на луче не выражается точно') : vAdd(a, vScale(direction, share));
}

/** The face's oriented area vector keeps its direction under cyclic shifts and negates under reversal. */
export function triangleFacePlane(refs: readonly string[], point: PointLookup): Plane | string {
  const positions: V3[] = [];
  for (const ref of refs) {
    const found = point(ref);
    if ('error' in found) return found.error;
    positions.push(found.position);
  }
  const [first, ...rest] = positions;
  const offsets = rest.map((position) => vSub(position, first));
  let normal = V3_ZERO;
  for (let i = 1; i < offsets.length; i += 1) {
    normal = vAdd(normal, vCross(offsets[i - 1], offsets[i]));
  }
  if (vIsZero(normal)) return tr('Обход грани не задаёт ориентированную плоскость');
  if (offsets.some((offset) => !radIsZero(vDot(offset, normal)))) {
    return tr('Точки выбранной грани не лежат в одной плоскости');
  }
  return { point: first, normal };
}

/** Two exact intersections of the distance circles, ordered by the direction normal × AB. */
export function triangleVerticesByLengths(a: V3, b: V3, plane: Plane, fromASq: Rad, fromBSq: Rad): readonly [V3, V3] | string {
  if (!radIsZero(vDot(plane.normal, vSub(a, plane.point))) || !radIsZero(vDot(plane.normal, vSub(b, plane.point)))) {
    return tr('Обе точки основания должны лежать в выбранной плоскости');
  }
  const base = vSub(b, a);
  const baseSq = vLenSq(base);
  if (radIsZero(baseSq)) {
    return radIsZero(radSub(fromASq, fromBSq))
      ? tr('Окружности совпадают: третья вершина не определяется однозначно')
      : tr('У окружностей с одним центром и разными радиусами нет общих точек');
  }

  // The foot of C on the base is A + n/(2·|AB|²)·AB; subtract its squared distance from A from AC².
  const numerator = radSub(radAdd(baseSq, fromASq), fromBSq);
  const fourBaseSq = radMul(radFromInt(4), baseSq);
  const discriminant = radSub(radMul(fromASq, fourBaseSq), radMul(numerator, numerator));
  const sign = radSign(discriminant);
  if (sign < 0) return tr('Окружности не пересекаются: из этих длин нельзя построить треугольник');
  if (sign === 0) return tr('Окружности касаются: три точки лежат на одной прямой');

  const perpendicular = vCross(plane.normal, base);
  const along = radDiv(numerator, radMul(radFromInt(2), baseSq));
  const heightSq = radDiv(discriminant, radMul(fourBaseSq, vLenSq(perpendicular)));
  const height = heightSq === null ? null : radSqrt(heightSq);
  if (along === null || height === null) return tr('Третья вершина не выражается точно');
  const foot = vAdd(a, vScale(base, along));
  const offset = vScale(perpendicular, height);
  return [vAdd(foot, offset), vSub(foot, offset)];
}
