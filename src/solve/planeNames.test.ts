import { describe, expect, it } from 'vitest';
import { v3int, type V3 } from '../math/vec3';
import { LIBRARY } from '../tasks/library';
import { libraryInput } from '../tasks/libraryCorpus.testSupport';
import { namedPlane, planeLabel } from './planeNames';
import { solve } from './solvers';
import type { Pt, SolutionStep, TaskKind, SolveInput } from './types';

/** The four corners of a unit square, named A–D in a cycle. */
const corner: V3[] = [v3int(0, 0, 0), v3int(1, 0, 0), v3int(1, 1, 0), v3int(0, 1, 0)];
const point = (name: string, at: V3): Pt => ({ id: name, name, position: at });
const [A, B, C, D] = ['A', 'B', 'C', 'D'].map((name, i) => point(name, corner[i]));

describe('planeLabel', () => {
  it('writes a triangle in the order the task names it, whichever way round', () => {
    const triangle = corner.slice(0, 3);
    for (const order of [
      [A, B, C],
      [C, B, A],
      [B, C, A],
      [A, C, B],
    ]) {
      expect(planeLabel(triangle, { planeNames: [order] })?.display).toBe(order.map((p) => p.name).join(''));
    }
  });

  it('takes a quadrilateral named in a rotation or a reflection of its cycle', () => {
    for (const order of [
      [A, B, C, D],
      [C, D, A, B],
      [D, C, B, A],
      [B, A, D, C],
    ]) {
      expect(planeLabel(corner, { planeNames: [order] })?.display).toBe(order.map((p) => p.name).join(''));
    }
  });

  it('refuses a quadrilateral named out of cyclic order, and a name with other corners', () => {
    expect(planeLabel(corner, { planeNames: [[A, C, B, D]] })).toBeNull();
    expect(planeLabel(corner, { planeNames: [[A, B, C]] })).toBeNull();
    expect(planeLabel(corner.slice(0, 3), { planeNames: [[A, B, D]] })).toBeNull();
  });

  it('prefers the first source that applies, and passes over one that does not', () => {
    expect(
      planeLabel(corner, {
        planeNames: [
          [D, C, B, A],
          [A, B, C, D],
        ],
      })?.display,
    ).toBe('DCBA');
    expect(
      planeLabel(corner, {
        planeNames: [
          [A, C, B, D],
          [B, C, D, A],
        ],
      })?.display,
    ).toBe('BCDA');
  });

  it('is null when nothing names the face', () => {
    expect(planeLabel(corner, {})).toBeNull();
    expect(namedPlane(corner, [])).toBeNull();
  });
});

/** Every step's text: what a reader of the solution sees. */
const SUBSCRIPT = '₀₁₂₃₄₅₆₇₈₉';
const text = (steps: readonly SolutionStep[]): string =>
  steps
    .map((step) => `${step.title}\n${step.lines.join('\n')}\n${step.note}`)
    .join('\n')
    // Formulas write A₁ as A_{1}; the sentence around them as A₁. One spelling to search in.
    .replace(/_\{(\d)\}/g, (_match, digit: string) => SUBSCRIPT[Number(digit)]);

function named(id: string, names: string[]): SolveInput {
  const task = LIBRARY.find((candidate) => candidate.id === id)!;
  const { input } = libraryInput(task);
  const at = (name: string): Pt => input.allPoints!.find((p) => p.name === name)!;
  return { ...input, planeNames: [names.map(at)] };
}

describe("a face the task names is written in the task's order, in every method", () => {
  it('preserves the named face while the coordinate claim uses its defining triple', () => {
    const input = named('supplement1-cube-proof-planes-add1-bcc1', ['A', 'D', 'D1', 'A1']);
    const outcome = solve('prove-planes-parallel', { ...input, method: 'coordinate' });
    if (!outcome.ok) throw new Error(outcome.error);
    const shown = text(outcome.solution.steps);
    const face = input.planeNames![0];
    expect(
      planeLabel(
        face.map((point) => point.position),
        input,
      )?.display,
    ).toBe('ADD₁A₁');
    expect(outcome.solution.answerText).toContain('ADD₁');
    expect(shown).not.toContain('AA₁D₁D');
    expect(outcome.solution.answerText).toContain('BCC₁');
    const synthetic = solve('prove-planes-parallel', { ...input, method: 'synthetic' });
    expect(synthetic.ok).toBe(true);
    if (!synthetic.ok) throw Error(synthetic.error);
    expect(synthetic.diagnostics?.kind).toBe('semantic-proof');
    expect(synthetic.solution.answerText).toContain('ADD₁');
    expect(synthetic.solution.answerText).toContain('BCC₁');
    expect(text(synthetic.solution.steps)).not.toContain('AA₁D₁D');
  });

  it('the trace method', () => {
    const input = named('cube-section-triangle', ['A', 'B', 'B1', 'A1']);
    const at = (name: string): Pt => input.allPoints!.find((p) => p.name === name)!;
    const outcome = solve('section', { ...input, method: 'traces', slots: { plane: [at('A'), at('B'), at('B1')] } });
    if (!outcome.ok) throw new Error(outcome.error);
    expect(text(outcome.solution.steps)).toContain('ABB₁A₁');
  });

  it('the coordinate argument of a surface', () => {
    for (const method of ['coordinate', 'synthetic'] as const) {
      const input = named('prism6-volume', ['D1', 'C1', 'B1', 'A1', 'F1', 'E1']);
      const kind: TaskKind = 'solid-surface-area';
      const outcome = solve(kind, { ...input, method });
      if (!outcome.ok) throw new Error(`${method}: ${outcome.error}`);
      // Six corners are written out in full, in the order the task gave them.
      expect(text(outcome.solution.steps), method).toContain('D₁C₁B₁A₁F₁E₁');
    }
  });
});

describe('a section whose plane the task names by its corners', () => {
  it('is written in that order by every method', () => {
    // «BDA₁» is the plane field; the cut's own traversal starts elsewhere.
    for (const method of ['coordinate', 'traces', 'synthetic'] as const) {
      const task = LIBRARY.find((candidate) => candidate.id === 'cube-section-triangle')!;
      const { input } = libraryInput(task);
      const outcome = solve('section', { ...input, method });
      if (!outcome.ok) throw new Error(`${method}: ${outcome.error}`);
      const shown = text(outcome.solution.steps);
      // The coordinate argument names the section in the task's order too; its vectors start from the corner
      // the checked proof is canonical in (the proof does not depend on how the plane was written).
      expect(shown, method).toContain('BDA₁');
      expect(shown, method).not.toContain('DBA₁');
      if (method === 'coordinate') expect(shown, method).not.toContain('A₁BD');
    }
  });
});
