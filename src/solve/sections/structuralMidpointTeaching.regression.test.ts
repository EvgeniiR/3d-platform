import { afterEach, expect, it } from 'vitest';
import { setAppLocale } from '../../i18n/locale';
import { findLibraryTask, loadLibraryTask } from '../../tasks/library';
import { assembleSolveInput } from '../../tasks/taskSolveInput';
import { prepareSection } from './prepare';
import { solvePreparedSection } from './solve';
import { SECTION_KIND_PLANNERS, SECTION_RULES } from './registry';
import { midpointSectionTeachingModel } from './midpointSectionTeaching';
import { createSectionRenderPolicy } from './renderPolicy';
import { renderSectionSolution } from './templates';
import { structuralMidpointTeachingModel } from './structuralMidpointTeaching';
import { localesFor } from '../../test/deep.testSupport';

/** The default tier renders the first use in both languages and each later one in one, alternating (`localesFor`); `DEEP=1` renders both everywhere. */
let localeTurn = 0;

afterEach(() => setAppLocale('ru'));
it('keeps the cheaper structural hexagon argument complete and readable with teacher point names', () => {
  const task = findLibraryTask('supplement1-cube-kind-klm')!;
  const source = loadLibraryTask(task);
  if (!source.ok) throw Error(source.error);
  source.loaded.scene.points.forEach((p, i) => {
    if (p.role === 'vertex') p.name = `V${i + 1}`;
  });
  const input = {
    ...assembleSolveInput({ scene: source.loaded.scene, taskKind: task.kind, slots: source.loaded.slots }),
    method: 'synthetic' as const,
  };
  const prepared = prepareSection(input, 'section-kind', SECTION_KIND_PLANNERS);
  if (prepared.status !== 'ready') throw Error(prepared.reason);
  const out = solvePreparedSection(prepared);
  if (out.status !== 'proved' || out.kind !== 'section-kind') throw Error(out.status);
  expect(out.proof.applications.filter((a) => a.rule === 'metric.pythagoras')).toHaveLength(1);
  expect(out.proof.applications.filter((a) => a.rule === 'angle.scaled-rays')).toHaveLength(6);
  const model = midpointSectionTeachingModel(out.snapshot, out.proof)!;
  expect(model).not.toBeNull();
  expect(model.stages.length).toBeLessThanOrEqual(9);
  expect(new Set(model.stages.flatMap((s) => s.applications))).toEqual(new Set(out.proof.applications.map((a) => a.id)));
  expect(
    structuralMidpointTeachingModel(out.snapshot, { ...out.proof, applications: [...out.proof.applications].reverse() })?.stages.map(
      (s) => s.id,
    ),
  ).toEqual(model.stages.map((s) => s.id));
  const recipe = prepared.plans.find((p) => p.recipe.id === out.planId)!.recipe;
  for (const locale of localesFor(localeTurn++)) {
    setAppLocale(locale);
    const rendered = renderSectionSolution(out.snapshot, out.proof, SECTION_RULES, recipe, createSectionRenderPolicy([out.snapshot]));
    expect(rendered.solution.steps.length).toBeLessThanOrEqual(9);
    expect(new Set(rendered.solution.steps.map((s) => s.title)).size).toBe(rendered.solution.steps.length);
    expect(rendered.solution.steps.every((s) => s.cues.length > 0 && (s.note?.length ?? 0) <= 340)).toBe(true);
    expect(rendered.solution.steps.flatMap((s) => s.lines).join('')).not.toContain('\\cos');
    expect(rendered.solution.steps.flatMap((s) => s.lines).join('')).toContain('V');
    const angleSteps = rendered.solution.steps.filter((s) => s.lines.some((line) => line.includes('180^\\circ-60^\\circ')));
    expect(angleSteps).toHaveLength(3);
    for (const step of angleSteps) {
      expect(step.cues.filter((cue) => cue.kind === 'angle' && cue.color === 'a')).toHaveLength(2);
      expect(step.cues.some((cue) => cue.kind === 'angle' && cue.color === 'b')).toBe(true);
    }
    if (locale === 'en') expect(rendered.solution.steps.map((s) => s.note + s.title).join('')).not.toMatch(/[А-Яа-я]/);
  }
}, 120_000);
