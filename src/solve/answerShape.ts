/**
 * The shape of a printed answer: what kind of expression it is and how heavy its numbers are.
 *
 * The solvers print an answer as TeX (`Solution.answerTex`, plus `answerText` for a question
 * answered in words); the structured value is not kept. Two answers of one task are of equal
 * difficulty for a student when they have the same shape and numbers of the same size — «6» and
 * «√155/7» are not. This module reads that shape back from the text. It parses only the grammar
 * our own formatters write (`radToTex`, `angleAnswer`, `piValueTex`, `planeEquationTex`, the
 * ratio and word answers); it is not a general TeX reader, and a string outside that grammar
 * comes out as `'unknown'` instead of a guess (D-069), which the caller treats as a refusal.
 *
 * The shape is computed on the answer without a unit or a scale (the solution is requested with
 * the plain quantity), so it does not depend on the interface language.
 */

/** Everything the class generator compares: the kind of expression and the largest number in it. */
export interface AnswerShape {
  /**
   * A structural code: `rational`, `radical`, `pi`, `fraction·pi`,
   * `sum(integer+radical)`, `arccos(fraction)`, `degrees`, `ratio`, `plane-equation`, `words` …
   * A negative value carries the prefix `neg:`. `unknown` — outside the grammar.
   */
  kind: string;
  /**
   * The class before the merge of classes a student does not tell apart: `integer` and `fraction` stay two
   * (both are `rational` in `kind`), `radical` and `fraction(radical)` stay two (both `radical`). Equal to
   * `kind` for every answer that is not merged.
   */
  fine: string;
  /** The most digits in one numeral: numerator, denominator, coefficient or radicand. */
  height: number;
}

type Node =
  | { t: 'int'; digits: string }
  | { t: 'pi' }
  | { t: 'sqrt'; inner: Node }
  | { t: 'frac'; num: Node; den: Node }
  | { t: 'mul'; factors: Node[] }
  | { t: 'sum'; terms: { sign: '+' | '-'; node: Node }[] };

class Unreadable extends Error {}

/** A recursive descent over the value grammar; any unexpected character makes the answer unreadable. */
class ValueParser {
  private position = 0;
  maxDigits = 0;

  constructor(private readonly text: string) {}

  parseAll(): { node: Node; negative: boolean } {
    const negative = this.text[this.position] === '-';
    if (negative) this.position += 1;
    const node = this.expression();
    if (this.position !== this.text.length) throw new Unreadable();
    return { node, negative };
  }

  private peek(): string | undefined {
    return this.text[this.position];
  }

  private expression(): Node {
    const terms: { sign: '+' | '-'; node: Node }[] = [{ sign: '+', node: this.term() }];
    for (let next = this.peek(); next === '+' || next === '-'; next = this.peek()) {
      this.position += 1;
      terms.push({ sign: next, node: this.term() });
    }
    return terms.length === 1 ? terms[0].node : { t: 'sum', terms };
  }

  private term(): Node {
    const factors: Node[] = [];
    for (let next = this.peek(); next !== undefined && next !== '+' && next !== '-' && next !== '}' && next !== ')'; next = this.peek()) {
      factors.push(this.factor());
    }
    if (factors.length === 0) throw new Unreadable();
    return factors.length === 1 ? factors[0] : { t: 'mul', factors };
  }

  private literal(word: string): boolean {
    if (!this.text.startsWith(word, this.position)) return false;
    this.position += word.length;
    return true;
  }

  private expect(char: string): void {
    if (this.peek() !== char) throw new Unreadable();
    this.position += 1;
  }

  private group(): Node {
    this.expect('{');
    const inner = this.expression();
    this.expect('}');
    return inner;
  }

  private factor(): Node {
    const next = this.peek();
    if (next !== undefined && /[0-9]/.test(next)) {
      let digits = '';
      while (this.peek() !== undefined && /[0-9]/.test(this.peek()!)) {
        digits += this.peek();
        this.position += 1;
      }
      this.maxDigits = Math.max(this.maxDigits, digits.length);
      return { t: 'int', digits };
    }
    if (this.literal('\\dfrac') || this.literal('\\frac')) {
      const num = this.group();
      const den = this.group();
      return { t: 'frac', num, den };
    }
    if (this.literal('\\sqrt')) return { t: 'sqrt', inner: this.group() };
    if (this.literal('\\pi')) return { t: 'pi' };
    if (next === '(') {
      this.position += 1;
      const inner = this.expression();
      this.expect(')');
      return inner;
    }
    throw new Unreadable();
  }
}

function labelOf(node: Node): string {
  switch (node.t) {
    case 'int':
      return 'integer';
    case 'pi':
      return 'pi';
    case 'sqrt':
      return node.inner.t === 'int' ? 'radical' : `radical(${labelOf(node.inner)})`;
    case 'frac': {
      const num = labelOf(node.num);
      const den = labelOf(node.den);
      if (num === 'integer' && den === 'integer') return 'fraction';
      return `fraction(${num === 'integer' ? '' : num}${den === 'integer' ? '' : `/${den}`})`;
    }
    case 'mul': {
      // A whole coefficient does not change what the product looks like: 12π and 3√2 are a «pi» and a «radical».
      const kept = node.factors.map(labelOf).filter((label) => label !== 'integer');
      return kept.length === 0 ? 'integer' : kept.join('·');
    }
    case 'sum':
      return `sum(${node.terms.map((term, index) => `${index === 0 && term.sign === '+' ? '' : term.sign}${labelOf(term.node)}`).join('')})`;
  }
}

/** The text without everything that is neither part of the value nor a name: spacing and sizing commands. */
function compact(text: string): string {
  return text.replace(/\\left|\\right|\\,|\\ |\\!|\\;|\\quad/g, '').replace(/\s+/g, '');
}

/** Index of the first occurrence of `needle` outside every brace group, or -1. */
function topLevelIndex(text: string, needle: string): number {
  let depth = 0;
  for (let index = 0; index < text.length; index += 1) {
    const char = text[index];
    if (char === '{') depth += 1;
    else if (char === '}') depth -= 1;
    else if (depth === 0 && text.startsWith(needle, index)) return index;
  }
  return -1;
}

/** The longest run of digits outside subscripts, which carry names, and outside the degree mark. */
function digitHeight(text: string): number {
  const bare = text.replace(/_\{[^}]*\}/g, '').replace(/\^\\circ|\^\{\\prime\}/g, '');
  return Math.max(0, ...(bare.match(/[0-9]+/g) ?? []).map((run) => run.length));
}

/**
 * The classes a student does not tell apart: a whole number and a fraction are both a rational answer, and
 * `k√m` and `p√m/q` are both a rational multiple of one root (the radicand may differ). Applied to the
 * answer itself, and to the tangent inside arctg; the argument of an inverse sine or cosine, a multiple of π and the terms of a
 * sum keep the finer classes.
 */
function merged(label: string): string {
  if (label === 'integer' || label === 'fraction') return 'rational';
  if (label === 'fraction(radical)') return 'radical';
  return label;
}

function parseValue(text: string, merge = false): AnswerShape | null {
  const parser = new ValueParser(text);
  try {
    const { node, negative } = parser.parseAll();
    const label = labelOf(node);
    const sign = negative ? 'neg:' : '';
    return { kind: `${sign}${merge ? merged(label) : label}`, fine: `${sign}${label}`, height: parser.maxDigits };
  } catch (error) {
    if (error instanceof Unreadable) return null;
    throw error;
  }
}

const ANGLE_FUNCTIONS = /^\\operatorname\{(arccos|arcsin|arctg)\}\((.*)\)$/;
const DEGREES = /^(-?\d+)\^\\circ(?:(\d+)\^\{\\prime\})?$/;
const RATIO = /^(\d+):(\d+)$/;
const PLANE_LEFT = /^[-+0-9xyzXYZ]+$/;

/** What a step of a solution needs to know about one numeral value: whether it is rational, and how heavy its numbers are. */
export interface ValueReading {
  /** A whole number or a fraction (also a sum or product of them): no root, no π. */
  rational: boolean;
  /** The most digits in one numeral of the value. */
  height: number;
}

/**
 * A root of a sum of whole numbers that is not yet carried out, as in √(25+144): the line has not
 * said yet whether the value is whole, so it is not read as a value of its own.
 */
function hasUncarriedRadicand(node: Node): boolean {
  switch (node.t) {
    case 'sqrt':
      return (node.inner.t === 'sum' && onlyWholeNumbers(node.inner)) || hasUncarriedRadicand(node.inner);
    case 'frac':
      return hasUncarriedRadicand(node.num) || hasUncarriedRadicand(node.den);
    case 'mul':
      return node.factors.some(hasUncarriedRadicand);
    case 'sum':
      return node.terms.some((term) => hasUncarriedRadicand(term.node));
    default:
      return false;
  }
}

function onlyWholeNumbers(node: Node): boolean {
  switch (node.t) {
    case 'int':
      return true;
    case 'frac':
      return onlyWholeNumbers(node.num) && onlyWholeNumbers(node.den);
    case 'mul':
      return node.factors.every(onlyWholeNumbers);
    case 'sum':
      return node.terms.every((term) => onlyWholeNumbers(term.node));
    default:
      return false;
  }
}

function isRationalNode(node: Node): boolean {
  switch (node.t) {
    case 'int':
      return true;
    case 'pi':
    case 'sqrt':
      return false;
    case 'frac':
      return isRationalNode(node.num) && isRationalNode(node.den);
    case 'mul':
      return node.factors.every(isRationalNode);
    case 'sum':
      return node.terms.every((term) => isRationalNode(term.node));
  }
}

/**
 * Reads one exact value written in a formula line (the text between two equals signs): a whole number, a fraction, a
 * root, a multiple of π, a sum of these. Anything else — a letter, a power, a product written with a dot, an angle — is
 * not a value of this grammar and gives `null`, which the caller counts as «not classified» instead of guessing (D-069).
 * An approximate tail «≈ 4,899» is dropped, as in `answerShape`.
 */
export function readValue(tex: string): ValueReading | null {
  const body = compact(tex);
  const approx = topLevelIndex(body, '\\approx');
  const exact = approx >= 0 ? body.slice(0, approx) : body;
  const parser = new ValueParser(exact);
  try {
    const { node } = parser.parseAll();
    if (hasUncarriedRadicand(node)) return null;
    return { rational: isRationalNode(node), height: parser.maxDigits };
  } catch (error) {
    if (error instanceof Unreadable) return null;
    throw error;
  }
}

/**
 * Classifies an answer. `words` is the answer in words, when the question has one (`Solution.answerText`):
 * the answer is then a statement of facts, and its shape is that of the sentence with the numbers blanked.
 */
export function answerShape(tex: string, words?: string): AnswerShape {
  const height = digitHeight(tex);
  const plain = (kind: string, size = height): AnswerShape => ({ kind, fine: kind, height: size });
  if (words !== undefined) return plain(`words:${words.replace(/[0-9]+/g, '#')}`);

  // The approximate tail «≈ 4,899» is a rendering of the exact value in front of it, not a part of the shape.
  const body = compact(tex);
  const approx = topLevelIndex(body, '\\approx');
  const exact = approx >= 0 ? body.slice(0, approx) : body;

  const equals = topLevelIndex(exact, '=');
  if (equals < 0) return plain('unknown');
  const left = exact.slice(0, equals);
  const right = exact.slice(equals + 1);

  if (right === '0' && PLANE_LEFT.test(left) && /[xyzXYZ]/.test(left)) {
    const coefficients = left.match(/[0-9]+/g) ?? [];
    return plain('plane-equation', Math.max(0, ...coefficients.map((run) => run.length)));
  }

  const ratio = RATIO.exec(right);
  if (ratio && topLevelIndex(left, ':') >= 0) return plain('ratio', Math.max(ratio[1].length, ratio[2].length));

  const degrees = DEGREES.exec(right);
  if (degrees) return plain(`${degrees[1].startsWith('-') ? 'neg:' : ''}degrees`, degrees[1].replace('-', '').length);

  const angle = ANGLE_FUNCTIONS.exec(right);
  if (angle) {
    // The tangent of an angle is the one function whose argument a student reads as «a rational number»: arctg 2 and
    // arctg 3/4 are equally easy (the answer form of `preferredAngle` picks arctg exactly when the tangent is rational,
    // and a whole tangent is rare). The sine and the cosine keep the finer classes: arcsin 1/2 and arcsin 3/5 differ.
    const inner = parseValue(angle[2], angle[1] === 'arctg');
    return inner ? plain(`${angle[1]}(${inner.kind})`, inner.height) : plain('unknown');
  }

  return parseValue(right, true) ?? plain('unknown');
}
