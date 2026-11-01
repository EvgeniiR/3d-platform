/** Classroom events and proof coverage are independent contracts. */
import { localesFor } from '../../test/deep.testSupport';
import { afterEach, describe, expect, it } from 'vitest';
import { renderToString } from 'katex';
import { setAppLocale } from '../../i18n/locale';
import { findLibraryTask, loadLibraryTask } from '../../tasks/library';
import { taskSolveInput } from '../../tasks/taskSolveInput';
import { solve } from '../solvers';
import type { Solution } from '../types';

function input(id: string, scale?: string, renamed = false) {
  const task = findLibraryTask(id)!;
  const loaded = loadLibraryTask(scale ? { ...task, template: { ...task.template, params: { ...task.template.params, a: scale } } } : task);
  if (!loaded.ok) throw Error(loaded.error);
  if (renamed) {
    loaded.loaded.scene.points.reverse();
    loaded.loaded.scene.points.forEach((point, i) => (point.name = `V${i + 1}`));
  }
  const built = taskSolveInput({
    ...loaded.loaded,
    scale: { kind: 'plain' },
    taskKind: task.kind,
    statement: { mode: 'scene', edited: false, nodes: loaded.loaded.statement, generator: { kind: 'library', taskId: id } },
  });
  if (!built) throw Error('Expected a resolved library input');
  return { task, input: built };
}
function readable(solution: Solution, locale: 'ru' | 'en') {
  expect(new Set(solution.steps.map((step) => step.title)).size).toBe(solution.steps.length);
  for (const step of solution.steps) {
    expect(step.cues.length).toBeGreaterThan(0);
    // Ceiling in printed rows: Heron's formula and its substitution each take three rows when written out in an aligned block.
    expect(step.lines.reduce((n, line) => n + 1 + (line.match(/\\\\/g)?.length ?? 0), 0)).toBeLessThanOrEqual(10);
    expect(step.note!.length).toBeLessThanOrEqual(340);
    step.lines.forEach((line) => expect(() => renderToString(line, { throwOnError: true })).not.toThrow());
    if (locale === 'en') expect(`${step.title} ${step.note}`).not.toMatch(/[А-Яа-я]/);
  }
  for (let i = 1; i < solution.steps.length; i++) expect(solution.steps[i].lines).not.toEqual(solution.steps[i - 1].lines);
}
afterEach(() => setAppLocale('ru'));
describe('complete teaching events over retained school proofs', () => {
  // The generic cube argument retains four trace/similarity events, independent
  // diagonal/side calculations and four Heron areas. The prism keeps a cosine
  // calculation and its constructed altitude; these are different complete proofs
  // from the compact retained recipes.
  const families = ['cube-section-triangle', 'school-box-diagonal-section', 'school-pyramid12-axial-section'] as const;
  // The default tier renders the first family in both languages and each other family in one (`localesFor`).
  const cases = families.flatMap((id, at) =>
    (['synthetic', 'traces'] as const).flatMap((method) => localesFor(at).map((locale) => ({ id, method, locale }))),
  );
  const fixtures = new Map(families.map((id) => [id, input(id)]));
  const resultFor = ({ id, method, locale }: (typeof cases)[number]) => {
    setAppLocale(locale);
    const f = fixtures.get(id)!;
    const result = solve(f.task.kind, { ...f.input, method });
    if (!result.ok || result.diagnostics?.kind !== 'semantic-proof')
      throw Error(result.ok ? 'Expected complete semantic proof' : result.error);
    return { ...result, diagnostics: result.diagnostics };
  };
  it.each(cases)('$id/$method/$locale covers every checked application independently of layout', (cell) => {
    const result = resultFor(cell);
    const assigned = Object.values(result.diagnostics.blocks).flat();
    expect(assigned.length).toBe(new Set(assigned).size);
    expect([...assigned].sort()).toEqual(result.diagnostics.proof.applications.map((a) => a.id).sort());
    for (const step of result.solution.steps.filter((step) =>
      (result.diagnostics.blocks[step.id] ?? []).some((id) =>
        result.diagnostics.proof.applications.some((app) => app.id === id && app.rule === 'section.parallelogram-trace-division'),
      ),
    )) {
      expect(step.lines.some((line) => line.includes('\\cap'))).toBe(true);
      expect(step.lines.some((line) => line.includes('\\sim'))).toBe(true);
      expect(step.lines.some((line) => line.startsWith('p='))).toBe(true);
      expect(step.lines.some((line) => line.startsWith('q='))).toBe(true);
    }
  });
  it.each(cases)('$id/$method/$locale has readable, independently navigable teaching events', (cell) => {
    const result = resultFor(cell);
    readable(result.solution, cell.locale);
  });
});
