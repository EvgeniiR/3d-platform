import { describe, expect, it } from 'vitest';
import { parseExact, tryParseExact } from './parse';
import { radFromRat, radMul, radNeg, radSign, radSub, radSqrtRat } from './rad';
import { rat } from './rational';

describe('absolute values in expressions', () => {
  it('preserves exact magnitudes across signed rational and radical inputs', () => {
    for (let numerator = -12; numerator <= 12; numerator += 1) {
      for (const denominator of [1, 2, 3, 7, 11]) {
        for (const radicand of [1, 2, 3, 5, 6]) {
          const expression = `${numerator}/${denominator}*sqrt(${radicand})`;
          const expected = radMul(
            radFromRat(rat(BigInt(Math.abs(numerator)), BigInt(denominator))),
            radSqrtRat(rat(BigInt(radicand))),
          );
          expect(parseExact(`abs(${expression})`), expression).toEqual(expected);
        }
      }
    }
  });

  it('resolves both signs of nearly cancelling radical sums from Pell identities', () => {
    // p² - 2q² alternates between -1 and 1, proving the sign independently
    // of the sign predicate used by abs. Large terms also defeat floating-point subtraction.
    let p = 1n;
    let q = 1n;
    const root = radSqrtRat(rat(2n));
    for (let step = 0; step < 160; step += 1) {
      const norm = p * p - 2n * q * q;
      expect(norm === -1n || norm === 1n).toBe(true);
      for (const denominator of [1n, 7n, q]) {
        const expression = `${p}/${denominator}-${q}/${denominator}*sqrt(2)`;
        const value = radSub(radFromRat(rat(p, denominator)), radMul(radFromRat(rat(q, denominator)), root));
        const expected = norm < 0n ? radNeg(value) : value;
        expect(radSign(value), `sign of ${expression}`).toBe(norm < 0n ? -1 : 1);
        expect(parseExact(`abs(${expression})`), expression).toEqual(expected);
        expect(parseExact(`abs(-(${expression}))`), `negative of ${expression}`).toEqual(expected);
      }
      [p, q] = [p + 2n * q, p + q];
    }
  });

  it('handles signed sums of independent radicals', () => {
    // sqrt(2) + sqrt(3) > sqrt(5), since squaring gives 5 + 2sqrt(6) > 5.
    const positive = parseExact('sqrt(2)+sqrt(3)-sqrt(5)');
    for (let numerator = -9; numerator <= 9; numerator += 1) {
      for (const denominator of [1, 3, 8]) {
        const expression = `${numerator}/${denominator}*(sqrt(2)+sqrt(3)-sqrt(5))`;
        const expected = radMul(radFromRat(rat(BigInt(Math.abs(numerator)), BigInt(denominator))), positive);
        expect(parseExact(`abs(${expression})`), expression).toEqual(expected);
      }
    }
  });

  it('refuses to guess when the sign cannot be certified within the precision budget', () => {
    for (const sign of ['', '-']) {
      expect(tryParseExact(`abs(${sign}(sqrt(2)+sqrt(3)-sqrt(5))/10^1300)`)).toEqual({
        ok: false, error: 'Не удалось определить знак точного числа',
      });
    }
  });

  it('retains exact zero after cancellation', () => {
    expect(parseExact('abs(sqrt(8)-2*sqrt(2))')).toEqual(parseExact('0'));
    expect(parseExact('abs(0)')).toEqual(parseExact('0'));
  });
});

describe('expression diagnostics', () => {
  it.each([
    ['', 'Введите число или выражение.'],
    ['2*', 'Допишите выражение.'],
    ['2@3', 'Не поддерживается символ «@»'],
    ['sqrt(3', 'Не хватает закрывающей скобки'],
    ['1/0', 'Деление на нуль'],
    ['0^-1', 'Деление на нуль'],
    ['tg(90)', 'Тангенс не определён для этого угла'],
    ['ctg(0)', 'Котангенс не определён для этого угла'],
    ['2^0.5', 'Показатель степени должен быть целым числом'],
    ['cos(20)', 'Здесь поддерживаются углы, кратные 15°: например, 15, 30 или 45.'],
    ['cos(sqrt(3))', 'В скобках укажите угол в градусах, кратный 15: например, cos(30).'],
    ['sqrt(-1)', 'Квадратный корень из отрицательного числа не определён в действительных числах'],
    ['sqrt(1-sqrt(2))', 'Квадратный корень из отрицательного числа не определён в действительных числах'],
    ['sqrt(1+sqrt(2))', 'Площадка не умеет вычислять такой корень. Проверьте или упростите выражение.'],
    ['1/(1+sqrt(2)+sqrt(3)+sqrt(5)+sqrt(7)+sqrt(11))', 'Площадка не умеет вычислять такое частное. Попробуйте упростить выражение.'],
    ['(1+sqrt(2)+sqrt(3)+sqrt(5)+sqrt(7)+sqrt(11))^-1', 'Площадка не умеет вычислять такую степень. Попробуйте упростить выражение.'],
  ])('explains the actual failure for %s', (expression, error) => {
    expect(tryParseExact(expression)).toEqual({ ok: false, error });
  });
});
