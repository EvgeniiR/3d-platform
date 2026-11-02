import { vLenSq, vSub } from '../math/vec3';
import { segmentLength } from '../model/measures';
import { tr } from '../i18n/messages';
/** Puts the chosen quantity into an already computed dimensionless solution. */

import {
  dimensionalEquationTex,
  needsNormalization,
  hasLabel,
  scaleLabelTex,
  type DimensionPower,
  type MeasureScale,
} from '../math/dimension';
import { plainName, rootValue, radIsReadable, type CoordinateSymbols } from '../math/format';
import { stepDefinedLabels } from './solutionLabels';
import { isPerpendicularTaskKind, type Cue, type Solution, type SolutionStep, type TaskKind } from './types';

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

/**
 * Whether the answer to a question of this kind changes when the whole figure is scaled.
 *
 * A length, an area and a volume do. An angle, a ratio of lengths and a statement of position or
 * construction do not. A plane equation has no dimension to label (see `applyMeasureScale`), but its
 * constant term scales with the figure all the same, so it is not in the second group.
 */
export function answerFollowsScale(kind: TaskKind): boolean {
  return (RESULT_DIMENSION[kind] ?? 0) > 0 || kind === 'plane-equation';
}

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

/** Normalization precedes every construction, including those inside the first proof paragraph. */
function normalizationContext(solution: Solution): Cue[] {
  const introduced = new Set(solution.steps.flatMap(stepDefinedLabels).map(plainName));
  if (!introduced.size) return solution.steps[0]?.cues ?? [];
  const context = new Map<string, Cue>();
  for (const cue of [...solution.steps.flatMap((step) => step.cues), ...solution.cues]) {
    if (cue.kind === 'body') context.set(`body:${cue.id}`, cue);
    else if (cue.kind === 'point' && cue.label) {
      const name = plainName(cue.label);
      if (!introduced.has(name) && !context.has(`point:${name}`)) context.set(`point:${name}`, cue);
    }
  }
  if (!context.size) throw new Error('Scale normalization requires source point or body cues before proof constructions');
  return [...context.values()];
}

/**
 * The solvers work with dimensionless coefficients. Here that convention is made explicit
 * for the student, and the result gets the correct power of the quantity.
 *
 * The difference between a scale and a unit of measurement is only in the normalisation. For
 * `a` the numbers in the solution were obtained by dividing by the unknown, and this transition
 * is shown as a step. For “cm” there is nothing to divide by: the numbers are real from the
 * start, so exactly a label is added to the answer, with no filler steps.
 */
export function applyMeasureScale(solution: Solution, kind: TaskKind, scale: MeasureScale): Solution {
  const formatCues = (cues: Cue[]): Cue[] => {
    let changed = false;
    const formatted = cues.map((cue): Cue => {
      if ((cue.kind !== 'segment' && cue.kind !== 'vector') || !cue.measurementName) return cue;
      const exact = rootValue(vLenSq(vSub(cue.to, cue.from))).exact;
      const value = exact && radIsReadable(exact) ? segmentLength(cue.from, cue.to, scale, 'exact') : null;
      const label = value ? `${cue.measurementName} = ${value}` : cue.measurementName;
      const labelKind = value ? ('measurement' as const) : undefined;
      if (cue.label === label && cue.labelKind === labelKind) return cue;
      changed = true;
      return { ...cue, label, labelKind };
    });
    return changed ? formatted : cues;
  };
  const cues = formatCues(solution.cues);
  const steps = solution.steps.map((step) => {
    const cues = formatCues(step.cues);
    return cues === step.cues ? step : { ...step, cues };
  });
  if (cues !== solution.cues || steps.some((step, at) => step !== solution.steps[at])) solution = { ...solution, cues, steps };
  // Perpendicularity proofs and volume ratios contain no scale-dependent quantity.
  if (
    !hasLabel(scale) ||
    isPerpendicularTaskKind(kind) ||
    kind === 'volume-ratio' ||
    (solution.coordinateFrame === 'affine' && !answerFollowsScale(kind))
  )
    return solution;
  const power = RESULT_DIMENSION[kind] ?? 0;
  const unscaledAnswer = solution.answerDefinitions?.unscaledAnswerTex ?? solution.answerTex;
  const answerDefinitions =
    solution.answerDefinitions && power > 0
      ? { answerDefinitions: { ...solution.answerDefinitions, scale: { measure: { ...scale }, power } } }
      : {};

  if (!needsNormalization(scale)) {
    // A plane equation is not a length: there is nothing to label it with a unit and no reason to.
    if (power === 0) return solution;
    return { ...solution, ...answerDefinitions, answerTex: dimensionalEquationTex(unscaledAnswer, power, scale) };
  }

  const symbol = scale.kind === 'symbol' ? scale.symbol : 'a';
  const normalization: SolutionStep = {
    id: 'scale-normalization',
    title: tr('Нормировка масштаба'),
    lines: [
      solution.method && solution.method !== 'coordinate'
        ? `${symbol}>0,\\qquad \\ell_0=\\dfrac{\\ell}{${symbol}}`
        : `${symbol}>0,\\qquad X=\\dfrac{x}{${symbol}},\\quad Y=\\dfrac{y}{${symbol}},\\quad Z=\\dfrac{z}{${symbol}}`,
    ],
    note:
      solution.method && solution.method !== 'coordinate'
        ? tr(
            'Все промежуточные длины ниже записаны в единицах {{0}}: работаем с коэффициентами при общем положительном масштабе. В конце возвращаем нужную степень масштаба.',
            [symbol],
          )
        : tr(
            'Все координаты и промежуточные длины ниже записаны в единицах {{0}}. Геометрия считается по их точным безразмерным коэффициентам.',
            [symbol],
          ),
    // A dimensional convention must not announce a point before its defining proof paragraph.
    cues: normalizationContext(solution),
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

  const answerTex = dimensionalEquationTex(unscaledAnswer, power, scale);
  // A kind without a fixed name of its own — a segment `AB` — names the answer by its left side.
  const bare = RESULT_NAME[kind] ?? (solution.answerTex.split('=')[0].trim() || 'q');
  const name = /[_{}\\]/.test(bare) ? `{${bare}}` : bare;
  const restore: SolutionStep = {
    id: 'scale-restore',
    title: tr('Возвращаем масштаб'),
    lines: [`${name}=${name}_0\\,${scaleLabelTex(scale, power)}`, answerTex],
    note:
      power === 1
        ? tr('Все линейные размеры растут вместе с масштабом.')
        : power === 2
          ? tr('Площадь растёт как квадрат линейного масштаба.')
          : tr('Объём растёт как куб линейного масштаба.'),
    cues: solution.cues,
  };

  return {
    ...solution,
    ...answerDefinitions,
    steps: [normalization, ...solution.steps, restore],
    answerTex,
  };
}
