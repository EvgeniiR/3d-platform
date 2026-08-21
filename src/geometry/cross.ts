/**
 * Пересечения прямых друг с другом и с плоскостями — точно, без epsilon.
 *
 * Две прямые в пространстве почти никогда не пересекаются: они либо скрещиваются,
 * либо параллельны. Отличить настоящее пересечение от «почти» — как раз то, ради чего
 * заведена точная арифметика: решаем систему, получаем ближайшие точки на обеих прямых
 * и сравниваем их **точным** равенством. Совпали — пересечение есть, и оно ровно там.
 *
 * Деление в точных числах выразимо не всегда (`radDiv` отдаёт null, когда в знаменателе
 * больше четырёх независимых радикалов), поэтому неудача разделена на причины: молчать
 * о ней нельзя, иначе учитель решит, что прямые не пересекаются, хотя площадка просто
 * не смогла.
 */

import { radDiv, radIsZero, radMul, radSub } from '../math/rad';
import { type V3, vAdd, vCross, vDot, vEq, vIsZero, vScale, vSub } from '../math/vec3';
import type { Plane } from './section';

export type CrossFailure = 'parallel' | 'skew' | 'inexpressible';

export type CrossOutcome = { ok: true; at: V3 } | { ok: false; why: CrossFailure };

/**
 * Точка пересечения прямых (p1, d1) и (p2, d2).
 *
 * Система та же, что у общего перпендикуляра скрещивающихся прямых: минимизируем
 * расстояние между точками прямых. Если прямые пересекаются, минимум равен нулю,
 * и обе точки совпадают — это и проверяем.
 */
export function crossLines(p1: V3, d1: V3, p2: V3, d2: V3): CrossOutcome {
  if (vIsZero(d1) || vIsZero(d2)) return { ok: false, why: 'parallel' };
  if (vIsZero(vCross(d1, d2))) return { ok: false, why: 'parallel' };

  const w = vSub(p1, p2);
  const a = vDot(d1, d1);
  const b = vDot(d1, d2);
  const c = vDot(d2, d2);
  const d = vDot(d1, w);
  const e = vDot(d2, w);

  const denominator = radSub(radMul(a, c), radMul(b, b));
  if (radIsZero(denominator)) return { ok: false, why: 'parallel' };

  const t = radDiv(radSub(radMul(b, e), radMul(c, d)), denominator);
  const s = radDiv(radSub(radMul(a, e), radMul(b, d)), denominator);
  if (t === null || s === null) return { ok: false, why: 'inexpressible' };

  const onFirst = vAdd(p1, vScale(d1, t));
  const onSecond = vAdd(p2, vScale(d2, s));
  // Точки совпали ⇔ прямые пересекаются. Сравнение точное: приведённая разность
  // равна нулю тогда и только тогда, когда в ней не осталось слагаемых.
  return vEq(onFirst, onSecond) ? { ok: true, at: onFirst } : { ok: false, why: 'skew' };
}

/**
 * Точка пересечения прямой (p, d) с плоскостью.
 * Прямая, лежащая в плоскости, считается непересекающей: точка не определена однозначно.
 */
export function crossPlane(p: V3, d: V3, plane: Plane): CrossOutcome {
  if (vIsZero(d)) return { ok: false, why: 'parallel' };

  const denominator = vDot(plane.normal, d);
  if (radIsZero(denominator)) return { ok: false, why: 'parallel' };

  const t = radDiv(vDot(plane.normal, vSub(plane.point, p)), denominator);
  if (t === null) return { ok: false, why: 'inexpressible' };
  return { ok: true, at: vAdd(p, vScale(d, t)) };
}

/** Почему пересечение не получилось — словами, для сообщения об ошибке. */
export function crossFailureText(why: CrossFailure): string {
  switch (why) {
    case 'parallel':
      return 'прямые параллельны или совпадают';
    case 'skew':
      return 'прямые скрещиваются и не пересекаются';
    default:
      return 'точку пересечения не удалось выразить точно';
  }
}
