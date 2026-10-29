/** Classroom events and proof coverage are independent contracts. */
import { localesFor, sweepSize } from '../../test/deep.testSupport';
import { afterEach, describe, expect, it } from 'vitest';
import { renderToString } from 'katex';
import { setAppLocale } from '../../i18n/locale';
import { findLibraryTask, loadLibraryTask } from '../../tasks/library';
import { taskSolveInput } from '../../tasks/taskSolveInput';
import { solve } from '../solvers';
import type { Solution, SolutionStep } from '../types';
import { vEq } from '../../math/vec3';
import { replay } from '../claim/replay';
import { SECTION_AUTHORITY } from '../rules/sectionSources';
import { sectionGoalPolicy } from './goalPolicy';
import { SECTION_RULES } from './registry';
import { prepareSection } from './prepare';
import { solvePreparedSection } from './solve';
import { regularMidpointSectionAreaPlanner } from './regularSectionAreaStrategies';
import { structuralMidpointTeachingModel } from './structuralMidpointTeaching';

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
    expect(step.lines.reduce((n, line) => n + 1 + (line.match(/\\\\/g)?.length ?? 0), 0)).toBeLessThanOrEqual(9);
    expect(step.note!.length).toBeLessThanOrEqual(340);
    step.lines.forEach((line) => expect(() => renderToString(line, { throwOnError: true })).not.toThrow());
    if (locale === 'en') expect(`${step.title} ${step.note}`).not.toMatch(/[А-Яа-я]/);
  }
  for (let i = 1; i < solution.steps.length; i++) expect(solution.steps[i].lines).not.toEqual(solution.steps[i - 1].lines);
}
const containsSegment = (step: SolutionStep, a: Parameters<typeof vEq>[0], b: Parameters<typeof vEq>[0]) =>
  step.cues.some((cue) => cue.kind === 'segment' && ((vEq(cue.from, a) && vEq(cue.to, b)) || (vEq(cue.from, b) && vEq(cue.to, a))));
afterEach(() => setAppLocale('ru'));
describe('complete teaching events over retained school proofs', () => {
  // The generic cube argument retains four trace/similarity events, independent
  // diagonal/side calculations and four Heron areas. The prism keeps a cosine
  // calculation and its constructed altitude; these are different complete proofs
  // from the compact retained recipes and have their own reviewed event bounds.
  // The traces method also prints the face-by-face walk of its section (one step per face trace and one to close),
  // so its bound is the compact one plus that walk.
  const families = [
    ['cube-section-triangle', 3, 6],
    ['school-box-diagonal-section', 3, 8],
    ['school-pyramid12-axial-section', 4, 7],
    ['supplement1-cube-kind-klc1', 12, 12],
    ['supplement1-cube-hexagon', 34, 34],
    ['supplement1-prism-klm', 14, 14],
  ] as const;
  // The default tier renders the first family in both languages and each other family in one (`localesFor`).
  const cases = families.flatMap(([id, ceiling, walked], at) =>
    (['synthetic', 'traces'] as const).flatMap((method) =>
      localesFor(at).map((locale) => ({ id, ceiling: method === 'traces' ? walked : ceiling, method, locale })),
    ),
  );
  const fixtures = new Map(families.map(([id]) => [id, input(id)]));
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
    // The section polygon is stated by its contour, or by the closing line of the trace walk the traces method opens with.
    expect(result.solution.steps.some((step) => step.id === 'traces-close' || step.lines.some((line) => line.startsWith('\\Sigma=')))).toBe(
      true,
    );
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
    expect(result.solution.steps.length).toBeLessThanOrEqual(cell.ceiling);
  });
  // The default tier takes the scales 4 and sqrt(2); `DEEP=1` takes all four.
  const scaleCases = sweepSize(['4', 'sqrt(2)'], ['1/3', '4', 'sqrt(2)', '7']).flatMap((scale) =>
    [false, true].map((renamed) => ({ scale, renamed })),
  );
  it.each(scaleCases)('restores the equilateral face-diagonal triangle at scale $scale, renamed=$renamed', ({ scale, renamed }) => {
    const f = input('triangle-area-section', scale, renamed),
      result = solve(f.task.kind, { ...f.input, method: 'synthetic' });
    expect(result.ok, !result.ok ? result.error : '').toBe(true);
    if (!result.ok || result.diagnostics?.kind !== 'semantic-proof') throw Error('Expected checked triangle proof');
    readable(result.solution, 'ru');
    expect(result.solution.steps.length).toBeLessThanOrEqual(4);
    expect(result.diagnostics.proof.applications.filter((a) => a.rule === 'metric.pythagoras')).toHaveLength(1);
    expect(result.diagnostics.proof.applications.filter((a) => a.rule === 'metric.congruent-right-triangles')).toHaveLength(2);
  });
  it.each(scaleCases)('reuses the established centre at scale $scale, renamed=$renamed', ({ scale, renamed }) => {
    const f = input('cube-section-hexagon', scale, renamed),
      prepared = prepareSection({ ...f.input, method: 'synthetic' }, 'section', [regularMidpointSectionAreaPlanner]);
    if (prepared.status !== 'ready') throw Error('Expected midpoint section admission');
    const result = solvePreparedSection(prepared, { candidateBudget: 1 });
    expect(result.status).toBe('proved');
    if (result.status !== 'proved') throw Error(result.status);
    const centre = result.proof.applications.find((a) => a.binding.kind === 'regular.centre')!,
      bimedian = result.proof.applications.find((a) => a.binding.kind === 'section.parallelogram-bimedian')!;
    if (centre.binding.kind !== 'regular.centre' || bimedian.binding.kind !== 'section.parallelogram-bimedian')
      throw Error('Missing checked centre reuse');
    expect(centre.binding.centre).toBe(bimedian.binding.centre);
    const introductions = result.proof.applications.filter((a) =>
      a.introduces.includes(centre.binding.kind === 'regular.centre' ? centre.binding.centre : ''),
    );
    expect(introductions).toHaveLength(1);
    expect(introductions[0].binding.kind).toBe('construction.midpoint');
    const model = structuralMidpointTeachingModel(result.snapshot, result.proof)!;
    const centreStage = model.stages.find((s) => s.id === 'structural-midpoint-centre')!;
    expect(centreStage.applications.some((id) => id === bimedian.id)).toBe(true);
    expect(centreStage.applications.some((id) => result.store[id].introduces.length > 0)).toBe(false);
    const center = result.proof.points[centre.binding.centre],
      cue = result.solution.steps.find((s) => result.rendered.diagnostics[s.id].includes(bimedian.id))!;
    const midpoints = [bimedian.binding.first, bimedian.binding.second];
    expect(containsSegment(cue, result.proof.points[midpoints[0]], result.proof.points[midpoints[1]])).toBe(true);
    const labelled = result.solution.steps.flatMap((step) =>
      step.cues.flatMap((c) => (c.kind === 'point' && vEq(c.at, center) && c.label ? [c.label] : [])),
    );
    expect(new Set(labelled).size).toBe(1);
    const limits = { auxiliaries: 8, goalCorners: 3 },
      options = { context: result.proof.context, goalPolicy: sectionGoalPolicy(result.snapshot, result.proof.context) };
    expect(replay(result.snapshot, result.candidate, result.store, SECTION_RULES, limits, SECTION_AUTHORITY, options).ok).toBe(true);
    const incomplete = { ...result.store };
    delete incomplete[bimedian.id];
    expect(replay(result.snapshot, result.candidate, incomplete, SECTION_RULES, limits, SECTION_AUTHORITY, options).ok).toBe(false);
  });
});
