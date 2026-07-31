/**
 * Перевод щелчка по отрезку в определение точки — зеркало `onFace.ts`, только вдоль
 * одной прямой, а не по двум направлениям.
 *
 * Отрезком здесь считается и ребро многогранника, и любой проведённый отрезок, в том
 * числе идущий внутри фигуры: диагональ грани, диагональ куба, отрезок между двумя
 * вспомогательными точками. Если у отрезка включено продолжение, щёлкать можно и за
 * его концами — тогда получается точка на прямой с коэффициентом больше единицы.
 *
 * Готовые точки пересечения приходят снаружи уже посчитанными: их вычисление точное
 * и стоит дорого, поэтому считается один раз на изменение сцены, а не на каждый щелчок.
 *
 * Модуль намеренно не зависит ни от three.js, ни от React — только числа.
 */

import { decimalString, niceRatio, quarterString, ratioParts, type Vec } from './onFace';
import type { PointDef } from './types';

/** Кандидат-пересечение, лежащий на этой прямой: место и готовое определение. */
export interface SegmentCrossing {
  at: Vec;
  def: PointDef;
}

export interface SegmentHit {
  /** Идентификаторы концов отрезка. */
  a: string;
  b: string;
  from: Vec;
  to: Vec;
  /** Куда попал луч. */
  at: Vec;
  crossings?: readonly SegmentCrossing[];
}

export type SegmentSpot = { kind: 'existing'; id: string } | { kind: 'new'; def: PointDef };

export interface SegmentPlacement {
  spot: SegmentSpot;
  at: Vec;
}

export interface SegmentSnapOptions {
  snap: boolean;
}

/** Насколько близко к узлу нужно щёлкнуть, в долях длины отрезка. */
const NODE_TOLERANCE = 0.12;

/**
 * Допуск для точек пересечения — шире узлового. В пересечение целятся намеренно, а
 * попасть мышью в точку на прямой в пространстве трудно: промах в десятую долю длины
 * обычен. Если человек имел в виду не пересечение, он это увидит: призрак подписан.
 */
const CROSSING_TOLERANCE = 0.2;

/** Шаг привязки за пределами отрезка: половинки и четверти длины. */
const OUTSIDE_STEP = 1 / 4;

function sub(a: Vec, b: Vec): Vec {
  return [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
}

function dot(a: Vec, b: Vec): number {
  return a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
}

function dist(a: Vec, b: Vec): number {
  return Math.sqrt(dot(sub(a, b), sub(a, b)));
}

/** Точка прямой по доле: P = A + t·(B − A). */
function at(from: Vec, to: Vec, t: number): Vec {
  return [0, 1, 2].map((axis) => from[axis] + t * (to[axis] - from[axis])) as unknown as Vec;
}

function snapTo(value: number, step: number): number {
  const snapped = Math.round(value / step) * step;
  return Object.is(snapped, -0) ? 0 : snapped;
}

/**
 * Главная функция: щелчок по отрезку → точка.
 *
 * Каскад: конец → пересечение с другой прямой → середина → красивая доля.
 * Порядок именно такой, потому что каждый следующий шаг грубее предыдущего:
 * попав рядом с концом, человек имел в виду конец, а не «0,03 от начала».
 */
export function segmentClickToPlacement(
  hit: SegmentHit,
  options: SegmentSnapOptions,
): SegmentPlacement | null {
  const { a, b, from, to } = hit;
  const leg = sub(to, from);
  const lengthSq = dot(leg, leg);
  if (lengthSq < 1e-18) return null;

  const raw = dot(sub(hit.at, from), leg) / lengthSq;
  const length = Math.sqrt(lengthSq);
  const tolerance = NODE_TOLERANCE * length;

  if (!options.snap) {
    return { spot: { kind: 'new', def: onLine(a, b, decimalString(raw)) }, at: at(from, to, raw) };
  }

  // Концы отрезка.
  if (Math.abs(raw) * length <= tolerance) return { spot: { kind: 'existing', id: a }, at: from };
  if (Math.abs(raw - 1) * length <= tolerance) return { spot: { kind: 'existing', id: b }, at: to };

  // Пересечения с другими прямыми — раньше середины: точка пересечения диагоналей
  // грани и есть её середина, но назвать её пересечением честнее.
  const crossing = nearestCrossing(hit, CROSSING_TOLERANCE * length);
  if (crossing) return { spot: { kind: 'new', def: crossing.def }, at: crossing.at };

  // Середина.
  if (Math.abs(raw - 0.5) * length <= tolerance) {
    return { spot: { kind: 'new', def: { kind: 'midpoint', a, b } }, at: at(from, to, 0.5) };
  }

  // Внутри отрезка — школьное отношение, за его пределами — доля вдоль прямой.
  if (raw > 0 && raw < 1) {
    const t = niceRatio(raw);
    if (t === 0) return { spot: { kind: 'existing', id: a }, at: from };
    if (t === 1) return { spot: { kind: 'existing', id: b }, at: to };
    const { m, n } = ratioParts(t);
    return { spot: { kind: 'new', def: { kind: 'ratio', a, b, m, n } }, at: at(from, to, t) };
  }

  const t = snapTo(raw, OUTSIDE_STEP);
  return { spot: { kind: 'new', def: onLine(a, b, quarterString(t)) }, at: at(from, to, t) };
}

function onLine(a: string, b: string, t: string): PointDef {
  return { kind: 'on-line', a, b, t };
}

function nearestCrossing(hit: SegmentHit, tolerance: number): SegmentCrossing | null {
  let best: { crossing: SegmentCrossing; distance: number } | null = null;
  for (const crossing of hit.crossings ?? []) {
    const distance = dist(hit.at, crossing.at);
    if (distance > tolerance) continue;
    if (!best || distance < best.distance) best = { crossing, distance };
  }
  return best ? best.crossing : null;
}
