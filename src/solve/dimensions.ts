/** Возвращает выбранную величину в уже вычисленное безразмерное решение. */

import {
  dimensionalEquationTex,
  needsNormalization,
  hasLabel,
  scaleLabelTex,
  type DimensionPower,
  type MeasureScale,
} from '../math/dimension';
import type { CoordinateSymbols } from '../math/format';
import type { Solution, SolutionStep, TaskKind } from './types';

const RESULT_DIMENSION: Partial<Record<TaskKind, DimensionPower>> = {
  'distance-point-plane': 1,
  'distance-point-line': 1,
  'distance-skew-lines': 1,
  'segment-length': 1,
  'segment-plane-length': 1,
  'triangle-area': 2,
  'tetrahedron-volume': 3,
  'solid-volume': 3,
  'solid-surface-area': 2,
  section: 2,
};

const RESULT_NAME: Partial<Record<TaskKind, string>> = {
  'distance-point-plane': 'd',
  'distance-point-line': 'd',
  'distance-skew-lines': 'd',
  'triangle-area': 'S',
  'tetrahedron-volume': 'V',
  'solid-volume': 'V',
  'solid-surface-area': 'S',
  section: 'S',
};

/** Equation emitters choose variables before TeX is assembled; point names stay intact. */
export function coordinateSymbols(scale?: MeasureScale | null): CoordinateSymbols {
  return scale?.kind === 'symbol' ? ['X', 'Y', 'Z'] : ['x', 'y', 'z'];
}

/**
 * Решатели работают с безразмерными коэффициентами. Здесь это соглашение становится
 * явным для ученика, а итог получает правильную степень величины.
 *
 * Разница между масштабом и единицей измерения — только в нормировке. Для `a` числа
 * в решении получены делением на неизвестное, и этот переход показывается шагом.
 * Для «см» делить не на что: числа с самого начала настоящие, поэтому добавляется
 * ровно подпись у ответа, без шагов-пустышек.
 */
export function applyMeasureScale(
  solution: Solution,
  kind: TaskKind,
  scale: MeasureScale,
): Solution {
  if (!hasLabel(scale)) return solution;
  const power = RESULT_DIMENSION[kind] ?? 0;

  if (!needsNormalization(scale)) {
    // Уравнение плоскости — не длина: подписывать его единицей нечем и незачем.
    if (power === 0) return solution;
    return { ...solution, answerTex: dimensionalEquationTex(solution.answerTex, power, scale) };
  }

  const symbol = scale.kind === 'symbol' ? scale.symbol : 'a';
  const normalization: SolutionStep = {
    id: 'scale-normalization',
    title: 'Нормировка масштаба',
    lines: [solution.method && solution.method !== 'coordinate'
      ? `${symbol}>0,\\qquad \\ell_0=\\dfrac{\\ell}{${symbol}}`
      : `${symbol}>0,\\qquad X=\\dfrac{x}{${symbol}},\\quad Y=\\dfrac{y}{${symbol}},\\quad Z=\\dfrac{z}{${symbol}}`,
    ],
    note: solution.method && solution.method !== 'coordinate'
      ? `Все промежуточные длины ниже записаны в единицах ${symbol}: работаем с коэффициентами при общем положительном масштабе. В конце возвращаем нужную степень масштаба.`
      : `Все координаты и промежуточные длины ниже записаны в единицах ${symbol}. Геометрия считается по их точным безразмерным коэффициентам.`,
    /*
     * Нормировка говорит о координатах, которые перечисляет первый шаг решения, — его
     * чертёж и берётся. Итоговый набор сюда не годится: шагом номер один он показал бы
     * классу ответ. Своих точек этот слой не знает и знать не должен: размерность —
     * надстройка над готовым решением.
     */
    cues: solution.steps[0]?.cues ?? [],
  };

  if (kind === 'plane-equation') {
    return {
      ...solution,
      steps: [normalization, ...solution.steps],
      answerTex: `${solution.answerTex},\\quad X=\\dfrac{x}{${symbol}},\\ Y=\\dfrac{y}{${symbol}},\\ Z=\\dfrac{z}{${symbol}}`,
    };
  }

  if (power === 0) {
    return { ...solution, steps: [normalization, ...solution.steps] };
  }

  const answerTex = dimensionalEquationTex(solution.answerTex, power, scale);
  // A kind without a fixed name of its own — a segment `AB` — names the answer by its left side.
  const bare = RESULT_NAME[kind] ?? (solution.answerTex.split('=')[0].trim() || 'q');
  const name = /[_{}\\]/.test(bare) ? `{${bare}}` : bare;
  const restore: SolutionStep = {
    id: 'scale-restore',
    title: 'Возвращаем масштаб',
    lines: [
      `${name}=${name}_0\\,${scaleLabelTex(scale, power)}`,
      answerTex,
    ],
    note: power === 1
      ? 'Все линейные размеры растут вместе с масштабом.'
      : power === 2
        ? 'Площадь растёт как квадрат линейного масштаба.'
        : 'Объём растёт как куб линейного масштаба.',
    cues: solution.cues,
  };

  return {
    ...solution,
    steps: [normalization, ...solution.steps, restore],
    answerTex,
  };
}
