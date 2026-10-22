/** The printed-operation inventory reads source identity from the lines and never from equal values. */
import { describe, expect, it } from 'vitest';
import { coordinateWork, printedCoordinateOperations } from './coordinateWork.testSupport';

const step = (id: string, ...lines: string[]) => ({ id, lines });
const cross = (a: string, b: string) => `\\begin{vmatrix}\\vec{i} & \\vec{j} & \\vec{k}\\\\${a}\\\\${b}\\end{vmatrix}`;

describe('printed coordinate operations', () => {
  it('recognises vector differences by their points and ignores the direction they are written in', () => {
    const work = coordinateWork([
      step('a', '\\overrightarrow{AB} = \\left(1;\\ 0;\\ 0\\right)', '\\overrightarrow{AC}=C-A=\\left(0;\\ 1;\\ 0\\right)'),
      step('b', '\\overrightarrow{BA}=A-B=\\left(-1;\\ 0;\\ 0\\right)', '\\overrightarrow{DE}=\\left(1;\\ 0;\\ 0\\right)'),
    ]);
    expect(work.counts.difference).toBe(4);
    expect(work.repeats.map((repeat) => repeat.key)).toEqual(['difference:AB']);
  });
  it('does not take a dot product that mentions a vector for its definition', () => {
    const lines = ['\\overrightarrow{LK}\\cdot\\overrightarrow{KP_{1}}=\\left(-3\\right)\\cdot\\left(-3\\right)+0\\cdot0+0\\cdot3=9'];
    expect(printedCoordinateOperations([step('s', ...lines)]).map((operation) => operation.kind)).toEqual([]);
  });
  it('identifies a cross product by its operand rows up to order and sign, not by its result', () => {
    const rows = ['4 & 4 & 0', '0 & 4 & 4'];
    const work = coordinateWork([
      step('first', `\\vec{w_1} = \\overrightarrow{AC} \\times \\overrightarrow{BC_{1}}`, `\\vec{w_1} = ${cross(rows[0], rows[1])}`),
      step('second', `\\vec{w_2} = \\overrightarrow{BC_{1}} \\times \\overrightarrow{AC}`, `\\vec{w_2} = ${cross(rows[1], rows[0])}`),
      step('other', `\\vec{w_3} = \\overrightarrow{AD} \\times \\overrightarrow{BC_{1}}`, `\\vec{w_3} = ${cross('0 & 4 & 0', rows[1])}`),
    ]);
    expect(work.counts.cross).toBe(3);
    expect(work.repeats).toEqual([{ kind: 'cross', key: 'cross:AC|BC_{1}', first: 'first', again: 'second' }]);
  });
  it('names the operands of a symbolic cross product through the differences that define the symbols', () => {
    const work = coordinateWork([
      step(
        'plane',
        '\\mathbf u=\\overrightarrow{A_{1}B}=B-A_{1}=\\left(4;\\ 0;\\ -4\\right)',
        '\\mathbf v=\\overrightarrow{A_{1}D}=D-A_{1}=\\left(0;\\ 4;\\ -4\\right)',
        '\\mathbf m=\\mathbf u\\times \\mathbf v=\\left(16;\\ 16;\\ 16\\right)',
      ),
      step(
        'area',
        '\\overrightarrow{A_{1}B}=B-A_{1}=\\left(4;\\ 0;\\ -4\\right)',
        '\\overrightarrow{A_{1}D}=D-A_{1}=\\left(0;\\ 4;\\ -4\\right)',
        '\\mathbf w_{1}=\\overrightarrow{A_{1}B}\\times\\overrightarrow{A_{1}D}=\\left(16;\\ 16;\\ 16\\right)',
      ),
    ]);
    expect(work.repeats.map((repeat) => repeat.key).sort()).toEqual(['cross:A_{1}B|A_{1}D', 'difference:A_{1}B', 'difference:A_{1}D']);
  });
  it('reports a mixed product whose two rows are the operands of a printed cross product', () => {
    const work = coordinateWork([
      step('n', '\\vec{n} = \\vec{u} \\times \\vec{v}', `\\vec{n} = ${cross('6 & 0 & 0', '0 & 1 & 2')}`),
      step(
        'distance',
        `\\left(\\overrightarrow{AC}, \\vec{u}, \\vec{v}\\right) = \\begin{vmatrix}3 & 3 & 0\\\\6 & 0 & 0\\\\0 & 1 & 2\\end{vmatrix}`,
      ),
    ]);
    expect(work.counts).toMatchObject({ cross: 1, triple: 1 });
    expect(work.reusableTriples).toHaveLength(1);
    const unrelated = coordinateWork([
      step('n', `\\vec{n} = ${cross('6 & 0 & 0', '0 & 1 & 2')}`),
      step('distance', '\\left(a\\right) = \\begin{vmatrix}3 & 3 & 0\\\\5 & 0 & 0\\\\0 & 1 & 2\\end{vmatrix}'),
    ]);
    expect(unrelated.reusableTriples).toHaveLength(0);
  });
  it('counts the written-out dot product and squared norm once each', () => {
    const work = coordinateWork([
      step(
        's',
        '\\begin{aligned}\\vec{n_1} \\cdot \\vec{n_2}={}&0\\cdot0+0\\cdot3\\\\&+1\\cdot\\left(-1\\right)\\end{aligned}',
        '\\vec{n_1} \\cdot \\vec{n_2}=-1',
        '\\begin{aligned}\\left|\\vec{n_2}\\right|^{2}&=0^2+3^2\\\\&{}+\\left(-1\\right)^2\\end{aligned}',
        '\\left|\\vec{n_2}\\right|=\\sqrt{10}',
      ),
    ]);
    expect(work.counts).toEqual({ difference: 0, cross: 0, triple: 0, dot: 1, norm: 1 });
    expect(work.repeatedCost).toBe(0);
  });
});
