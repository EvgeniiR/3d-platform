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
