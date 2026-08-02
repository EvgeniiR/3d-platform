/**
 * Размерностный слой для одного положительного глобального масштаба `a`.
 *
 * Геометрия хранит точные безразмерные коэффициенты: точка (2; 0; 1) означает
 * (2a; 0; a). Благодаря этому ядру не нужна символьная алгебра, а размерность
 * возвращается только на границе представления результата.
 */

export type DimensionPower = 0 | 1 | 2 | 3;

export interface PositiveScale {
  symbol: 'a';
}

export const GLOBAL_SCALE: PositiveScale = { symbol: 'a' };

export function unitTex(power: DimensionPower, scale: PositiveScale): string {
  if (power === 0) return '';
  return power === 1 ? scale.symbol : `${scale.symbol}^{${power}}`;
}

export function unitPlain(power: DimensionPower, scale: PositiveScale): string {
  if (power === 0) return '';
  return power === 1 ? scale.symbol : `${scale.symbol}${power === 2 ? '²' : '³'}`;
}

/** Числовой коэффициент → величина с единицей; нуль не засоряется множителем. */
export function dimensionalPlain(value: string, power: DimensionPower, scale: PositiveScale): string {
  if (power === 0 || value === '0') return value;
  if (value.startsWith('≈ ')) return `≈ ${value.slice(2)}${unitPlain(power, scale)}`;
  return value === '1' ? unitPlain(power, scale) : `${value}${unitPlain(power, scale)}`;
}

function dimensionalTermTex(value: string, power: DimensionPower, scale: PositiveScale): string {
  const trimmed = value.trim();
  if (power === 0 || trimmed === '0') return trimmed;
  const unit = unitTex(power, scale);
  return trimmed === '1' ? unit : `${trimmed}\\,${unit}`;
}

/**
 * Размерность добавляется к каждому члену точного/приближённого ответа:
 * `d = √2 \approx 1,4142` → `d = √2 a \approx 1,4142 a`.
 */
export function dimensionalEquationTex(
  equation: string,
  power: DimensionPower,
  scale: PositiveScale,
): string {
  if (power === 0) return equation;
  const equals = equation.indexOf('=');
  if (equals < 0) return dimensionalTermTex(equation, power, scale);
  const left = equation.slice(0, equals + 1);
  const right = equation.slice(equals + 1);
  const terms = right.split(/\s*\\approx\s*/).map((term) => dimensionalTermTex(term, power, scale));
  return `${left} ${terms.join(' \\approx ')}`;
}
