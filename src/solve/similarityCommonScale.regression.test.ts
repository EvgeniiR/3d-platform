import { describe, expect, it } from 'vitest';
import { exactValue, lengthAnswer, radToPlain, rootValue } from '../math/format';
import { parseExact } from '../math/parse';
import { radMul, radSquare } from '../math/rad';
import { vLenSq } from '../math/vec3';
import { LIBRARY, type LibraryTask } from '../tasks/library';
import { libraryInput } from '../tasks/libraryCorpus.testSupport';
import { solve } from './solvers';
import { world } from './worlds.testSupport';

const wideScale = '1+√2+√3+√5+√7+√11';
const feet = ['A', 'B', 'C', 'mid-AB', 'mid-AC', 'mid-BC', 'centroid', 'circumcenter', 'incenter', 'orthocenter'];
function alternate(id: string, params: Record<string, string>): LibraryTask {
  const original = LIBRARY.find((task) => task.id === id)!;
  return { ...original, template: { ...original.template, params: { ...original.template.params, ...params } } };
}
function scaled(value: string, factor: string): string {
  return radToPlain(radMul(parseExact(value), parseExact(factor)));
}
function answer(task: LibraryTask): { tex: string; lines: string } {
  const { input } = libraryInput(task);
  const geometric = solve(task.kind, { ...input, method: 'synthetic' });
  expect(geometric.ok).toBe(false);
  if (geometric.ok) throw new Error('This geometric measure family is not activated');
  expect(geometric.error).toContain('полное доказательство');
  const result = solve(task.kind, { ...input, method: 'coordinate' });
  expect(result.ok, result.ok ? '' : result.error).toBe(true);
  if (!result.ok) throw new Error(result.error);
  expect(result.solution.warnings).toEqual([]);
  return {
    tex: result.solution.answerTex,
    lines: result.solution.steps.flatMap((step) => step.lines).join(' '),
  };
}
function expected(symbol: string, coefficient: string, factor: string, power: number): string {
  const value = parseExact(`(${coefficient})*(${factor})^${power}`);
  // A coordinate area may retain its exact squared certificate instead of extracting a wide radical.
  return `${symbol} = ${lengthAnswer(symbol === 'S' ? rootValue(radSquare(value)) : exactValue(value))}`;
}

describe('exact measures retain a common length scale while unsupported similarity proofs refuse', () => {
  it('retains exact nonright SSS prism-centre areas across a wide common scale', () => {
    const fixtures = [
      { a: '4', b: '5', c: '6', quarterArea: '15√7/16' },
      { a: '2', b: '3', c: '4', quarterArea: '3√15/16' },
      { a: '1', b: '√2', c: '2', quarterArea: '√7/16' },
    ];
    for (const fixture of fixtures)
      for (const factor of ['1', wideScale])
        for (const foot of ['centroid', 'circumcenter', 'incenter', 'orthocenter']) {
          const task = alternate('supplement1-prism-face-centres-triangle', {
            baseMode: 'sss',
            a: scaled(fixture.a, factor),
            b: scaled(fixture.b, factor),
            c: scaled(fixture.c, factor),
            h: scaled('5', factor),
            foot,
            angle: 'invalid inactive input',
          });
          const result = answer(task);
          // Heron's formula gives the independent base-area fixtures; similarity contributes 1/4.
          expect(result.tex, `${fixture.a},${fixture.b},${fixture.c}/${factor}/${foot}`).toBe(
            expected('S', fixture.quarterArea, factor, 2),
          );
          expect(result.lines).not.toContain('invalid');
        }
  });

  it('retains exact face-centre tetrahedron volumes from every lateral-edge projection at the wide scale', () => {
    const fixtures = [
      { a: '4', b: '5', c: '6', childVolume: '25√7/108' },
      { a: '2', b: '3', c: '4', childVolume: '5√15/108' },
    ];
    for (const fixture of fixtures)
      for (const factor of ['1', wideScale])
        for (const foot of feet) {
          const unit = world('general-tetrahedron', { baseMode: 'sss', a: fixture.a, b: fixture.b, c: fixture.c, h: '5', foot }, []);
          const lateral = rootValue(vLenSq(unit.points[3].position)).exact;
          expect(lateral, foot).not.toBeNull();
          const task = alternate('supplement1-tetrahedron-face-centres-volume', {
            baseMode: 'sss',
            a: scaled(fixture.a, factor),
            b: scaled(fixture.b, factor),
            c: scaled(fixture.c, factor),
            verticalMode: 'lateral-edge',
            l: radToPlain(radMul(lateral!, parseExact(factor))),
            foot,
            h: 'invalid inactive input',
            angle: 'invalid inactive input',
          });
          const result = answer(task);
          // The parent height is 5; its face-centroid tetrahedron has 1/27 of its volume.
          expect(result.tex, `${fixture.a},${fixture.b},${fixture.c}/${factor}/${foot}`).toBe(
            expected('V', fixture.childVolume, factor, 3),
          );
          expect(result.lines).not.toContain('invalid');
        }
  });

  it('retains the same exact squared-area certificate for authored SAS angles', () => {
    for (const id of ['supplement1-prism-face-centres-triangle', 'supplement1-tetrahedron-face-centres-volume']) {
      const task = alternate(id, {
        a: scaled('3', wideScale),
        b: scaled('4', wideScale),
        angle: '60',
        h: scaled('5', wideScale),
        foot: 'A',
      });
      expect(answer(task).tex).toBe(id.includes('prism') ? expected('S', '3√3/4', wideScale, 2) : expected('V', '5√3/27', wideScale, 3));
    }
  });
});
