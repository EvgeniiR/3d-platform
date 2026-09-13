/**
 * Размерностный слой: одна общая величина, в которой записаны все длины сцены.
 *
 * Геометрия хранит точные безразмерные коэффициенты: точка (2; 0; 1) означает
 * (2·q; 0; q), где q — выбранная величина. Благодаря этому ядру не нужна символьная
 * алгебра, а размерность возвращается только на границе представления результата.
 *
 * Величина бывает трёх видов, и различаются они ровно двумя вещами — подписью и тем,
 * нужен ли шаг нормировки:
 *
 *   `plain`  — числа как есть, подписи нет;
 *   `symbol` — коэффициенты при неизвестном a > 0, и решение начинается с нормировки
 *              X = x/a: ученик должен видеть, откуда взялись безразмерные числа;
 *   `unit`   — обычные единицы длины (см, m). Координаты уже настоящие числа,
 *              делить не на что, поэтому нормировки нет — только подпись у ответа.
 *
 * В документе хранится код единицы (`cm`), а не подпись: см. `src/i18n/locale.ts`.
 */

import { valueInContextPlain, valueInContextTex } from './format';
import { unitLabel, type LengthUnit } from '../i18n/locale';

export type DimensionPower = 0 | 1 | 2 | 3;

export type MeasureScale =
  | { kind: 'plain' }
  | { kind: 'symbol'; symbol: 'a' }
  | { kind: 'unit'; unit: LengthUnit };

export const PLAIN_SCALE: MeasureScale = { kind: 'plain' };
export const SYMBOL_SCALE: MeasureScale = { kind: 'symbol', symbol: 'a' };

export function unitScale(unit: LengthUnit): MeasureScale {
  return { kind: 'unit', unit };
}

export function sameScale(left: MeasureScale, right: MeasureScale): boolean {
  if (left.kind !== right.kind) return false;
  if (left.kind === 'unit' && right.kind === 'unit') return left.unit === right.unit;
  return true;
}

/** Нужен ли шаг «все числа ниже — коэффициенты при a». */
export function needsNormalization(scale: MeasureScale): boolean {
  return scale.kind === 'symbol';
}

/** Есть ли у величины видимая подпись: у `plain` её нет, и весь слой становится пустым. */
export function hasLabel(scale: MeasureScale): boolean {
  return scale.kind !== 'plain';
}

function baseLabel(scale: MeasureScale): string {
  return scale.kind === 'symbol' ? scale.symbol : scale.kind === 'unit' ? unitLabel(scale.unit) : '';
}

/** Подпись величины в нужной степени обычным текстом: `a²`, `см³`. */
export function scaleLabelPlain(scale: MeasureScale, power: DimensionPower): string {
  if (power === 0 || !hasLabel(scale)) return '';
  const base = baseLabel(scale);
  return power === 1 ? base : `${base}${power === 2 ? '²' : '³'}`;
}

/**
 * То же в LaTeX. Единица измерения — не переменная, поэтому идёт прямым шрифтом
 * через `\text`, а масштаб `a` остаётся математической переменной курсивом.
 */
export function scaleLabelTex(scale: MeasureScale, power: DimensionPower): string {
  if (power === 0 || !hasLabel(scale)) return '';
  const base = scale.kind === 'unit' ? `\\text{${unitLabel(scale.unit)}}` : baseLabel(scale);
  return power === 1 ? base : `${base}^{${power}}`;
}

/**
 * Подпись поля ввода: `x`, `x/a`, `x, см`.
 *
 * Разница не косметическая. При масштабе в поле пишут коэффициент — то, что получится
 * после деления на a, поэтому «/a». При единице измерения в поле пишут само значение,
 * и единица стоит рядом как у любой именованной величины.
 */
export function measuredLabel(base: string, scale: MeasureScale): string {
  if (scale.kind === 'plain') return base;
  if (scale.kind === 'symbol') return `${base}/${scale.symbol}`;
  return `${base}, ${unitLabel(scale.unit)}`;
}

/** Между числом и единицей ставится пробел («4 см»), между числом и масштабом — нет («4a»). */
function plainGap(scale: MeasureScale): string {
  return scale.kind === 'unit' ? ' ' : '';
}

/** Числовой коэффициент → величина с подписью; нуль не засоряется множителем. */
export function dimensionalPlain(value: string, power: DimensionPower, scale: MeasureScale): string {
  if (power === 0 || !hasLabel(scale) || value === '0') return value;
  const label = scaleLabelPlain(scale, power);
  const gap = plainGap(scale);
  if (value.startsWith('≈ ')) return `≈ ${value.slice(2)}${gap}${label}`;
  const coefficient = scale.kind === 'unit' && /^-?\d+\/\d+$/.test(value)
    ? value : valueInContextPlain(value, 'factor');
  return value === '1' ? label : `${coefficient}${gap}${label}`;
}

function dimensionalTermTex(value: string, power: DimensionPower, scale: MeasureScale): string {
  const trimmed = value.trim();
  if (power === 0 || !hasLabel(scale) || trimmed === '0') return trimmed;
  const label = scaleLabelTex(scale, power);
  return trimmed === '1' ? label : `${valueInContextTex(trimmed, 'factor')}\\,${label}`;
}

/**
 * Размерность добавляется к каждому члену точного/приближённого ответа:
 * `d = √2 \approx 1,4142` → `d = √2 a \approx 1,4142 a`.
 */
export function dimensionalEquationTex(
  equation: string,
  power: DimensionPower,
  scale: MeasureScale,
): string {
  if (power === 0 || !hasLabel(scale)) return equation;
  const equals = equation.indexOf('=');
  if (equals < 0) return dimensionalTermTex(equation, power, scale);
  const left = equation.slice(0, equals + 1);
  const right = equation.slice(equals + 1);
  const terms = right.split(/\s*\\approx\s*/).map((term) => dimensionalTermTex(term, power, scale));
  return `${left} ${terms.join(' \\approx ')}`;
}

export type { LengthUnit };
