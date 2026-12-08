import { afterEach, describe, expect, it } from 'vitest';
import { setAppLocale } from '../i18n/locale';
import { v3int, vAdd } from '../math/vec3';
import { findLibraryTask } from '../tasks/library';
import { libraryInput } from '../tasks/libraryCorpus.testSupport';
import { assembleSolveInput } from '../tasks/taskSolveInput';
import { templateScene } from '../test/scenes';
import { solveLinesPosition } from './coordinateLengths';
import { solve } from './solvers';

afterEach(() => setAppLocale('ru'));

describe('common midpoints of native diagonals', () => {
  it.each(['supplement1-cube-diagonals-meet', 'supplement1-prism-ab1-a1b'])('gives both methods the same geometric answer for %s', (id) => {
    const entry = findLibraryTask(id)!;
    const { input } = libraryInput(entry);
    for (const method of ['coordinate', 'synthetic'] as const) {
      const result = solve(entry.kind, { ...input, method });
      if (!result.ok) throw new Error(result.error);
      expect(result.solution.answerText).toBe(entry.expectedText);
      expect(result.solution.answerTex).toBe(entry.expected);
      if (method === 'coordinate') {
        const substitution = result.solution.steps.find(({ id }) => id === 'meeting-point');
        expect(substitution?.lines).toContain('t=s=\\dfrac{1}{2}');
      }
    }
  });

  it('recognizes a renamed lateral face with reversed diagonals in a larger prism', () => {
    const scene = templateScene('prism', { n: '6', a: '7/2', h: '5', origin: 'vertex' });
    const names: Record<string, string> = { B: 'P', C: 'Q', B1: 'U2', C1: 'V3' };
    scene.points = [...scene.points].reverse().map((point) => ({ ...point, name: names[point.id] ?? point.name }));
    const input = assembleSolveInput({ scene, slots: { l1: ['B1', 'C'], l2: ['C1', 'B'] } });
    setAppLocale('en');
    const result = solve('lines-position', { ...input, method: 'coordinate' });
    if (!result.ok) throw new Error(result.error);
    expect(result.solution.answerText).toContain('center of face PQV₃U₂');
    expect(result.solution.answerTex).toBe('U_{2}Q\\cap V_{3}P=K,\\quad U_{2}K=KQ,\\quad V_{3}K=KP');
  });

  it('distinguishes the center of an unequal box from the center of a cube', () => {
    const scene = templateScene('box', { a: '3/2', b: '7', c: '5' });
    const input = assembleSolveInput({ scene, slots: { l1: ['D1', 'B'], l2: ['C', 'A1'] } });
    const result = solve('lines-position', { ...input, method: 'coordinate' });
    if (!result.ok) throw new Error(result.error);
    expect(result.solution.answerText).toContain('центр параллелепипеда');
    expect(result.solution.answerTex).toBe('D_{1}B\\cap CA_{1}=K,\\quad D_{1}K=KB,\\quad CK=KA_{1}');
  });

  it('keeps the general line verdict when a common midpoint uses positions outside the checked figure', () => {
    const scene = templateScene('cube', { a: '4' });
    const input = assembleSolveInput({ scene, slots: { l1: ['A', 'C1'], l2: ['B', 'D1'] } });
    const shift = v3int(1, 0, 0);
    const shifted = (points: typeof input.slots.l1) => points.map((point) => ({ ...point, position: vAdd(point.position, shift) }));
    const result = solveLinesPosition({ ...input, slots: { l1: shifted(input.slots.l1), l2: shifted(input.slots.l2) } });
    if (!result.ok) throw new Error(result.error);
    expect(result.solution.answerText).toBe('Прямые AC₁ и BD₁ пересекаются в точке K — на отрезке AC₁');
    expect(result.solution.answerTex).toContain('\\overrightarrow{AK}');
  });
});
