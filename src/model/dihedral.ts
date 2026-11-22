import { tr } from '../i18n/messages';
import { footOnLine } from '../geometry/section';
import { rat } from '../math/rational';
import { vAdd, vIsZero, vParallel, vScaleRat, vSub, type V3 } from '../math/vec3';

/** The oriented perpendicular in the half-plane fixed by the edge and a point off it. */
export function dihedralDirection(a: V3, b: V3, vertex: V3, witness: V3): V3 | string {
  const edge = vSub(b, a);
  if (vIsZero(edge)) return tr('Концы ребра совпадают: прямая не задана.');
  if (!vParallel(edge, vSub(vertex, a))) return tr('Вершина линейного угла должна лежать на прямой ребра.');
  if (vParallel(edge, vSub(witness, a))) return tr('Укажите точку полуплоскости вне прямой ребра.');
  const foot = footOnLine(witness, a, b);
  return foot ? vSub(witness, foot) : tr('Перпендикуляр к ребру не удалось выразить точно.');
}

export function dihedralTip(vertex: V3, direction: V3, divisor: number): V3 {
  return vAdd(vertex, vScaleRat(direction, rat(1n, BigInt(divisor))));
}
