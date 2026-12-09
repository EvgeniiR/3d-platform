import { afterEach, expect, it } from 'vitest';
import { setAppLocale } from '../../i18n/locale';
import { displayName } from '../../math/format';
import { assembleSolveInput } from '../../tasks/taskSolveInput';
import { templateScene } from '../../test/scenes';
import { auditPublishedSolution } from '../claim/presentationFinalize';
import { stepDefinedLabels } from '../solutionLabels';
import { solve } from '../solvers';
import type { SolveOutcome } from '../types';

afterEach(() => setAppLocale('ru'));

function checkedAltitude(result: SolveOutcome) {
  if (!result.ok || result.diagnostics?.kind !== 'semantic-proof') throw Error('Expected a checked geometric proof');
  const { solution, diagnostics } = result;
  expect(auditPublishedSolution(solution, diagnostics).gaps).toEqual([]);
  const { applications, root } = diagnostics.proof;
  const distance = applications.find(({ id }) => id === root.app);
  const altitude = applications.find(
    ({ id, binding }) => binding.kind === 'metric.right-triangle-altitude' && distance?.premises.some(({ app }) => app === id),
  );
  if (altitude?.binding.kind !== 'metric.right-triangle-altitude') throw Error('Expected the altitude of a right triangle');
  const foot = displayName(diagnostics.names![altitude.binding.foot]);
  const stepOf = (owner: string) => solution.steps.findIndex(({ id }) => id && diagnostics.blocks[id]?.includes(owner));
  const right = stepOf(altitude.premises[0].app);
  const area = stepOf(altitude.id);
  expect(right).toBeGreaterThanOrEqual(0);
  expect(area).toBeGreaterThan(right);
  expect(stepDefinedLabels(solution.steps[area])).toContain(foot);
  for (const opening of solution.steps.slice(0, area)) {
    expect(stepDefinedLabels(opening)).not.toContain(foot);
    expect(opening.cues.some((cue) => cue.kind === 'point' && cue.label === foot)).toBe(false);
  }
  return { applications, solution, stepOf, right, area };
}

it('establishes the right triangle before constructing the altitude in a box of different dimensions', () => {
  setAppLocale('en');
  const scene = templateScene('box', { a: '5', b: '9', c: '12' });
  const kind = 'distance-point-line';
  const input = assembleSolveInput({ scene, taskKind: kind, slots: { point: ['B'], line: ['C1', 'A'] } });
  const { solution, right, area } = checkedAltitude(solve(kind, { ...input, method: 'synthetic' }));
  expect(solution.steps[right].title).toBe('Right triangle ABC₁');
  expect(solution.steps[area].lines).toContain('BA\\cdot BC_{1}=AC_{1}\\cdot BH');
  expect(solution.answerTex).toContain('\\dfrac{3\\sqrt{10}}{2}');
});

it('computes the projected leg in the same inscribed triangle in a rotated hexagonal prism', () => {
  const scene = templateScene('prism', { n: '6', a: '6', h: '8' });
  const kind = 'distance-point-line';
  const input = assembleSolveInput({ scene, taskKind: kind, slots: { point: ['B'], line: ['A1', 'D'] } });
  const { applications, solution, stepOf, right } = checkedAltitude(solve(kind, { ...input, method: 'synthetic' }));
  const baseAngle = applications.find(
    ({ binding }) =>
      (binding.kind === 'regular.inscribed-right-angle' && binding.vertex === 'B' && binding.diameter.includes('D')) ||
      (binding.kind === 'regular.side-altitude' && binding.vertex === 'D' && binding.foot === 'B' && binding.side.includes('A')),
  );
  if (!baseAngle) throw Error('Expected the inscribed angle in the projected triangle');
  const base = stepOf(baseAngle.id);
  expect(base).toBeGreaterThanOrEqual(0);
  expect(base).toBeLessThan(right);
  expect(solution.steps[base].title).toMatch(/^Прямоугольный треугольник /);
  expect(solution.steps[base].lines).toContainEqual(expect.stringMatching(/\\left\((DA|AD)\\right\)\^2-\\left\((BA|AB)\\right\)\^2/));
  expect(solution.steps[base].cues).toContainEqual(expect.objectContaining({ kind: 'circle' }));
  expect(solution.answerTex).toContain('\\dfrac{15\\sqrt{39}}{13}');
});
