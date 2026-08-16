/**
 * Circles on the drawings.
 *
 * The exact model keeps a circle as centre, plane and squared radius. Drawing it is a
 * numeric matter, and it takes two shapes:
 *
 * - in space and on the net it stays a circle, because unfolding a face is an isometry;
 * - on the orthographic drawing it becomes an ellipse, because a parallel projection
 *   keeps ratios along a direction but not between directions.
 *
 * The ellipse is not an approximation of the circle: a parallel projection of a circle
 * is exactly an ellipse, and its axes follow from two conjugate semi-diameters — the
 * images of two perpendicular radii — by Rytz's construction.
 *
 * The module knows about neither three.js nor React, only numbers.
 */

import { add, cross, EPS, scale, sub, unit, type Pt2, type Vec } from './vec';

/** Два орта плоскости окружности. Какие именно — неважно: окружность симметрична. */
export function circleFrame(normal: Vec): { u: Vec; w: Vec } | null {
  const n = unit(normal);
  if (!n) return null;
  // Опорный вектор берётся заведомо не вдоль нормали, иначе произведение нулевое.
  const aside: Vec = Math.abs(n[0]) < 0.9 ? [1, 0, 0] : [0, 1, 0];
  const u = unit(cross(n, aside));
  if (!u) return null;
  return { u, w: cross(n, u) };
}

/**
 * Замкнутая ломаная по окружности. Число звеньев постоянно: на экране окружность
 * занимает от силы несколько сотен пикселей, 96 звеньев от гладкой дуги не отличить,
 * а считать их от масштаба значило бы пересобирать линию на каждый поворот камеры.
 */
export function circlePath(center: Vec, normal: Vec, radius: number, segments = 96): Vec[] {
  const frame = circleFrame(normal);
  if (!frame || radius <= 0) return [];
  const points: Vec[] = [];
  for (let index = 0; index < segments; index += 1) {
    const angle = (2 * Math.PI * index) / segments;
    points.push(add(
      center,
      add(scale(frame.u, radius * Math.cos(angle)), scale(frame.w, radius * Math.sin(angle))),
    ));
  }
  return points;
}

/**
 * Середина дуги между двумя точками окружности.
 *
 * Пробовать середину хорды нельзя: она лежит внутри окружности, а значит — внутри
 * тела, на поверхности которого окружность нарисована, и любой её кусок оказался бы
 * «закрытым». Точка на самой окружности попадает на поверхность, где правило видимости
 * и различает ближнюю сторону от дальней.
 */
export function arcMidpoint(center: Vec, radius: number, from: Vec, to: Vec): Vec {
  const chord: Vec = [(from[0] + to[0]) / 2, (from[1] + to[1]) / 2, (from[2] + to[2]) / 2];
  const outward = unit(sub(chord, center));
  return outward ? add(center, scale(outward, radius)) : chord;
}

/** Ломаная как пары соседних точек — в таком виде её принимают толстые линии сцены. */
export function pathSpans(path: readonly Vec[]): [Vec, Vec][] {
  const spans: [Vec, Vec][] = [];
  for (let index = 0; index < path.length; index += 1) {
    spans.push([path[index], path[(index + 1) % path.length]]);
  }
  return spans;
}

export interface Ellipse {
  center: Pt2;
  /** Большая и малая полуоси. */
  rx: number;
  ry: number;
  /** Поворот большой оси в радианах от оси x чертежа. */
  angle: number;
}

/**
 * Эллипс по двум сопряжённым полудиаметрам.
 *
 * Точка эллипса — c + f₁·cos t + f₂·sin t. Главные оси стоят там, где производная
 * квадрата радиуса обращается в нуль: t₀ = ½·arctg(2·f₁·f₂ / (|f₁|² − |f₂|²)),
 * а второй полуоси достаётся t₀ + 90°.
 */
export function ellipseFromConjugate(center: Pt2, f1: Pt2, f2: Pt2): Ellipse | null {
  const at = (t: number): Pt2 => [
    f1[0] * Math.cos(t) + f2[0] * Math.sin(t),
    f1[1] * Math.cos(t) + f2[1] * Math.sin(t),
  ];
  const dotted = f1[0] * f2[0] + f1[1] * f2[1];
  const difference = (f1[0] * f1[0] + f1[1] * f1[1]) - (f2[0] * f2[0] + f2[1] * f2[1]);
  if (Math.abs(dotted) < EPS && Math.abs(difference) < EPS) {
    // Проекция осталась окружностью: любая пара перпендикулярных радиусов и есть оси.
    const radius = Math.hypot(f1[0], f1[1]);
    return radius < EPS ? null : { center, rx: radius, ry: radius, angle: 0 };
  }

  const t0 = 0.5 * Math.atan2(2 * dotted, difference);
  const first = at(t0);
  const second = at(t0 + Math.PI / 2);
  const firstLength = Math.hypot(first[0], first[1]);
  const secondLength = Math.hypot(second[0], second[1]);
  if (Math.max(firstLength, secondLength) < EPS) return null;

  const major = firstLength >= secondLength ? first : second;
  return {
    center,
    rx: Math.max(firstLength, secondLength),
    ry: Math.min(firstLength, secondLength),
    angle: Math.atan2(major[1], major[0]),
  };
}

/**
 * Окружность, увиденная плоским чертежом. `flatten` — это то, как чертёж переводит
 * место в свои координаты; от него требуется лишь быть аффинным, а и параллельная
 * проекция, и раскладка развёртки такие.
 */
export function projectedCircle(
  center: Vec,
  normal: Vec,
  radius: number,
  flatten: (at: Vec) => Pt2,
): Ellipse | null {
  const frame = circleFrame(normal);
  if (!frame || radius <= 0) return null;
  const middle = flatten(center);
  const along = flatten(add(center, scale(frame.u, radius)));
  const across = flatten(add(center, scale(frame.w, radius)));
  return ellipseFromConjugate(
    middle,
    [along[0] - middle[0], along[1] - middle[1]],
    [across[0] - middle[0], across[1] - middle[1]],
  );
}
