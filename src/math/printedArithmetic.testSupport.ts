/** Test-only oracle: evaluate the arithmetic tree that KaTeX actually presents. */
import katex from 'katex';
import { Window } from 'happy-dom';
interface MathNode {
  localName: string;
  textContent: string | null;
  children: ArrayLike<MathNode>;
}
type Token = number | string | { power: number };
const document = new Window().document;
export function printedArithmetic(tex: string, variables: Record<string, number> = {}): number {
  const holder = document.createElement('div');
  holder.innerHTML = katex.renderToString(tex, { output: 'mathml', throwOnError: true });
  const root = holder.querySelector('math') as unknown as MathNode;
  const evaluate = (node: MathNode): number => {
    const children = Array.from(node.children);
    switch (node.localName.toLowerCase()) {
      case 'mn':
        return Number(node.textContent?.replace(',', '.'));
      case 'mi': {
        const name = node.textContent ?? '';
        if (name === 'π') return Math.PI;
        if (name in variables) return variables[name];
        throw Error(`Non-arithmetic identifier ${name}`);
      }
      case 'mfrac':
        return evaluate(children[0]) / evaluate(children[1]);
      case 'msup':
        return evaluate(children[0]) ** evaluate(children[1]);
      case 'msqrt':
        return Math.sqrt(sequence(children));
      case 'semantics':
        return evaluate(children[0]);
      case 'math':
      case 'mrow':
      case 'mstyle':
      case 'mpadded':
        return sequence(children);
      default:
        throw Error(`Unsupported MathML arithmetic node ${node.localName}`);
    }
  };
  const sequence = (nodes: MathNode[]): number => {
    const tokens: Token[] = nodes
      .filter((n) => n.localName !== 'mspace' && !(n.localName === 'mtext' && !(n.textContent ?? '').trim()))
      .flatMap((n): Token[] => {
        const children = Array.from(n.children);
        if (n.localName === 'msup' && children[0]?.localName === 'mo' && children[0].textContent === ')')
          return [')', { power: evaluate(children[1]) }];
        return [n.localName === 'mo' ? (n.textContent ?? '') : evaluate(n)];
      });
    let at = 0;
    const atom = (): number => {
      const token = tokens[at++];
      if (typeof token === 'number') return token;
      if (token === '−' || token === '-') return -atom();
      if (token === '+') return atom();
      if (token === '(') {
        const value = sum();
        if (tokens[at++] !== ')') throw Error('Unclosed arithmetic parentheses');
        const next = tokens[at];
        if (typeof next === 'object') {
          at++;
          return value ** next.power;
        }
        return value;
      }
      throw Error(`Unexpected arithmetic atom ${token}`);
    };
    // A colon divides: it is how the platform writes a quotient whose parts are themselves
    // fractions, and how a Russian textbook writes division everywhere else.
    const product = (): number => {
      let value = atom();
      while (at < tokens.length && !['+', '−', '-', ')'].includes(String(tokens[at]))) {
        const op = tokens[at];
        if (op === '·' || op === '⋅' || op === '×' || op === '⁢') {
          at++;
          value *= atom();
        } else if (op === '/' || op === ':' || op === '∶') {
          at++;
          value /= atom();
        } else value *= atom();
      }
      return value;
    };
    const sum = (): number => {
      let value = product();
      while (at < tokens.length && ['+', '−', '-'].includes(String(tokens[at]))) {
        const op = tokens[at++];
        const term = product();
        value += op === '+' ? term : -term;
      }
      return value;
    };
    const value = sum();
    if (at !== tokens.length) throw Error(`Unconsumed arithmetic tokens ${tokens.slice(at)}`);
    return value;
  };
  return evaluate(root);
}

const tryPrinted = (tex: string): number | null => {
  try {
    return printedArithmetic(tex.trim());
  } catch {
    return null;
  }
};
const agree = (a: number, b: number) => Math.abs(a - b) < 1e-8 * Math.max(1, Math.abs(a), Math.abs(b));
/** A row of the board with its aligned wrapping removed, so that a wrapped expression reads as one. */
const flatRow = (line: string) => line.replace(/\\\\&\\quad/g, '').replace(/\\(?:begin|end)\{aligned\}|\\\\|&|\{\}/g, '');

/** Normalize wrapped rows and split independent equalities printed on the same row. */
export function printedClauses(line: string): string[][] {
  return flatRow(line)
    .split(/,?\\(?:qquad|quad)/)
    .map((clause) => clause.split('=').map((part) => part.trim()));
}

/** Compare numeric neighbors of a chain and the results of rows with the same symbolic left-hand side. */
export function printedEqualities(lines: readonly string[]): { a: number; b: number; line: string }[] {
  const equalities: { a: number; b: number; line: string }[] = [];
  const last = new Map<string, { value: number; line: string }>();
  for (const line of lines) {
    const clauses = printedClauses(line);
    for (const parts of clauses) {
      const values = parts.map(tryPrinted);
      for (let i = 1; i < values.length; i++) {
        const a = values[i - 1];
        const b = values[i];
        if (a !== null && b !== null) equalities.push({ a, b, line });
      }
      const symbol = parts[0];
      // A row can introduce a local parameter or an equation for one plane.
      // Compare across such rows only when a square and its root name the same quantity.
      const squared = /^\\left\((.+)\\right\)\^2$/.exec(symbol);
      if (clauses.length > 1 && !(squared && clauses.some(([left]) => left === squared[1]))) continue;
      const value = parts.length > 1 && /[A-Za-z]/.test(symbol.replace(/\\[a-z]+/g, '')) ? values.at(-1) : null;
      if (value == null) continue;
      const previous = last.get(symbol);
      if (previous) equalities.push({ a: previous.value, b: value, line: previous.line + '  <>  ' + line });
      last.set(symbol, { value, line });
    }
  }
  return equalities;
}

export function printedChainFailures(lines: readonly string[]): string[] {
  const failures = printedEqualities(lines).filter(({ a, b }) => !agree(a, b));
  return [...new Set(failures.map(({ line }) => line))];
}
