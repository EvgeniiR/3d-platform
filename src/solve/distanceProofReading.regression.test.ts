import { afterEach, expect, it } from 'vitest';
import { setAppLocale } from '../i18n/locale';
import { addPoint } from '../model/sceneObjects';
import { findLibraryTask } from '../tasks/library';
import { libraryInput } from '../tasks/libraryCorpus.testSupport';
import { assembleSolveInput } from '../tasks/taskSolveInput';
import { templateScene } from '../test/scenes';
import { auditPublishedSolution } from './claim/presentationFinalize';
import { solve } from './solvers';
import type { SolveOutcome } from './types';

afterEach(() => setAppLocale('ru'));

function printed(result: SolveOutcome) {
  if (!result.ok || result.diagnostics?.kind !== 'semantic-proof') throw Error('Expected a checked geometric proof');
  expect(auditPublishedSolution(result.solution, result.diagnostics).gaps).toEqual([]);
  return {
    rows: result.solution.steps.flatMap(({ lines }) => lines),
    notes: result.solution.steps.map(({ note }) => note).join(' '),
    proof: result.diagnostics.proof,
    answer: result.solution.answerTex,
  };
}

const task = (id: string, method: 'volume' | 'synthetic') => {
  const entry = findLibraryTask(id)!;
  return printed(solve(entry.kind, { ...libraryInput(entry).input, method }));
};

it.each(['ru', 'en'] as const)('reads the geometric distance formulas in %s', (locale) => {
  setAppLocale(locale);
  const diagonal = task('school-prism3-point-face-diagonal', 'synthetic');
  expect(diagonal.rows.filter((row) => row.includes('64+36'))).toHaveLength(1);
  expect(diagonal.notes).toMatch(locale === 'ru' ? /равны по двум катетам/ : /congruent by their two legs/);
  const oblique = task('school-prism3-oblique-plane-distance', 'synthetic');
  expect(oblique.rows.join(' ')).toContain('CH=\\left(CC_{1}\\cdot CM\\right):C_{1}M');
  expect(oblique.notes).toMatch(locale === 'ru' ? /пересекаются по C₁M/ : /meet along C₁M/);
  const face = task('school-pyramid4-far-vertex-face-distance', 'volume');
  expect(face.rows.join(' ')).toContain('\\dfrac{BC\\cdot SM}{SH}');
  expect(face.rows.join(' ')).toContain('\\dfrac{AB}{6}\\cdot BC\\cdot SM=V_{SCAB}=\\dfrac{AB}{6}\\cdot SH\\cdot d(C,SAB)');
  expect(face.rows.some((row) => row.startsWith('V_{SCAB}='))).toBe(false);
  expect(face.notes).toMatch(locale === 'ru' ? /сокращается общий множитель AB\/6/ : /cancels the common factor AB\/6/);
});

it('uses a proved regular-face centre and names both bases of the equal-height volume comparison', () => {
  setAppLocale('en');
  const source = templateScene('tetrahedron', { a: '9' });
  const { scene } = addPoint(source, { name: 'M', role: 'aux', def: { kind: 'ratio', a: 'A', b: 'D', m: '2', n: '3' } });
  const view = assembleSolveInput({ scene, slots: { point: ['M'], plane: ['B', 'C', 'D'] } });
  const { proof, notes, rows, answer } = printed(solve('distance-point-plane', { ...view, method: 'volume' }));
  expect(proof.applications.map(({ rule }) => rule)).toContain('pyramid.height-direction');
  expect(proof.applications.some(({ rule }) => rule === 'metric.pythagoras-converse')).toBe(false);
  expect(notes).toContain('bases MCD and ACD share height');
  expect(rows.join(' ')).toContain('\\dfrac{MD}{AD}\\cdot BM_{2}');
  expect(rows.join(' ')).toContain('\\dfrac{3}{5}\\cdot 3\\sqrt{6}');
  expect(answer).toContain('\\dfrac{9\\sqrt{6}}{5}');
});
