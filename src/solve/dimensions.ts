/** Возвращает размерность глобального масштаба в уже вычисленное нормированное решение. */

import {
  dimensionalEquationTex,
  type DimensionPower,
  type PositiveScale,
  unitTex,
} from '../math/dimension';
import type { Solution, SolutionStep, TaskKind } from './types';

const RESULT_DIMENSION: Partial<Record<TaskKind, DimensionPower>> = {
  'distance-point-plane': 1,
  'distance-point-line': 1,
  'distance-skew-lines': 1,
  'triangle-area': 2,
  'tetrahedron-volume': 3,
  section: 2,
};

const RESULT_NAME: Partial<Record<TaskKind, string>> = {
  'distance-point-plane': 'd',
  'distance-point-line': 'd',
  'distance-skew-lines': 'd',
  'triangle-area': 'S',
  'tetrahedron-volume': 'V',
  section: 'S',
};

function normalizedVariables(tex: string): string {
  return tex.replace(/\bx\b/g, 'X').replace(/\by\b/g, 'Y').replace(/\bz\b/g, 'Z');
}

/**
 * Решатели работают с коэффициентами в единицах `a`. Здесь это соглашение становится
 * явным для ученика, а итог получает правильную степень масштаба.
 */
export function applyPositiveScale(
  solution: Solution,
  kind: TaskKind,
  scale: PositiveScale,
): Solution {
  const normalization: SolutionStep = {
    id: 'scale-normalization',
    title: 'Нормировка масштаба',
    lines: [
      `${scale.symbol}>0,\\qquad X=\\dfrac{x}{${scale.symbol}},\\quad Y=\\dfrac{y}{${scale.symbol}},\\quad Z=\\dfrac{z}{${scale.symbol}}`,
    ],
    note: `Все координаты и промежуточные длины ниже записаны в единицах ${scale.symbol}. Геометрия считается по их точным безразмерным коэффициентам.`,
    cues: [],
  };

  if (kind === 'plane-equation') {
    const steps = solution.steps.map((step) => ({
      ...step,
      lines: step.lines.map(normalizedVariables),
    }));
    return {
      ...solution,
      steps: [normalization, ...steps],
      answerTex: `${normalizedVariables(solution.answerTex)},\\quad X=\\dfrac{x}{${scale.symbol}},\\ Y=\\dfrac{y}{${scale.symbol}},\\ Z=\\dfrac{z}{${scale.symbol}}`,
    };
  }

  const power = RESULT_DIMENSION[kind] ?? 0;
  if (power === 0) {
    return { ...solution, steps: [normalization, ...solution.steps] };
  }

  const answerTex = dimensionalEquationTex(solution.answerTex, power, scale);
  const name = RESULT_NAME[kind] ?? 'q';
  const restore: SolutionStep = {
    id: 'scale-restore',
    title: 'Возвращаем масштаб',
    lines: [
      `${name}=${name}_0\\,${unitTex(power, scale)}`,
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
