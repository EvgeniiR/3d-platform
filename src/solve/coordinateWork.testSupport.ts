/**
 * The visible operation work of a printed coordinate explanation, read back from its lines.
 *
 * Test support only. The inventory is independent of the solvers that print the lines: it recognises a
 * closed set of displayed operations (a vector difference, a cross product written as a determinant or
 * as a product of two vectors, a mixed product as a third-order determinant, a dot product and a squared
 * norm written out component by component) and prices each by the scalar operations a teacher performs
 * to read it. A repeat is the same operation on the same operands: a vector difference is the same when
 * its two points are, whatever the direction; a cross product is the same when its operand rows are, up
 * to order and sign; equal values from unrelated sources are never a repeat of a difference.
 */
import type { SolutionStep } from './types';

export type PrintedOperationKind = 'difference' | 'cross' | 'triple' | 'dot' | 'norm';

/** Scalar operations of the displayed expansion: subtractions, products, squares and sums. */
export const OPERATION_COST: Readonly<Record<PrintedOperationKind, number>> = Object.freeze({
  difference: 3,
  cross: 9,
  triple: 14,
  dot: 5,
  norm: 5,
});

export interface PrintedOperation {
  readonly kind: PrintedOperationKind;
  /** Operand identity: points for a difference with a named source, the printed rows otherwise. */
  readonly key: string;
  readonly step: string;
  /** Row of the step that carries the operation (the line that shows its operands). */
  readonly row: number;
  /** Operand rows of a cross or mixed product, as printed. */
  readonly rows?: readonly string[];
}

export interface RepeatedOperation {
  readonly kind: PrintedOperationKind | 'triple-over-cross';
  readonly key: string;
  readonly first: string;
  readonly again: string;
}

export interface CoordinateWork {
  readonly operations: readonly PrintedOperation[];
  readonly counts: Readonly<Record<PrintedOperationKind, number>>;
  readonly cost: number;
  /** An operation whose key was already printed earlier in the solution. */
  readonly repeats: readonly RepeatedOperation[];
  /**
   * A mixed product written as a determinant whose two rows are the operands of a cross product printed
   * before it: the cross product's vector is a row of the mixed product's expansion already.
   */
  readonly reusableTriples: readonly RepeatedOperation[];
  readonly repeatedCost: number;
}

const POINT = String.raw`[A-Z](?:_\{\d+\})?`;
const ARROW = new RegExp(String.raw`^\\overrightarrow\{(${POINT})(${POINT})\}$`);
const DIFFERENCE = new RegExp(String.raw`^(${POINT})-(${POINT})$`);
const DETERMINANT = /\\begin\{vmatrix\}(.*?)\\end\{vmatrix\}/s;
const CROSS_HEAD = /^\\vec\{?i\}?\s*&\s*\\vec\{?j\}?\s*&\s*\\vec\{?k\}?\s*\\\\/;

/** Split at the top-level occurrences of one separator, ignoring braces and \left...\right groups. */
function splitTop(text: string, separator: '=' | '\\cdot' | '\\times'): string[] {
  const parts: string[] = [];
  let depth = 0,
    from = 0;
  for (let at = 0; at < text.length; at++) {
    if (text.startsWith('\\left', at)) depth++;
    else if (text.startsWith('\\right', at)) depth--;
    else if (text[at] === '{') depth++;
    else if (text[at] === '}') depth--;
    else if (depth === 0 && text.startsWith(separator, at) && !(separator === '=' && /[<>\\!]/.test(text[at - 1] ?? ''))) {
      parts.push(text.slice(from, at).trim());
      at += separator.length - 1;
      from = at + 1;
    }
  }
  parts.push(text.slice(from).trim());
  return parts;
}

/** A parenthesised triple written with \left( ... \right) and two top-level semicolons. */
function isTriple(text: string): boolean {
  if (!text.startsWith('\\left(') || !text.endsWith('\\right)')) return false;
  let depth = 0,
    semicolons = 0;
  for (let at = 0; at < text.length; at++) {
    if (text.startsWith('\\left(', at)) {
      depth++;
      at += 5;
    } else if (text.startsWith('\\right)', at)) {
      depth--;
      at += 6;
      if (depth === 0 && at < text.length - 1) return false;
    } else if (text[at] === ';' && depth === 1) semicolons++;
  }
  return depth === 0 && semicolons === 2;
}

const flat = (line: string): string =>
  line
    .replace(/\\begin\{aligned\}|\\end\{aligned\}|\{\}/g, '')
    .replace(/\\\\/g, ' ')
    .replace(/&/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
const norm = (row: string): string => row.replace(/\s+/g, '');

/** The directed pair of an arrow is canonical by its two names; the sign records which way it was written. */
function pairKey(a: string, b: string): { key: string; sign: 1 | -1 } {
  return a <= b ? { key: `${a}${b}`, sign: 1 } : { key: `${b}${a}`, sign: -1 };
}

export function printedCoordinateOperations(steps: readonly Pick<SolutionStep, 'id' | 'lines'>[]): PrintedOperation[] {
  const found: PrintedOperation[] = [];
  // A cross product written as `\vec w = AB \times AC` before its determinant names its operands.
  const named = new Map<string, string>();
  // A symbol bound to a printed vector difference stands for that source-bound pair.
  const symbols = new Map<string, string>();
  for (const step of steps)
    step.lines.forEach((line, row) => {
      const matrix = DETERMINANT.exec(line);
      const head = (line.slice(0, matrix?.index ?? 0) || '').replace(/=\s*$/, '');
      if (matrix) {
        const cells = matrix[1].replace(/\\left|\\right/g, (token) => token);
        if (CROSS_HEAD.test(cells)) {
          const body = cells.replace(CROSS_HEAD, '').split('\\\\').map(norm);
          if (body.length === 2) {
            const sources = flat(head)
              .split('=')
              .map((part) => named.get(part.trim()))
              .find((value) => value);
            found.push({
              kind: 'cross',
              key: sources ?? `rows:${[...body].sort().join('|')}`,
              step: step.id,
              row,
              rows: body,
            });
          }
        } else {
          const body = cells.split('\\\\').map(norm);
          if (body.length === 3) found.push({ kind: 'triple', key: `rows:${[...body].sort().join('|')}`, step: step.id, row, rows: body });
        }
        return;
      }
      const text = flat(line);
      const parts = splitTop(text, '=');
      if (parts.length < 2) return;
      const last = parts[parts.length - 1];
      // `\vec w = \overrightarrow{AB} \times \overrightarrow{AC}` names the operands of a determinant on the next row.
      for (const [at, part] of parts.entries()) {
        const operands = splitTop(part, '\\times').map((operand) => operand.replace(/\s+/g, ''));
        if (operands.length !== 2) continue;
        const keys = operands.map((operand) => {
          const arrow = ARROW.exec(operand);
          return arrow ? pairKey(arrow[1], arrow[2]).key : symbols.get(operand);
        });
        if (!keys[0] || !keys[1]) continue;
        const key = `cross:${[...keys].sort().join('|')}`;
        if (isTriple(last) && at < parts.length - 1) found.push({ kind: 'cross', key, step: step.id, row });
        else for (const symbol of parts.slice(0, at)) named.set(symbol.trim(), key);
      }
      for (const [at, part] of parts.entries()) {
        const arrow = ARROW.exec(part);
        if (!arrow || at === parts.length - 1 || !isTriple(last)) continue;
        const middle = parts.slice(at + 1, -1);
        if (middle.every((segment) => DIFFERENCE.test(segment.replace(/\s+/g, '')))) {
          const { key } = pairKey(arrow[1], arrow[2]);
          found.push({ kind: 'difference', key: `difference:${key}`, step: step.id, row });
          for (const symbol of parts.slice(0, at)) symbols.set(symbol.replace(/\s+/g, ''), key);
        }
      }
      const factors = splitTop(parts[0], '\\cdot');
      const vectorLike = (term: string) => /^(\\overrightarrow|\\vec|\\mathbf)/.test(term);
      if (factors.length === 2 && factors.every(vectorLike) && (last.match(/\\cdot/g) ?? []).length >= 3)
        found.push({ kind: 'dot', key: `rows:${[...factors].sort().join('|')}:${norm(last)}`, step: step.id, row });
      const squared = /^\\left\|(.+)\\right\|\^\{?2\}?$/.exec(parts[0]) ?? /^\d*[A-Za-z](?:_\{?[A-Za-z0-9]+\}?)*\^\{?2\}?$/.exec(parts[0]);
      const expansion = parts.find((part) => (part.match(/\^\{?2\}?/g) ?? []).length >= 2 && !isTriple(part));
      if (squared && expansion) found.push({ kind: 'norm', key: `norm:${parts[0]}:${norm(expansion)}`, step: step.id, row });
    });
  return found;
}

export function coordinateWork(steps: readonly Pick<SolutionStep, 'id' | 'lines'>[]): CoordinateWork {
  const operations = printedCoordinateOperations(steps);
  const counts = { difference: 0, cross: 0, triple: 0, dot: 0, norm: 0 };
  const seen = new Map<string, PrintedOperation>();
  const crosses: PrintedOperation[] = [];
  const repeats: RepeatedOperation[] = [];
  const reusableTriples: RepeatedOperation[] = [];
  let cost = 0,
    repeatedCost = 0;
  for (const operation of operations) {
    counts[operation.kind]++;
    cost += OPERATION_COST[operation.kind];
    const known = seen.get(`${operation.kind}:${operation.key}`);
    if (known) {
      repeats.push({ kind: operation.kind, key: operation.key, first: known.step, again: operation.step });
      repeatedCost += OPERATION_COST[operation.kind];
    } else seen.set(`${operation.kind}:${operation.key}`, operation);
    if (operation.kind === 'cross') crosses.push(operation);
    if (operation.kind === 'triple' && operation.rows) {
      const rows = operation.rows;
      const prior = crosses.find((cross) => {
        const used = [...(cross.rows ?? [])];
        return (
          used.length === 2 &&
          used.every((row) => rows.includes(row)) &&
          (used[0] !== used[1] || rows.filter((r) => r === used[0]).length > 1)
        );
      });
      if (prior) {
        reusableTriples.push({ kind: 'triple-over-cross', key: operation.key, first: prior.step, again: operation.step });
        repeatedCost += OPERATION_COST.triple - OPERATION_COST.dot;
      }
    }
  }
  return { operations, counts, cost, repeats, reusableTriples, repeatedCost };
}
