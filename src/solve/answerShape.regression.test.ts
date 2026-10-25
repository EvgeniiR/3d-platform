import { describe, expect, it } from 'vitest';
import { sweepSize } from '../test/deep.testSupport';
import { sampledLibrarySolutionsYielding } from '../tasks/libraryCorpus.testSupport';
import { answerShape, readValue } from './answerShape';

describe('answerShape', () => {
  it('reads the shapes our own formatters write', () => {
    const shapes: [string, string | undefined, string, number][] = [
      ['d = 5', undefined, 'rational', 1],
      ['V = 36', undefined, 'rational', 2],
      ['d = \\dfrac{12}{5} \\approx 2,4', undefined, 'rational', 2],
      ['d = 2\\sqrt{6} \\approx 4,899', undefined, 'radical', 1],
      ['d = \\sqrt{91} \\approx 9,5394', undefined, 'radical', 2],
      ['d = \\dfrac{20\\sqrt{219}}{73} \\approx 4,0544', undefined, 'radical', 3],
      ['S = 120+24\\sqrt{3} \\approx 161,5692', undefined, 'sum(integer+radical)', 3],
      ['S = 3\\sqrt{2}+3\\sqrt{6} \\approx 11,5911', undefined, 'sum(radical+radical)', 1],
      ['V = 12\\pi \\approx 37,6991', undefined, 'pi', 2],
      ['S = \\left(9+3\\sqrt{34}\\right)\\pi \\approx 83,2298', undefined, 'sum(integer+radical)·pi', 2],
      ['V = \\dfrac{256}{3}\\pi \\approx 268,0826', undefined, 'fraction·pi', 3],
      ['\\varphi = 30^\\circ', undefined, 'degrees', 2],
      ['\\varphi = \\operatorname{arccos}\\left(\\dfrac{1}{3}\\right) \\approx 70^\\circ32^{\\prime}', undefined, 'angle(rational)', 1],
      [
        '\\varphi = \\operatorname{arccos}\\left(-\\dfrac{1}{3}\\right) \\approx 109^\\circ28^{\\prime}',
        undefined,
        'angle(neg:rational)',
        1,
      ],
      [
        '\\varphi = \\operatorname{arcsin}\\left(\\dfrac{2\\sqrt{34}}{17}\\right) \\approx 43^\\circ19^{\\prime}',
        undefined,
        'angle(radical)',
        2,
      ],
      ['\\varphi = \\operatorname{arctg}\\left(\\sqrt{2}\\right) \\approx 54^\\circ44^{\\prime}', undefined, 'angle(radical)', 1],
      ['\\varphi = \\operatorname{arctg}\\left(2\\right) \\approx 63^\\circ26^{\\prime}', undefined, 'angle(rational)', 1],
      ['\\varphi = \\operatorname{arctg}\\left(\\dfrac{1}{8}\\right) \\approx 7^\\circ08^{\\prime}', undefined, 'angle(rational)', 1],
      ['AK:KC = 5:2', undefined, 'ratio', 1],
      ['CN:NM = 30:17', undefined, 'ratio', 2],
      ['\\dfrac{AC_{1}}{BD} = \\dfrac{\\sqrt{6}}{2} \\approx 1,2247', undefined, 'radical', 1],
      ['x+y-z-4 = 0', undefined, 'plane-equation', 1],
      ['12X-5Y+Z-40 = 0', undefined, 'plane-equation', 2],
    ];
    for (const [tex, words, kind, height] of shapes) expect(answerShape(tex, words), tex).toMatchObject({ kind, height });
  });

  it('keeps the finer class beside the merged one', () => {
    const fine = (tex: string) => answerShape(tex).fine;
    expect(fine('d = 5')).toBe('integer');
    expect(fine('d = \\dfrac{12}{5}')).toBe('fraction');
    expect(fine('d = 3\\sqrt{2}')).toBe('radical');
    expect(fine('d = \\dfrac{7\\sqrt{11}}{6}')).toBe('fraction(radical)');
    expect(fine('d = -5')).toBe('neg:integer');
    expect(fine('\\varphi = 30^\\circ')).toBe('degrees');
  });

  it('does not tell a whole number from a fraction, nor k√m from p√m/q, but keeps the finer classes elsewhere', () => {
    const kind = (tex: string) => answerShape(tex).kind;
    expect(kind('d = 5')).toBe(kind('d = \\dfrac{12}{5}'));
    expect(kind('d = 3\\sqrt{2}')).toBe(kind('d = \\dfrac{7\\sqrt{11}}{6}'));
    expect(kind('d = 5')).not.toBe(kind('d = 3\\sqrt{2}'));
    expect(kind('V = 12\\pi')).not.toBe(kind('V = \\dfrac{32}{3}\\pi'));
    expect(kind('\\varphi = \\operatorname{arccos}\\left(\\dfrac{1}{3}\\right)')).not.toBe(
      kind('\\varphi = \\operatorname{arccos}\\left(\\dfrac{\\sqrt{3}}{3}\\right)'),
    );
  });

  it('puts an answer in words by its sentence with the numbers blanked, and measures the numbers of its facts', () => {
    const near = answerShape('AK:KC = 3:1', 'Точка делит отрезок в отношении 3 : 1');
    const far = answerShape('AK:KC = 12:1', 'Точка делит отрезок в отношении 12 : 1');
    expect(near.kind).toBe(far.kind);
    expect([near.height, far.height]).toEqual([1, 2]);
    expect(answerShape('A_{1}B\\parallel D_{1}C', 'Прямые A₁B и D₁C параллельны').height).toBe(0);
  });

  it('does not guess at what it cannot read', () => {
    expect(answerShape('x = \\text{cm}').kind).toBe('unknown');
    expect(answerShape('no equation here').kind).toBe('unknown');
    expect(answerShape('d = \\dfrac{1}{').kind).toBe('unknown');
  });

  it('reads a value between two equals signs of a formula line, and only a value', () => {
    const values: [string, boolean, number][] = [
      ['13', true, 2],
      ['\\dfrac{75}{2}', true, 2],
      ['-\\dfrac{1}{3}', true, 1],
      ['9+160', true, 3],
      ['5\\sqrt{5}', false, 1],
      ['\\dfrac{3\\sqrt{6}}{2}', false, 1],
      ['\\sqrt{\\dfrac{189}{4}}', false, 3],
      ['12\\pi', false, 2],
      ['\\left(\\dfrac{9}{2}+\\dfrac{27}{2}\\right)', true, 2],
      ['6\\sqrt{3} \\approx 10,3923', false, 1],
    ];
    for (const [tex, rational, height] of values) expect(readValue(tex), tex).toEqual({ rational, height });
    // Names, powers, products written with a dot and the angles are not values of this grammar.
    for (const tex of ['AC_{1}', 'BA^2', '3\\cdot 4\\sqrt{10}', '60^\\circ', '', '\\dfrac12', 't']) expect(readValue(tex), tex).toBeNull();
  });

  // The default tier reads the first entry of every (kind, method, body) cell of the book; `DEEP=1` reads every pair.
  it(
    'classifies every answer the task book produces, by every method it advertises',
    async () => {
      const unknown: string[] = [];
      const kinds = new Set<string>();
      for (const entry of await sampledLibrarySolutionsYielding()) {
        const shape = answerShape(entry.solution.answerTex, entry.solution.answerText);
        kinds.add(shape.kind.replace(/^words:.*/, 'words'));
        if (shape.kind === 'unknown') unknown.push(`${entry.task.id} / ${entry.method}: ${entry.solution.answerTex}`);
      }
      expect(unknown).toEqual([]);
      // The corpus exercises every family of the grammar, not one lucky answer.
      for (const kind of ['rational', 'radical', 'pi', 'degrees', 'ratio', 'plane-equation', 'words']) expect(kinds, kind).toContain(kind);
      expect([...kinds].some((kind) => kind.startsWith('angle('))).toBe(true);
      expect([...kinds].some((kind) => kind.startsWith('sum('))).toBe(true);
    },
    sweepSize(300_000, 900_000),
  );
});
