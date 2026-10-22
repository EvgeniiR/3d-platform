/**
 * Exact reader of the arithmetic subset of displayed TeX: integers and decimals, `+ - \cdot \times : ^`,
 * `\dfrac`/`\frac`, `\sqrt`, parentheses, and named quantities that the caller resolves against the checked proof.
 * It reads what a row says; it is not a theorem parser. A row it does not fully understand has no value (null)
 * and gets no verdict, so free prose can neither pass nor fail through it.
 */
import { radAdd, radDiv, radEq, radFromInt, radIsZero, radMul, radNeg, radPow, radSqrt, radSub, type Rad } from '../../math/rad';

/** A named quantity of the proof as the row may write it: the length itself, its square, or both. */
export interface NamedQuantity {
  readonly squared: Rad;
  readonly length?: Rad;
}
/** Maps a written name (`BC_{1}`, `d`) to the checked quantity it denotes; null when the name is not a quantity of the proof. */
export type QuantityResolver = (name: string) => NamedQuantity | null;

type Token =
  | { readonly kind: 'number'; readonly text: string }
  | { readonly kind: 'name'; readonly text: string }
  | { readonly kind: 'command'; readonly text: string }
  | { readonly kind: 'symbol'; readonly text: string };

const SPACING = /\\(?:left|right|big|Big|bigg|Bigg|displaystyle|,|;|:|!|ldots|dots)|\\ |~|&/g;
/** Letters of a name run: one capital with its subscript and primes, repeated (`BC_{1}`, `AA_{1}H`). */
const NAME = /^(?:[A-Za-z](?:_\{[0-9A-Za-z]+\}|_[0-9A-Za-z])?'*)+/;

function tokenize(tex: string): Token[] | null {
  const text = tex.replace(SPACING, ' ');
  const tokens: Token[] = [];
  let at = 0;
  while (at < text.length) {
    const rest = text.slice(at);
    const space = /^\s+/.exec(rest);
    if (space) {
      at += space[0].length;
      continue;
    }
    // A decimal comma never separates two terms of an arithmetic row.
    const number = /^[0-9]+\{,\}[0-9]+/.exec(rest) ?? /^[0-9]+(?:[.,][0-9]+)?/.exec(rest);
    if (number) {
      tokens.push({ kind: 'number', text: number[0].replace('{,}', '.').replace(',', '.') });
      at += number[0].length;
      continue;
    }
    const command = /^\\[A-Za-z]+/.exec(rest);
    if (command) {
      tokens.push({ kind: 'command', text: command[0] });
      at += command[0].length;
      continue;
    }
    const name = NAME.exec(rest);
    if (name) {
      tokens.push({ kind: 'name', text: name[0] });
      at += name[0].length;
      continue;
    }
    const symbol = rest[0];
    if ('{}()+-^:'.includes(symbol) || symbol === '−' || symbol === '·') {
      tokens.push({ kind: 'symbol', text: symbol === '−' ? '-' : symbol === '·' ? '\\cdot' : symbol });
      at += 1;
      continue;
    }
    return null;
  }
  return tokens;
}

function decimal(text: string): Rad {
  const [whole, fraction = ''] = text.split('.');
  const scale = 10n ** BigInt(fraction.length);
  const numerator = radFromInt(BigInt(whole + fraction));
  return fraction ? (radDiv(numerator, radFromInt(scale)) as Rad) : numerator;
}

class Reader {
  private at = 0;
  constructor(
    private readonly tokens: Token[],
    private readonly resolve: QuantityResolver | undefined,
    readonly leaves: string[],
  ) {}
  done(): boolean {
    return this.at >= this.tokens.length;
  }
  private peek(): Token | undefined {
    return this.tokens[this.at];
  }
  private take(): Token | undefined {
    return this.tokens[this.at++];
  }
  private is(token: Token | undefined, text: string): boolean {
    return !!token && (token.kind === 'symbol' || token.kind === 'command') && token.text === text;
  }
  private fail(): never {
    throw new Unreadable();
  }
  private expect(text: string): void {
    if (!this.is(this.take(), text)) this.fail();
  }
  expression(): Rad {
    let value = this.term();
    for (;;) {
      const token = this.peek();
      if (this.is(token, '+')) {
        this.take();
        value = radAdd(value, this.term());
      } else if (this.is(token, '-')) {
        this.take();
        value = radSub(value, this.term());
      } else return value;
    }
  }
  private startsFactor(token: Token | undefined): boolean {
    if (!token) return false;
    if (token.kind === 'number' || token.kind === 'name') return true;
    return this.is(token, '(') || this.is(token, '\\dfrac') || this.is(token, '\\frac') || this.is(token, '\\sqrt');
  }
  private term(): Rad {
    let value = this.factor();
    for (;;) {
      const token = this.peek();
      if (this.is(token, '\\cdot') || this.is(token, '\\times')) {
        this.take();
        value = radMul(value, this.factor());
      } else if (this.is(token, ':') || this.is(token, '\\div')) {
        this.take();
        value = this.divide(value, this.factor());
      } else if (this.startsFactor(token) && token!.kind !== 'number') {
        // A coefficient and the quantity it multiplies: `2\sqrt{3}`, `\dfrac{1}{2}AB`.
        value = radMul(value, this.factor());
      } else return value;
    }
  }
  private divide(a: Rad, b: Rad): Rad {
    if (radIsZero(b)) return this.fail();
    const quotient = radDiv(a, b);
    if (!quotient) this.fail();
    return quotient;
  }
  private factor(): Rad {
    if (this.is(this.peek(), '-')) {
      this.take();
      return radNeg(this.factor());
    }
    if (this.is(this.peek(), '+')) {
      this.take();
      return this.factor();
    }
    const base = this.atom();
    if (!this.is(this.peek(), '^')) return base.value;
    this.take();
    const exponent = this.argument();
    const power = this.integer(exponent);
    return this.power(base, power);
  }
  private integer(value: Rad): number {
    for (let n = 0; n <= 6; n++) if (radEq(value, radFromInt(n))) return n;
    return this.fail();
  }
  private power(base: { readonly value: Rad; readonly named?: NamedQuantity }, exponent: number): Rad {
    const quantity = base.named;
    if (!quantity) return radPow(base.value, exponent);
    if (exponent % 2 === 0) return radPow(quantity.squared, exponent / 2);
    const length = quantity.length ?? radSqrt(quantity.squared);
    if (!length) return this.fail();
    return radPow(length, exponent);
  }
  /** `{expr}` or one bare character: the two ways TeX takes an argument. */
  private argument(): Rad {
    const token = this.peek();
    if (this.is(token, '{')) {
      this.take();
      const value = this.expression();
      this.expect('}');
      return value;
    }
    if (token?.kind === 'number') {
      // TeX takes one character: `\dfrac13` is 1 over 3, so a bare integer argument gives up its first digit only.
      if (!/^[0-9]+$/.test(token.text)) return this.fail();
      const digit = token.text[0];
      if (token.text.length > 1) this.tokens[this.at] = { kind: 'number', text: token.text.slice(1) };
      else this.take();
      return radFromInt(Number(digit));
    }
    return this.fail();
  }
  private atom(): { readonly value: Rad; readonly named?: NamedQuantity } {
    const token = this.take();
    if (!token) return this.fail();
    if (token.kind === 'number') return { value: decimal(token.text) };
    if (token.kind === 'name') {
      const named = this.resolve?.(token.text) ?? null;
      this.leaves.push(token.text);
      if (!named) return this.fail();
      const length = named.length ?? radSqrt(named.squared);
      if (!length) return { value: named.squared, named };
      return { value: length, named };
    }
    if (this.is(token, '(')) {
      const value = this.expression();
      this.expect(')');
      return { value };
    }
    if (this.is(token, '\\dfrac') || this.is(token, '\\frac')) {
      const numerator = this.argument();
      const denominator = this.argument();
      return { value: this.divide(numerator, denominator) };
    }
    if (this.is(token, '\\sqrt')) {
      const value = this.argument();
      const root = radSqrt(value);
      if (!root) return this.fail();
      return { value: root };
    }
    return this.fail();
  }
}
class Unreadable extends Error {}

/** The exact value of one displayed term, with the names it mentions; null when any part is not understood. */
export function readTexQuantity(
  tex: string,
  resolve?: QuantityResolver,
): { readonly value: Rad; readonly names: readonly string[] } | null {
  const tokens = tokenize(tex);
  if (!tokens || !tokens.length) return null;
  const leaves: string[] = [];
  const reader = new Reader(tokens, resolve, leaves);
  try {
    const value = reader.expression();
    return reader.done() ? { value, names: leaves } : null;
  } catch {
    // Unreadable text and exact-arithmetic domain errors (a root of a negative number) give no value.
    return null;
  }
}

/** Whether a term is only numbers: no named quantity, so its value is the printed arithmetic itself. */
export function isNumericTerm(tex: string): boolean {
  const tokens = tokenize(tex);
  return !!tokens && tokens.length > 0 && tokens.every((token) => token.kind !== 'name');
}
