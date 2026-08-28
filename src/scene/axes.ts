/**
 * Насколько далеко тянется каждая полуось координат.
 *
 * Длина осей — не оформление, а часть чертежа: по ним читают, где начало координат и куда
 * растут x, y, z. Поэтому у неё два условия сразу, и они тянут в разные стороны. Ось должна
 * выходить **за** фигуру, иначе её конец со стрелкой прячется внутри тела и подпись садится
 * на рёбра. И она должна оставаться **в кадре** «вписать», иначе стрелка с буквой уезжают за
 * край холста — так и было, пока длина была постоянной: у куба подписи x и z стояли за
 * границей, а у шара радиуса 3 оси шли от −1 до +5, обрываясь внутри тела.
 *
 * Модуль намеренно не зависит от three.js — только числа, поэтому правило проверяется
 * перебором фигур, а не разглядыванием сцены.
 */

export interface AxisFrame {
  /** Коробка фигуры вместе с телами и началом координат: минимум и максимум по осям. */
  min: [number, number, number];
  max: [number, number, number];
  /** Середина кадра «вписать» и его радиус — тот самый шар, в который целится камера. */
  centre: [number, number, number];
  radius: number;
  /** Экранная единица сцены: от неё считаются выносы под стрелку и букву. */
  unit: number;
}

/** Числовая коробка без привязки к three.js: минимум и максимум по трём осям. */
export interface Box3Like {
  min: [number, number, number];
  max: [number, number, number];
}

/**
 * Коробка фигуры, готовая и для камеры, и для осей: всегда включает начало координат и
 * никогда не бывает пустой.
 *
 * У фигуры без точек и тел — обычное состояние «Наброска» и результат «Пустой сцены» в
 * шаблонах, а не редкий край случая — своей коробки нет. Раньше в этом случае у камеры и у осей были
 * два разных запасных варианта: несимметричная коробка со сдвинутым от начала координат
 * центром для камеры (значит, орбита вращалась не вокруг нуля) и схлопнутая в точку
 * коробка для осей (значит, их длина вырождалась в одну клетку). Здесь один вариант на
 * оба места — коробка, симметричная вокруг начала координат: тогда центр совпадает с
 * origin, а оси получают длину так же, как для любой другой фигуры.
 */
export function resolveFigureBox(gathered: Box3Like | null): Box3Like {
  const base = gathered ?? { min: [-2, -2, -2], max: [2, 2, 2] };
  return {
    min: [Math.min(base.min[0], 0), Math.min(base.min[1], 0), Math.min(base.min[2], 0)],
    max: [Math.max(base.max[0], 0), Math.max(base.max[1], 0), Math.max(base.max[2], 0)],
  };
}

/** Длина оси — с точностью до четверти единицы: иначе оси пересобирались бы на каждом кадре. */
export function quantizeAxis(value: number): number {
  return Math.max(Math.round(value * 4) / 4, 0.25);
}

/**
 * Докуда ось может протянуться в эту сторону, чтобы стрелка с буквой остались в кадре.
 *
 * Кадр «вписать» — шар радиуса `radius · 1.25` вокруг середины сцены. Пересекаем его с лучом
 * оси и оставляем место самой букве.
 */
export function axisReach(frame: AxisFrame, dir: readonly [number, number, number], labelGap: number): number {
  const limit = Math.max(frame.radius, 1) * 1.25 - labelGap;
  const along = frame.centre[0] * dir[0] + frame.centre[1] * dir[1] + frame.centre[2] * dir[2];
  const centreLengthSq = frame.centre[0] ** 2 + frame.centre[1] ** 2 + frame.centre[2] ** 2;
  const perpendicular = Math.max(centreLengthSq - along * along, 0);
  const half = Math.sqrt(Math.max(limit * limit - perpendicular, 0));
  return Math.max(along + half - labelGap, frame.unit * 0.3);
}

/** Обе половины одной оси: вперёд по направлению и назад против него. */
export function axisSpan(frame: AxisFrame, axis: 0 | 1 | 2): { forward: number; backward: number } {
  const dir: [number, number, number] = [0, 0, 0];
  dir[axis] = 1;
  const back: [number, number, number] = [0, 0, 0];
  back[axis] = -1;
  const gap = frame.unit * 0.16;
  const labelGap = frame.unit * 0.1;

  const outward = Math.max(frame.max[axis], 0) + gap;
  // Отрицательная половина не короче четверти положительной: иначе у фигуры, целиком
  // лежащей в первом октанте, оси выглядят как две палки из угла, а не как система координат.
  const inward = Math.max(-Math.min(frame.min[axis], 0) + gap, outward * 0.22);
  return {
    forward: quantizeAxis(Math.min(outward, axisReach(frame, dir, labelGap))),
    backward: quantizeAxis(Math.min(inward, axisReach(frame, back, labelGap))),
  };
}
