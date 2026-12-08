import { describe, expect, it } from 'vitest';
import { LIBRARY } from '../tasks/library';
import { libraryInput } from '../tasks/libraryCorpus.testSupport';
import { solveCoordinate } from './coordinate';

/** These are demand dispatch probes, not a corpus run. Broad deformations live in the regression suite. */
describe('affine public coordinate demands', () => {
  it.each([
    ['supplement1-tetrahedron-centroids', '1:3'],
    ['supplement1-tetrahedron-pq-parallel-cm', '2:5'],
    ['supplement1-tetrahedron-plane-dm-parallel-an', '1:2'],
    ['supplement1-prism-plane-bm-parallel-nk', '1:1'],
    ['supplement1-prism-plane-nk-parallel-bm', '3:1'],
  ])('uses affine vector coefficients for %s', (id, answer) => {
    const task = LIBRARY.find((task) => task.id === id)!;
    const result = solveCoordinate(task.kind, libraryInput(task).input);
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.solution.coordinateFrame).toBe('affine');
    expect(result.solution.answerTex).toContain(answer);
    expect(result.solution.steps.some((step) => step.id === 'affine-basis')).toBe(true);
    expect(result.solution.steps.flatMap((step) => step.lines).join(' ')).not.toMatch(/sqrt|\\sin|\\cos/);
    expect(result.solution.steps.every((step) => step.cues.length > 0)).toBe(true);
  });
});

it('uses the same exact translation for all three prism face centres', () => {
  const task = LIBRARY.find(({ id }) => id === 'supplement1-prism-proof-planes-side-centres')!;
  const result = solveCoordinate(task.kind, libraryInput(task).input);
  if (!result.ok) throw Error(result.error);
  const [translation, conclusion] = result.solution.steps;
  expect(translation.lines.join(' ')).toContain('\\tfrac12\\overrightarrow{BB_{1}}');
  expect(translation.cues.filter((cue) => cue.kind === 'vector').map((cue) => cue.label)).toEqual(['KO₁', 'LO₂', 'MO₃', 'BB₁']);
  expect(conclusion.lines).toEqual(['(O_{1}O_{2}O_{3})\\parallel (ABC)']);
});

it('associates the three division parameters with the ordered segments', () => {
  const task = LIBRARY.find(({ id }) => id === 'supplement1-tetrahedron-proof-cevian-bimedians')!;
  const result = solveCoordinate(task.kind, libraryInput(task).input);
  if (!result.ok) throw Error(result.error);
  const ratios = result.solution.steps.at(-1)!;
  expect(ratios.note).toMatch(/t₁, t₂[^.]+t₃[^.]+AM₁[^.]+KL[^.]+MN/);
  expect(ratios.lines.slice(2)).toEqual(['AP:PM_{1} = 3:1', 'KP:PL = 1:1', 'MP:PN = 1:1']);
});
