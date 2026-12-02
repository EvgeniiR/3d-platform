import { afterEach, expect, it } from 'vitest';
import { setAppLocale } from '../i18n/locale';
import { findLibraryTask } from '../tasks/library';
import { libraryInput } from '../tasks/libraryCorpus.testSupport';
import { auditPublishedSolution } from './claim/presentationFinalize';
import { solve } from './solvers';

afterEach(() => setAppLocale('ru'));

function proofFor(id: string) {
  const entry = findLibraryTask(id)!;
  const result = solve(entry.kind, { ...libraryInput(entry).input, method: 'synthetic' });
  if (!result.ok || result.diagnostics?.kind !== 'semantic-proof') throw Error('Expected a checked geometric proof');
  expect(auditPublishedSolution(result.solution, result.diagnostics).gaps).toEqual([]);
  return {
    rows: result.solution.steps.flatMap(({ lines }) => lines).join(' '),
    notes: result.solution.steps.map(({ note }) => note).join(' '),
    proof: result.diagnostics.proof,
    answer: result.solution.answerTex?.split(' \\approx ')[0],
  };
}

it.each(['ru', 'en'] as const)('explains the dodecagonal prism surface via the central triangle in %s', (locale) => {
  setAppLocale(locale);
  const { rows, notes, proof, answer } = proofFor('school-prism12-surface');
  expect(proof.applications.some(({ binding }) => binding.kind === 'regular.radius' && binding.sideMidpoint)).toBe(true);
  expect(proof.applications.some(({ rule }) => rule === 'regular.inscribed-right-angle')).toBe(false);
  expect(rows).toContain('\\angle AOB=\\dfrac{360^\\circ}{12}=30^\\circ');
  expect(rows).toContain('\\operatorname{ctg}\\dfrac{\\theta}{2}=\\dfrac{1+\\cos\\theta}{\\sin\\theta}');
  expect(rows).toContain(
    '\\operatorname{ctg}\\left(\\dfrac{30^\\circ}{2}\\right)=\\dfrac{1+\\dfrac{\\sqrt{3}}{2}}{\\dfrac{1}{2}}=2+\\sqrt{3}',
  );
  expect(notes).toMatch(locale === 'ru' ? /высота и биссектриса/ : /altitude and an angle bisector/);
  expect(answer).toBe('S = 120+24\\sqrt{3}');
});

it.each(['ru', 'en'] as const)('justifies the axial section diameter and central angle in %s', (locale) => {
  setAppLocale(locale);
  const { rows, notes, proof, answer } = proofFor('school-pyramid12-axial-section');
  expect(proof.applications.some(({ rule }) => rule === 'regular.diameter')).toBe(true);
  expect(notes).toMatch(locale === 'ru' ? /пересекает основание по отрезку AG/ : /meets the base in segment AG/);
  expect(notes).toMatch(locale === 'ru' ? /отрезка AG заполняют треугольник SAG/ : /all points of AG fill triangle SAG/);
  expect(notes).toMatch(
    locale === 'ru'
      ? /Вершины A и G диаметрально противоположны, поэтому середина AG — центр описанной окружности/
      : /Vertices A and G are diametrically opposite, so the midpoint of AG is the centre of the base's circumcircle/,
  );
  expect(rows).toContain('\\angle AOB=\\dfrac{360^\\circ}{12}=30^\\circ');
  expect(rows).toContain('AG=2\\cdot AO');
  expect(rows).not.toContain('AG=2\\cdot AO=');
  expect(rows).toContain('S_{SAG}=\\dfrac{AG\\cdot SO}{2}=AO\\cdot SO');
  expect(rows).toContain('S_{SAG}=3\\cdot \\left(\\sqrt{2}+\\sqrt{6}\\right)=3\\sqrt{2}+3\\sqrt{6}');
  expect(answer).toBe('S = 3\\sqrt{2}+3\\sqrt{6}');
});
