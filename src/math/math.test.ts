import { describe, expect, it } from 'vitest';
import { rat, ratToNumber, simplifySqrtInt } from './rational';
import {
  type Rad,
  RAD_ONE,
  radAdd,
  radDiv,
  radEq,
  radFromInt,
  radIsZero,
  radMul,
  radSign,
  radSqrt,
  radSqrtRat,
  radSub,
  radSum,
  radToNumber,
} from './rad';
import { ExprError, canonicalExpression, cosDeg, parseExact, sinDeg } from './parse';
import {
  reduceByRationalFactor,
  reducedNormal,
  simplifyDirection,
  angleAnswer,
  compareAngleForms,
  preferredAngle,
  degMinTex,
  exactValue,
  formatNumber,
  piAnswer,
  piValue,
  piValueTex,
  piValuePlain,
  displayName,
  escapeName,
  plainName,
  planeEquationTex,
  radIsLabelReadable,
  radIsReadable,
  radToLabel,
  radToPlain,
  radToTex,
  rootSumValue,
  rootValue,
} from './format';
import { v3int, vCross, vDot, vLen, vLenSq, vTriple } from './vec3';
import { printedArithmetic } from './printedArithmetic.testSupport';

const int = radFromInt;
const sqrt = (n: number) => radSqrtRat(rat(BigInt(n)));

describe('rational numbers', () => {
  it('reduces fractions and keeps the sign in the numerator', () => {
    expect(rat(4n, -6n)).toEqual({ n: -2n, d: 3n });
    expect(ratToNumber(rat(7n, 2n))).toBe(3.5);
  });

  it('extracts the perfect square from a radicand', () => {
    expect(simplifySqrtInt(8n)).toEqual({ out: 2n, in: 2n });
    expect(simplifySqrtInt(72n)).toEqual({ out: 6n, in: 2n });
    expect(simplifySqrtInt(1n)).toEqual({ out: 1n, in: 1n });
    expect(simplifySqrtInt(1018081n)).toEqual({ out: 1009n, in: 1n });
  });
});

describe('exact numbers with roots', () => {
  it('simplifies √8 to 2√2', () => {
    expect(radToPlain(sqrt(8))).toBe('2√2');
  });

  it('multiplies sums of radicals', () => {
    const x = radAdd(RAD_ONE, sqrt(2)); // 1 + √2
    expect(radToPlain(radMul(x, x))).toBe('3+2√2');
  });

  it('rationalises the denominator', () => {
    expect(radToPlain(radDiv(RAD_ONE, sqrt(2))!)).toBe('√2/2');
    expect(radToPlain(radDiv(int(6), sqrt(3))!)).toBe('2√3');
  });

  it('divides by a binomial through the conjugate', () => {
    const value = radDiv(RAD_ONE, radAdd(RAD_ONE, sqrt(2)));
    expect(radToPlain(value!)).toBe('√2−1');
  });

  /*
   * A positive number is not written starting with a minus.
   *
   * Terms are held by radicand, so the rational part leads and `6√170 − 72` came out as
   * `−72 + 6√170` — a positive quantity opening with a minus, which under a square root
   * in Heron's formula reads as a wrong one. The property is swept over sums rather than
   * checked on that example: the defect lives in the sign of the smallest-radicand term,
   * not in one triangle.
   */
  it('writes a positive sum of radicals starting from a positive summand', () => {
    const roots = [1n, 2n, 3n, 5n, 6n, 170n];
    for (const first of roots)
      for (const second of roots) {
        if (first >= second) continue;
        for (const a of [-72, -7, -1, 1, 7, 72])
          for (const b of [-9, -1, 1, 9]) {
            const value = radAdd(radMul(int(a), sqrt(Number(first))), radMul(int(b), sqrt(Number(second))));
            if (radIsZero(value)) continue;
            const tex = radToTex(value);
            const plain = radToPlain(value);
            // Reordering summands may not change the number, only where the eye starts reading.
            expect(printedArithmetic(tex)).toBeCloseTo(radToNumber(value), 9);
            if (radSign(value) > 0) {
              expect(tex.startsWith('-'), `${tex} is positive`).toBe(false);
              expect(plain.startsWith('−'), `${plain} is positive`).toBe(false);
            }
          }
      }
    // A number that really is negative keeps the minus it opens with: that one is its sign.
    expect(radToTex(radSub(int(-1), sqrt(2)))).toBe('-1-\\sqrt{2}');
    expect(radToPlain(radSub(int(-1), sqrt(2)))).toBe('−1−√2');
    // The Heron factor the rule was written for.
    expect(radToTex(radAdd(int(-72), radMul(int(6), sqrt(170))))).toBe('6\\sqrt{170}-72');
  });

  it('divides by a sum of three and more radicals', () => {
    // 1 + √2 + √3 lives in ℚ(√2, √3): the quotient is exact, only wider to write.
    const divisor = radSum(RAD_ONE, sqrt(2), sqrt(3));
    const quotient = radDiv(RAD_ONE, divisor);
    expect(quotient).not.toBeNull();
    expect(radEq(radMul(quotient!, divisor), RAD_ONE)).toBe(true);
  });

  it('flips dependent radicals together', () => {
    // √15 is not independent here: √6·√10 = 2√15, so a conjugation that flips the
    // first two must flip it as well, or the norm never turns rational.
    const divisor = radSum(RAD_ONE, sqrt(6), sqrt(10), sqrt(15));
    const quotient = radDiv(sqrt(2), divisor);
    expect(quotient).not.toBeNull();
    expect(radEq(radMul(quotient!, divisor), sqrt(2))).toBe(true);
  });

  it('divides by a sum with a rational and three radical terms', () => {
    const divisor = radSum(int(2), radMul(int(3), sqrt(2)), sqrt(5), radMul(int(-1), sqrt(7)));
    const dividend = radSum(sqrt(3), int(1));
    const quotient = radDiv(dividend, divisor);
    expect(quotient).not.toBeNull();
    expect(radEq(radMul(quotient!, divisor), dividend)).toBe(true);
  });

  it('refuses a divisor wider than the platform computes', () => {
    const divisor = radSum(RAD_ONE, sqrt(2), sqrt(3), sqrt(5), sqrt(7), sqrt(11));
    expect(radDiv(RAD_ONE, divisor)).toBeNull();
  });

  it('determines equality to zero exactly', () => {
    const zero = radSub(radMul(sqrt(2), sqrt(3)), sqrt(6));
    expect(radIsZero(zero)).toBe(true);
    expect(radSign(zero)).toBe(0);
  });

  it('compares close irrational numbers', () => {
    const a = sqrt(2); // 1,41421356…
    const b = radDiv(int(14142), int(10000))!;
    expect(radSign(radSub(a, b))).toBe(1);
  });

  it('unravels the nested root √(4+2√3) = 1+√3', () => {
    const inner = radAdd(int(4), radMul(int(2), sqrt(3)));
    const root = radSqrt(inner);
    expect(root).not.toBeNull();
    expect(radToPlain(root!)).toBe('1+√3');
    expect(radEq(radMul(root!, root!), inner)).toBe(true);
  });

  it('returns null when the root has no exact expression', () => {
    expect(radSqrt(radAdd(int(1), sqrt(2)))).toBeNull();
  });
});

describe('answers that carry π', () => {
  it('writes the coefficient exactly and the decimal beside it', () => {
    // The area of a circle of radius 2: 4π, and «≈12,5664» stands beside it, not instead of it.
    expect(piAnswer(piValue(exactValue(int(4))))).toBe('4\\pi \\approx 12,5664');
  });

  it('does not write the one in front of π', () => {
    expect(piValueTex(piValue(exactValue(RAD_ONE)))).toBe('\\pi');
  });

  it('keeps a root in the factor', () => {
    // Such a factor comes from the lateral surface of a cone: π·r·l.
    expect(piValueTex(piValue(rootValue(int(8))))).toBe('2\\sqrt{2}\\pi');
  });

  it('groups a sum before multiplying it by pi', () => {
    const factor = rootSumValue([
      { coefficient: rat(1n), radicand: int(16) },
      { coefficient: rat(1n), radicand: int(116) },
    ]);
    expect(piValueTex(piValue(factor))).toBe('\\left(4+2\\sqrt{29}\\right)\\pi');
  });

  it('keeps an exact nested root in a sum', () => {
    const nested = radAdd(int(5), radMul(int(2), sqrt(2)));
    const factor = rootSumValue([
      { coefficient: rat(1n), radicand: int(1) },
      { coefficient: rat(1n), radicand: nested },
    ]);
    expect(factor.exact).toBeNull();
    expect(piValueTex(piValue(factor))).toBe('\\left(1+\\sqrt{5+2\\sqrt{2}}\\right)\\pi');
  });

  it('without π falls back to the ordinary answer', () => {
    expect(piAnswer(piValue(exactValue(int(4)), false))).toBe('4');
  });
});

describe('exact values of trigonometry', () => {
  it('knows the table cosines', () => {
    expect(radToPlain(cosDeg(rat(0n)))).toBe('1');
    expect(radToPlain(cosDeg(rat(30n)))).toBe('√3/2');
    expect(radToPlain(cosDeg(rat(45n)))).toBe('√2/2');
    expect(radToPlain(cosDeg(rat(60n)))).toBe('1/2');
    expect(radIsZero(cosDeg(rat(90n)))).toBe(true);
    expect(radToPlain(cosDeg(rat(120n)))).toBe('−1/2');
    expect(radToPlain(cosDeg(rat(150n)))).toBe('−√3/2');
    expect(radToPlain(cosDeg(rat(15n)))).toBe('(√2+√6)/4');
  });

  it('relates sine and cosine', () => {
    expect(radEq(sinDeg(rat(30n)), cosDeg(rat(60n)))).toBe(true);
    expect(radToPlain(sinDeg(rat(60n)))).toBe('√3/2');
  });

  it('refuses non-table angles', () => {
    expect(() => cosDeg(rat(37n))).toThrow(ExprError);
  });
});

describe('parsing of user input', () => {
  const p = (s: string) => radToPlain(parseExact(s));

  it('reads integers, fractions and decimals with a comma', () => {
    expect(p('4')).toBe('4');
    expect(p('-2,5')).toBe('−5/2');
    expect(p('7/2')).toBe('7/2');
    expect(p('0')).toBe('0');
  });

  it('reads roots in different notations', () => {
    expect(p('√3')).toBe('√3');
    expect(p('sqrt(3)')).toBe('√3');
    expect(p('2√3')).toBe('2√3');
    expect(p('√3/2')).toBe('√3/2');
    expect(p('√(12)')).toBe('2√3');
    expect(p('-√2/2')).toBe('−√2/2');
  });

  it('understands parentheses, powers and implicit multiplication', () => {
    expect(p('(1+√5)/2')).toBe('(1+√5)/2');
    expect(p('2^3')).toBe('8');
    expect(p('(√3)²')).toBe('3');
    expect(p('3(2+1)')).toBe('9');
    expect(p('2·3')).toBe('6');
  });

  it('computes trigonometry in degrees', () => {
    expect(p('4cos(30)')).toBe('2√3');
    expect(p('6sin(45)')).toBe('3√2');
    expect(p('tg(60)')).toBe('√3');
  });

  it('reports errors in Russian', () => {
    expect(() => parseExact('')).toThrow('Введите число или выражение.');
    expect(() => parseExact('2+')).toThrow(ExprError);
    expect(() => parseExact('abc')).toThrow(ExprError);
    expect(() => parseExact('1/0')).toThrow('Деление на нуль');
    expect(() => parseExact('(1+2')).toThrow('Не хватает закрывающей скобки');
  });
});

describe('formatting of the result', () => {
  it('writes fractions with the root in the numerator', () => {
    expect(radToTex(radDiv(sqrt(2), int(2))!)).toBe('\\dfrac{\\sqrt{2}}{2}');
    expect(radToTex(int(-3))).toBe('-3');
  });

  it('converts a decimal approximation into the Russian notation', () => {
    expect(formatNumber(0.894427)).toBe('0,8944');
    expect(formatNumber(-1.5)).toBe('−1,5');
    expect(formatNumber(3)).toBe('3');
  });

  it('recognises table angles', () => {
    expect(angleAnswer('arccos', radFromInt(0)).tex).toBe('90^\\circ');
    expect(angleAnswer('arccos', radDiv(sqrt(2), int(2))!).tex).toBe('45^\\circ');
    expect(angleAnswer('arcsin', radDiv(RAD_ONE, int(2))!).tex).toBe('30^\\circ');
  });

  it('otherwise gives arccos with an approximation in degrees and minutes', () => {
    const answer = angleAnswer('arccos', radDiv(sqrt(2), int(3))!);
    expect(answer.exactDegrees).toBeNull();
    expect(answer.tex).toContain('\\operatorname{arccos}');
    expect(answer.degrees).toBeCloseTo(61.8746, 3);
  });

  it('writes an acute angle with a rational tangent as arctg, whichever function found it', () => {
    // t = tg φ; sin φ = t/√(1+t²), cos φ = 1/√(1+t²). The form belongs to the value, not to the method.
    for (const [n, d] of [
      [1, 8],
      [1, 3],
      [1, 2],
      [2, 3],
      [3, 2],
      [2, 1],
      [3, 1],
      [4, 1],
      [7, 1],
    ] as const) {
      const t = radDiv(int(n), int(d))!;
      const root = radSqrt(radAdd(RAD_ONE, radMul(t, t)))!;
      const sine = radDiv(t, root)!;
      const cosine = radDiv(RAD_ONE, root)!;
      const expected = angleAnswer('arctg', t).tex;
      expect(expected, `${n}/${d}`).toContain('\\operatorname{arctg}');
      expect(angleAnswer('arcsin', sine).tex, `arcsin ${n}/${d}`).toBe(expected);
      expect(angleAnswer('arccos', cosine).tex, `arccos ${n}/${d}`).toBe(expected);
    }
    // t = 1 is a table angle.
    expect(angleAnswer('arcsin', radDiv(sqrt(2), int(2))!).tex).toBe('45^\\circ');
    // An obtuse angle keeps arccos.
    expect(angleAnswer('arccos', radDiv(int(-1), int(3))!).tex).toContain('\\operatorname{arccos}');
    expect(preferredAngle('arctg', int(2))).toEqual({ fn: 'arctg', value: int(2) });
  });

  it('writes a non-table acute angle with the shortest of arcsin, arccos and arctg', () => {
    const r = (c: number, radicand: number, d: number) => radDiv(radMul(int(c), radSqrt(int(radicand))!), int(d))!;
    // [sin, cos, tg, expected function, expected value]: the table of the owner's decision, each function asked for in turn.
    const table: [Rad | null, Rad | null, Rad, string, Rad][] = [
      [r(1, 3, 3), r(1, 6, 3), r(1, 2, 2), 'arctg', r(1, 2, 2)],
      [r(1, 6, 3), r(1, 3, 3), r(1, 2, 1), 'arctg', r(1, 2, 1)],
      [null, r(3, 129, 43), r(4, 3, 9), 'arctg', r(4, 3, 9)],
      [null, radDiv(int(1), int(3))!, r(2, 2, 1), 'arccos', radDiv(int(1), int(3))!],
      [null, radDiv(int(1), int(5))!, r(2, 6, 1), 'arccos', radDiv(int(1), int(5))!],
      [radDiv(int(4), int(5))!, radDiv(int(3), int(5))!, radDiv(int(4), int(3))!, 'arctg', radDiv(int(4), int(3))!],
      [null, r(1, 3, 6), r(1, 11, 1), 'arctg', r(1, 11, 1)],
      [r(1, 21, 7), r(2, 7, 7), r(1, 3, 2), 'arctg', r(1, 3, 2)],
    ];
    for (const [sine, cosine, tangent, fn, value] of table)
      for (const [asked, given] of [
        ['arcsin', sine],
        ['arccos', cosine],
        ['arctg', tangent],
      ] as const) {
        if (!given) continue;
        const form = preferredAngle(asked, given);
        expect(form.fn, `${asked} ${radToTex(given)}`).toBe(fn);
        expect(radEq(form.value, value), `${asked} ${radToTex(given)}`).toBe(true);
      }
    // An obtuse or non-positive value keeps its function.
    expect(preferredAngle('arccos', radDiv(int(-1), int(3))!).fn).toBe('arccos');
    expect(preferredAngle('arctg', int(-2)).fn).toBe('arctg');
    // A rational value beats an irrational one; with the same number of radicals the fewer digits win; a tie goes to arctg, arccos, arcsin.
    const form = (fn: 'arcsin' | 'arccos' | 'arctg', value: Rad) => ({ fn, value });
    expect(compareAngleForms(form('arcsin', int(5)), form('arctg', r(1, 2, 2)))).toBeLessThan(0);
    expect(compareAngleForms(form('arcsin', r(1, 2, 2)), form('arctg', r(1, 3, 3)))).toBeGreaterThan(0);
    expect(compareAngleForms(form('arccos', r(1, 2, 2)), form('arctg', r(1, 3, 3)))).toBeGreaterThan(0);
    expect(compareAngleForms(form('arcsin', r(1, 2, 2)), form('arccos', r(1, 3, 3)))).toBeGreaterThan(0);
    expect(compareAngleForms(form('arctg', r(1, 2, 2)), form('arctg', r(1, 2, 2)))).toBe(0);
  });

  it('writes every acute angle the same way from its sine, its cosine and its tangent, in the shortest form', () => {
    const used = new Set<string>();
    let compared = 0;
    // The angle is given by a rational sine, cosine or tangent; the other two functions follow when they are expressible.
    for (const given of ['arcsin', 'arccos', 'arctg'] as const)
      for (let p = 1; p <= 12; p += 1)
        for (let q = 1; q <= 12; q += 1) {
          const x = radDiv(int(p), int(q))!;
          if ((given !== 'arctg' && p >= q) || radEq(x, RAD_ONE)) continue;
          const square = radMul(x, x);
          const one = RAD_ONE;
          const sineSquared = given === 'arcsin' ? square : given === 'arccos' ? radSub(one, square) : radDiv(square, radAdd(one, square))!;
          const cosineSquared = radSub(one, sineSquared);
          const sine = radSqrt(sineSquared),
            cosine = radSqrt(cosineSquared),
            tangent = radSqrt(radDiv(sineSquared, cosineSquared)!);
          const all = [
            ['arcsin', sine],
            ['arccos', cosine],
            ['arctg', tangent],
          ] as const;
          const forms = all.flatMap(([fn, value]) => (value ? [preferredAngle(fn, value)] : []));
          // A table angle is written in degrees whatever function found it.
          if (all.some(([fn, value]) => value && angleAnswer(fn, value).exactDegrees)) continue;
          const chosen = forms[0];
          for (const form of forms)
            expect([form.fn, radToTex(form.value)], `${given} ${p}/${q}`).toEqual([chosen.fn, radToTex(chosen.value)]);
          // No other function writes the angle shorter.
          for (const [fn, value] of all)
            if (value) expect(compareAngleForms(chosen, { fn, value }), `${given} ${p}/${q} ${fn}`).toBeLessThanOrEqual(0);
          used.add(chosen.fn);
          compared += 1;
        }
    expect(compared).toBeGreaterThan(200);
    expect([...used].sort()).toEqual(['arccos', 'arcsin', 'arctg']);
  });

  it('a label gives an unreadable exact fraction in favour of the approximation', () => {
    // Such fractions come from a click on the surface of a round solid: the fractions are written
    // as a decimal number, and the exact value from them is honest but unreadable.
    const ugly = radDiv(int(-180200000), int(63057343))!;
    expect(radIsReadable(ugly)).toBe(false);
    expect(radToLabel(ugly)).toBe('≈ −2,8577');
    // Ordinary values the label leaves exact — fractions and roots included.
    for (const value of [int(4), radDiv(RAD_ONE, int(2))!, sqrt(2)]) {
      expect(radIsReadable(value)).toBe(true);
      expect(radToLabel(value)).toBe(radToPlain(value));
    }
  });

  it('a label keeps an exact value of any size exact: whole numbers and decimals typed for a large figure', () => {
    for (const value of [int(25000), int(-1000000), radDiv(int(123456), int(1000))!, radDiv(int(2469), int(2))!]) {
      expect(radIsLabelReadable(value)).toBe(true);
      expect(radToLabel(value)).toBe(radToPlain(value));
    }
    // The text of a solution keeps the four digits: its output does not move with the size of the figure.
    for (const value of [int(25000), int(-1000000), radDiv(int(123456), int(1000))!]) expect(radIsReadable(value)).toBe(false);
  });

  it('minutes in LaTeX are written with a command, not a symbol', () => {
    // KaTeX used a fallback font for «′», and the answer showed «70°32ı».
    expect(degMinTex(61.8746)).toBe('61^\\circ52^{\\prime}');
    expect(degMinTex(90)).toBe('90^\\circ');
  });

  it('a fractional factor of π is not confused with division by π', () => {
    // «20/3π» reads as 20/(3π) — and that is a different number.
    expect(piValuePlain(piValue(rootSumValue([{ coefficient: rat(20n, 3n), radicand: RAD_ONE }])))).toBe('20π/3');
    expect(piValuePlain(piValue(exactValue(int(4))))).toBe('4π');
    expect(piValuePlain(piValue(exactValue(RAD_ONE)))).toBe('π');
    expect(piValuePlain(piValue(exactValue(parseExact('1/6'))))).toBe('π/6');
  });

  it('formats a plane equation', () => {
    expect(planeEquationTex(2n, -1n, 2n, -4n)).toBe('2x-y+2z-4 = 0');
    expect(planeEquationTex(1n, 0n, 0n, 0n)).toBe('x = 0');
  });
});

describe('exact vectors', () => {
  it('computes the dot product of the diagonals of a cube', () => {
    // A cube with edge 4: AC₁ = (4;4;4), BD = (−4;4;0)
    const ac1 = v3int(4, 4, 4);
    const bd = v3int(-4, 4, 0);
    expect(radIsZero(vDot(ac1, bd))).toBe(true);
  });

  it('computes the cross product and the length', () => {
    const n = vCross(v3int(1, 0, 0), v3int(0, 1, 0));
    expect(radToPlain(n.z)).toBe('1');
    expect(radToPlain(vLen(v3int(2, 3, 6))!)).toBe('7');
    expect(radToPlain(vLenSq(v3int(1, 1, 1)))).toBe('3');
    expect(rootValue(vLenSq(v3int(1, 1, 1))).tex).toBe('\\sqrt{3}');
  });

  it('computes the scalar triple product as the volume of a parallelepiped', () => {
    const volume = vTriple(v3int(2, 0, 0), v3int(0, 3, 0), v3int(0, 0, 5));
    expect(radToNumber(volume)).toBe(30);
  });

  it('works with the irrational coordinates of a hexagonal prism', () => {
    // A regular hexagonal prism with side 2: A(2;0;0), B(1;√3;0)
    const a = { x: int(2), y: int(0), z: int(0) };
    const b = { x: int(1), y: sqrt(3), z: int(0) };
    const ab = { x: radSub(b.x, a.x), y: radSub(b.y, a.y), z: radSub(b.z, a.z) };
    expect(radToPlain(vLenSq(ab))).toBe('4');
    expect(radToPlain(vLen(ab)!)).toBe('2');
  });
});

describe('language-independent form of an expression', () => {
  it('reduces separators and the Russian function name to the common form', () => {
    expect(canonicalExpression('2,5')).toBe('2.5');
    expect(canonicalExpression('корень(3)')).toBe('sqrt(3)');
    expect(canonicalExpression('−√3 ∕ 2')).toBe('-√3 / 2');
    expect(canonicalExpression('[1+√5]/2')).toBe('(1+√5)/2');
  });

  it('leaves alone what is already common, and does not spoil the unparsable', () => {
    expect(canonicalExpression('4cos(30)')).toBe('4cos(30)');
    expect(canonicalExpression('2+')).toBe('2+');
    expect(canonicalExpression('  ')).toBe('');
  });

  it('the reduced form means exactly the same number', () => {
    expect(radToNumber(parseExact(canonicalExpression('2,5')))).toBeCloseTo(2.5);
    expect(radToNumber(parseExact(canonicalExpression('корень(9)')))).toBeCloseTo(3);
  });
});

describe('name notation', () => {
  it('writes the index of a name as a subscript, whatever the digit', () => {
    expect(displayName('A1')).toBe('A₁');
    expect(displayName('P10')).toBe('P₁₀');
    expect(displayName('M')).toBe('M');
  });

  it('leaves alone what is not a name with an index', () => {
    // Otherwise «1 : 3» and «2a» would turn into subscript signs in the middle of a phrase.
    expect(displayName('1')).toBe('1');
    expect(displayName('2a')).toBe('2a');
    expect(displayName('')).toBe('');
  });

  it('gives a formula a TeX index rather than a Unicode subscript', () => {
    expect(escapeName('A1')).toBe('A_{1}');
    expect(escapeName('P10')).toBe('P_{10}');
    // A subscript sign inside TeX is a separate letter, not an index: we put it back in line.
    expect(escapeName(displayName('A1'))).toBe('A_{1}');
  });

  it('reads a name back to ASCII so that a search matches either spelling', () => {
    expect(plainName('A₁')).toBe('A1');
    expect(plainName('Грань AA₁B₁B')).toBe('Грань AA1B1B');
    expect(plainName(displayName('P10'))).toBe('P10');
  });
});

describe('reducing a direction that has roots', () => {
  it('divides by the common rational factor, keeps the direction and is idempotent', () => {
    const root3 = parseExact('√3');
    expect(reduceByRationalFactor([radFromInt(0), radFromInt(0)])).toBeNull();
    for (const k of [1, 2, 3, 6, 10])
      for (const [x, y, z] of [
        [4, 4, 3],
        [1, 0, 2],
        [5, 7, 1],
      ])
        for (const sign of [1, -1]) {
          const v = {
            x: radMul(root3, radFromInt(sign * k * x)),
            y: radFromInt(sign * k * y),
            z: radMul(root3, radFromInt(sign * k * z)),
          };
          const { vector, changed } = simplifyDirection(v);
          // The reduced vector is proportional to the original and its first coordinate is positive...
          expect(radEq(radMul(vector.y, v.x), radMul(vector.x, v.y))).toBe(true);
          expect(radEq(radMul(vector.z, v.x), radMul(vector.x, v.z))).toBe(true);
          expect(radSign(vector.x)).toBeGreaterThan(0);
          // ...has no rational factor left, and reducing it again changes nothing.
          expect(simplifyDirection(vector).changed).toBe(false);
          expect(changed).toBe(k > 1 || sign < 0);
        }
  });
});

describe('cutting a normal by its common positive factor', () => {
  it('keeps the orientation, leaves no common factor and is idempotent over integer and root coordinates', () => {
    const root3 = parseExact('√3');
    for (const k of [1, 2, 3, 12, 16])
      for (const [x, y, z] of [
        [1, 1, 1],
        [4, -3, 0],
        [0, -1, 1],
        [4, 3, 1],
        [0, 0, 5],
        [-2, 0, 3],
      ])
        for (const sign of [1, -1])
          for (const root of [false, true]) {
            const scale = (n: number) => (root ? radMul(root3, radFromInt(sign * k * n)) : radFromInt(sign * k * n));
            const v = { x: scale(x), y: scale(y), z: scale(z) };
            const cut = reducedNormal(v);
            // Parallel to the original, pointing the same way.
            expect(radEq(radMul(cut.y, v.x), radMul(cut.x, v.y))).toBe(true);
            expect(radEq(radMul(cut.z, v.x), radMul(cut.x, v.z))).toBe(true);
            expect(radEq(radMul(cut.z, v.y), radMul(cut.y, v.z))).toBe(true);
            const along = [v.x, v.y, v.z].findIndex((c) => radSign(c) !== 0);
            const first = [v.x, v.y, v.z][along],
              cutFirst = [cut.x, cut.y, cut.z][along];
            expect(radSign(cutFirst)).toBe(radSign(first));
            // Nothing is left to cut, and the cut of a cut is itself.
            const again = reducedNormal(cut);
            expect([again.x, again.y, again.z].every((c, at) => radEq(c, [cut.x, cut.y, cut.z][at]))).toBe(true);
          }
  });
});
