import { tr } from '../i18n/messages';
/**
 * Parse numeric coordinate and dimension expressions without floating-point arithmetic.
 * Supported input includes fractions, decimal commas, square roots, integer powers,
 * and trigonometric functions of degree arguments divisible by 15.
 * The supported radical field is narrower than general symbolic algebra.
 */

import {
  RAD_ONE,
  RAD_ZERO,
  type Rad,
  radAbs,
  radAdd,
  radDiv,
  radFromInt,
  radFromRat,
  radIsZero,
  radMul,
  radNeg,
  radPow,
  radSign,
  radSqrt,
  radSub,
} from './rad';
import { type Rat, rat, ratDiv, ratFromDecimalString, ratIsInt } from './rational';

export class ExprError extends Error {}

type TokenKind = 'number' | 'ident' | 'op' | 'lparen' | 'rparen';

interface Token {
  kind: TokenKind;
  text: string;
  at: number;
}

const MINUS_CHARS = '-−–—';
const TIMES_CHARS = '*·∙×';
const DIVIDE_CHARS = '/∕⁄:';

function tokenize(input: string): Token[] {
  const tokens: Token[] = [];
  let i = 0;
  while (i < input.length) {
    const ch = input[i];
    if (/\s/.test(ch)) {
      i += 1;
      continue;
    }
    if (/[0-9]/.test(ch) || ((ch === '.' || ch === ',') && /[0-9]/.test(input[i + 1] ?? ''))) {
      let j = i;
      while (j < input.length && /[0-9]/.test(input[j])) j += 1;
      if (input[j] === '.' || input[j] === ',') {
        j += 1;
        while (j < input.length && /[0-9]/.test(input[j])) j += 1;
      }
      tokens.push({ kind: 'number', text: input.slice(i, j), at: i });
      i = j;
      continue;
    }
    if (/[a-zA-Zа-яА-Я]/.test(ch)) {
      let j = i;
      while (j < input.length && /[a-zA-Zа-яА-Я]/.test(input[j])) j += 1;
      tokens.push({ kind: 'ident', text: input.slice(i, j).toLowerCase(), at: i });
      i = j;
      continue;
    }
    if (ch === '(' || ch === '[') {
      tokens.push({ kind: 'lparen', text: '(', at: i });
      i += 1;
      continue;
    }
    if (ch === ')' || ch === ']') {
      tokens.push({ kind: 'rparen', text: ')', at: i });
      i += 1;
      continue;
    }
    if (ch === '+') {
      tokens.push({ kind: 'op', text: '+', at: i });
      i += 1;
      continue;
    }
    if (MINUS_CHARS.includes(ch)) {
      tokens.push({ kind: 'op', text: '-', at: i });
      i += 1;
      continue;
    }
    if (TIMES_CHARS.includes(ch)) {
      tokens.push({ kind: 'op', text: '*', at: i });
      i += 1;
      continue;
    }
    if (DIVIDE_CHARS.includes(ch)) {
      tokens.push({ kind: 'op', text: '/', at: i });
      i += 1;
      continue;
    }
    if (ch === '^') {
      tokens.push({ kind: 'op', text: '^', at: i });
      i += 1;
      continue;
    }
    if (ch === '²' || ch === '³') {
      tokens.push({ kind: 'op', text: ch === '²' ? '^2' : '^3', at: i });
      i += 1;
      continue;
    }
    if (ch === '√') {
      tokens.push({ kind: 'op', text: '√', at: i });
      i += 1;
      continue;
    }
    throw new ExprError(tr('Не поддерживается символ «{{0}}»', [ch]));
  }
  return tokens;
}

const FUNCTIONS = new Set(['sqrt', 'корень', 'cos', 'sin', 'tg', 'tan', 'ctg', 'cot', 'abs']);

/** The exact cos for angles that are multiples of 15°. */
export function cosDeg(deg: Rat): Rad {
  const fifteenths = ratDiv(deg, rat(15n));
  if (!ratIsInt(fifteenths)) {
    throw new ExprError(tr('Здесь поддерживаются углы, кратные 15°: например, 15, 30 или 45.'));
  }
  let k = fifteenths.n % 24n;
  if (k < 0n) k += 24n;
  const table: Rad[] = [
    RAD_ONE, // 0°
    radMul(radAdd(radSqrt(radFromInt(6))!, radSqrt(radFromInt(2))!), radFromRat(rat(1n, 4n))), // 15°
    radMul(radSqrt(radFromInt(3))!, radFromRat(rat(1n, 2n))), // 30°
    radMul(radSqrt(radFromInt(2))!, radFromRat(rat(1n, 2n))), // 45°
    radFromRat(rat(1n, 2n)), // 60°
    radMul(radSub(radSqrt(radFromInt(6))!, radSqrt(radFromInt(2))!), radFromRat(rat(1n, 4n))), // 75°
    RAD_ZERO, // 90°
  ];
  let base: bigint;
  let negative = false;
  if (k <= 6n) base = k;
  else if (k <= 12n) {
    base = 12n - k;
    negative = true;
  } else if (k <= 18n) {
    base = k - 12n;
    negative = true;
  } else base = 24n - k;
  const value = table[Number(base)];
  return negative ? radNeg(value) : value;
}

export function sinDeg(deg: Rat): Rad {
  return cosDeg(rat(90n * deg.d - deg.n * 1n, deg.d));
}

function applyFunction(name: string, arg: Rad): Rad {
  switch (name) {
    case 'sqrt':
    case 'корень': {
      if (radSign(arg) < 0) throw new ExprError(tr('Квадратный корень из отрицательного числа не определён в действительных числах'));
      const root = radSqrt(arg);
      if (root === null) {
        throw new ExprError(tr('Площадка не умеет вычислять такой корень. Проверьте или упростите выражение.'));
      }
      return root;
    }
    case 'abs':
      return radAbs(arg);
    case 'cos':
    case 'sin':
    case 'tg':
    case 'tan':
    case 'ctg':
    case 'cot': {
      const deg = radAsRatStrict(arg, tr('В скобках укажите угол в градусах, кратный 15: например, cos(30).'));
      const cos = cosDeg(deg);
      const sin = sinDeg(deg);
      if (name === 'cos') return cos;
      if (name === 'sin') return sin;
      if (name === 'tg' || name === 'tan') {
        if (radIsZero(cos)) throw new ExprError(tr('Тангенс не определён для этого угла'));
        const q = radDiv(sin, cos);
        if (q === null) throw new ExprError(tr('Площадка не умеет вычислять тангенс для этого угла.'));
        return q;
      }
      if (radIsZero(sin)) throw new ExprError(tr('Котангенс не определён для этого угла'));
      const q = radDiv(cos, sin);
      if (q === null) throw new ExprError(tr('Площадка не умеет вычислять котангенс для этого угла.'));
      return q;
    }
    default:
      throw new ExprError(tr('Неизвестная функция «{{0}}»', [name]));
  }
}

function radAsRatStrict(x: Rad, message: string): Rat {
  if (x.terms.length === 0) return rat(0n);
  if (x.terms.length === 1 && x.terms[0].r === 1n) return x.terms[0].c;
  throw new ExprError(message);
}

class Parser {
  private pos = 0;

  constructor(private readonly tokens: Token[]) {}

  parse(): Rad {
    const value = this.parseExpr();
    if (this.pos < this.tokens.length) {
      throw new ExprError(tr('Лишний символ «{{0}}»', [this.tokens[this.pos].text]));
    }
    return value;
  }

  private peek(): Token | undefined {
    return this.tokens[this.pos];
  }

  private parseExpr(): Rad {
    let left = this.parseTerm();
    for (;;) {
      const t = this.peek();
      if (t?.kind === 'op' && (t.text === '+' || t.text === '-')) {
        this.pos += 1;
        const right = this.parseTerm();
        left = t.text === '+' ? radAdd(left, right) : radSub(left, right);
      } else break;
    }
    return left;
  }

  private parseTerm(): Rad {
    let left = this.parseUnary();
    for (;;) {
      const t = this.peek();
      if (t?.kind === 'op' && (t.text === '*' || t.text === '/')) {
        this.pos += 1;
        const right = this.parseUnary();
        if (t.text === '*') left = radMul(left, right);
        else {
          if (radIsZero(right)) throw new ExprError(tr('Деление на нуль'));
          const q = radDiv(left, right);
          if (q === null) throw new ExprError(tr('Площадка не умеет вычислять такое частное. Попробуйте упростить выражение.'));
          left = q;
        }
      } else if (this.startsAtom(t)) {
        // Implicit multiplication: 2√3, 3(1+2), 2cos(60)
        const right = this.parseUnary();
        left = radMul(left, right);
      } else break;
    }
    return left;
  }

  private startsAtom(t: Token | undefined): boolean {
    if (!t) return false;
    if (t.kind === 'number' || t.kind === 'lparen') return true;
    if (t.kind === 'ident') return true;
    if (t.kind === 'op' && t.text === '√') return true;
    return false;
  }

  private parseUnary(): Rad {
    const t = this.peek();
    if (t?.kind === 'op' && (t.text === '+' || t.text === '-')) {
      this.pos += 1;
      const value = this.parseUnary();
      return t.text === '-' ? radNeg(value) : value;
    }
    return this.parsePower();
  }

  private parsePower(): Rad {
    const base = this.parseAtom();
    const t = this.peek();
    if (t?.kind === 'op' && t.text === '^') {
      this.pos += 1;
      const exponent = this.parseUnary();
      const asRat = radAsRatStrict(exponent, tr('Показатель степени должен быть целым числом'));
      if (!ratIsInt(asRat)) throw new ExprError(tr('Показатель степени должен быть целым числом'));
      const k = Number(asRat.n);
      if (k < 0) {
        const q = radDiv(RAD_ONE, radPow(base, -k));
        if (q === null) throw new ExprError(tr('Площадка не умеет вычислять такую степень. Попробуйте упростить выражение.'));
        return q;
      }
      return radPow(base, k);
    }
    if (t?.kind === 'op' && (t.text === '^2' || t.text === '^3')) {
      this.pos += 1;
      return radPow(base, t.text === '^2' ? 2 : 3);
    }
    return base;
  }

  private parseAtom(): Rad {
    const t = this.peek();
    if (!t) throw new ExprError(tr('Допишите выражение.'));

    if (t.kind === 'number') {
      this.pos += 1;
      return radFromRat(ratFromDecimalString(t.text));
    }

    if (t.kind === 'lparen') {
      this.pos += 1;
      const inner = this.parseExpr();
      const closing = this.peek();
      if (closing?.kind !== 'rparen') throw new ExprError(tr('Не хватает закрывающей скобки'));
      this.pos += 1;
      return inner;
    }

    if (t.kind === 'op' && t.text === '√') {
      this.pos += 1;
      const arg = this.parsePower();
      return applyFunction('sqrt', arg);
    }

    if (t.kind === 'ident') {
      const name = t.text;
      if (!FUNCTIONS.has(name)) {
        throw new ExprError(
          tr(
            'Неизвестное обозначение «{{0}}». Используйте числа и действия; из функций доступны sqrt(), abs(), sin(), cos(), tg(), ctg()',
            [t.text],
          ),
        );
      }
      this.pos += 1;
      const open = this.peek();
      if (open?.kind === 'lparen') {
        this.pos += 1;
        const arg = this.parseExpr();
        const closing = this.peek();
        if (closing?.kind !== 'rparen') throw new ExprError(tr('Не хватает закрывающей скобки'));
        this.pos += 1;
        return applyFunction(name, arg);
      }
      // Writing without parentheses is allowed: √3 is already parsed above, here it is sqrt 3, cos 30
      const arg = this.parsePower();
      return applyFunction(name, arg);
    }

    throw new ExprError(tr('Неожиданный символ «{{0}}»', [t.text]));
  }
}

/** Parsing a string into an exact number. Throws ExprError with a clear text. */
export function parseExact(text: string): Rad {
  const trimmed = text.trim();
  if (trimmed === '') throw new ExprError(tr('Введите число или выражение.'));
  const tokens = tokenize(trimmed);
  if (tokens.length === 0) throw new ExprError(tr('Введите число или выражение.'));
  return new Parser(tokens).parse();
}

export type ParseResult = { ok: true; value: Rad } | { ok: false; error: string };

export function tryParseExact(text: string): ParseResult {
  try {
    return { ok: true, value: parseExact(text) };
  } catch (error) {
    return { ok: false, error: error instanceof Error ? error.message : tr('Не удалось прочитать выражение') };
  }
}

/**
 * A language-independent form of the same expression — for storing in the document.
 *
 * The input is deliberately wide: a Russian teacher writes «2,5» and “sqrt(3)”, an English one
 * «2.5» and «sqrt(3)», and both are right. But in the saved file one and the same number
 * must not have a dozen spellings, and “sqrt(3)” in a document is unreadable for
 * someone who does not know Russian. So at the document boundary the notation is reduced to a common one:
 * ASCII separators and Latin function names.
 *
 * The √ sign and Unicode powers stay: that is mathematical notation, not language.
 * A string that does not parse is returned as is — fixing it is not done here,
 * but in the document validation, where the user can be told about it.
 */
export function canonicalExpression(text: string): string {
  const trimmed = text.trim();
  if (trimmed === '') return trimmed;
  let out = '';
  for (let i = 0; i < trimmed.length; i += 1) {
    const ch = trimmed[i];
    if (MINUS_CHARS.includes(ch)) {
      out += '-';
      continue;
    }
    if (TIMES_CHARS.includes(ch)) {
      out += '*';
      continue;
    }
    if (DIVIDE_CHARS.includes(ch)) {
      out += '/';
      continue;
    }
    if (ch === '[') {
      out += '(';
      continue;
    }
    if (ch === ']') {
      out += ')';
      continue;
    }
    // A comma is a decimal separator only between digits; elsewhere
    // it is an error anyway, and there is no point in silently spoiling it.
    if (ch === ',' && /[0-9]/.test(trimmed[i - 1] ?? '') && /[0-9]/.test(trimmed[i + 1] ?? '')) {
      out += '.';
      continue;
    }
    out += ch;
  }
  return out.replace(/корень/gi, 'sqrt');
}
