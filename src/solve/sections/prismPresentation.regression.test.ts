import { afterEach, expect, it } from 'vitest';
import { setAppLocale } from '../../i18n/locale';
import { findLibraryTask, loadLibraryTask } from '../../tasks/library';
import { taskSolveInput } from '../../tasks/taskSolveInput';
import { prepareSection } from './prepare';
import { SECTION_AREA_PLANNERS, SECTION_RULES } from './registry';
import { solvePreparedSection } from './solve';
import { sectionTeachingModel } from './teachingModel';
import { renderSectionSolution } from './templates';
import { createSectionRenderPolicy } from './renderPolicy';
import { prismAreaTeachingModel } from './prismAreaTeaching';
import { localesFor } from '../../test/deep.testSupport';

/** The default tier renders the first use in both languages and each later one in one, alternating (`localesFor`); `DEEP=1` renders both everywhere. */
let localeTurn = 0;

afterEach(() => setAppLocale('ru'));
it('presents the real cheap library winner and alternative strip without losing proof coverage or independent witnesses', () => {
  const task = findLibraryTask('supplement1-hexprism-a1b1d')!;
  const loaded = loadLibraryTask(task);
  if (!loaded.ok) throw Error(loaded.error);
  const { scene, slots, statement } = loaded.loaded;
  const assembled = taskSolveInput({
    scene,
    slots,
    scale: { kind: 'plain' },
    taskKind: task.kind,
    statement: { mode: 'scene', edited: false, nodes: statement, generator: { kind: 'library', taskId: task.id } },
  });
  if (!assembled) throw Error('Incomplete library task');
  const input = { ...assembled, method: 'synthetic' as const };
  const prepared = prepareSection(input, 'section', SECTION_AREA_PLANNERS);
  if (prepared.status !== 'ready') throw Error(prepared.reason);
  const result = solvePreparedSection(prepared);
  if (result.status !== 'proved') throw Error(result.status);
  expect(result.proof.applications.some((a) => a.rule === 'section.area-projection' || a.rule === 'section.area-trapezoid-strip')).toBe(
    true,
  );
  const fan = result.attempts.find(
    (a) => a.found.status === 'proved' && a.found.proof.applications.some((app) => app.rule === 'section.area-fan'),
  );
  if (fan?.found.status !== 'proved') throw Error('Missing independent fan comparison');
  expect(result.proof.quality!.cost).toBeLessThan(fan.found.proof.quality!.cost);
  for (const attempt of result.attempts) {
    if (
      attempt.found.status !== 'proved' ||
      !attempt.found.proof.applications.some((a) => ['section.area-projection', 'section.area-trapezoid-strip'].includes(a.rule))
    )
      continue;
    const plan = prepared.plans.find((p) => p.recipe.id === attempt.id)!;
    const proof = attempt.found.proof;
    const model = sectionTeachingModel(plan.snapshot, proof)!;
    expect(model).not.toBeNull();
    // A trace contour needs four construction events; projection then retains
    // the base area, projected vertices, perpendiculars, angle and area identity.
    const ceiling = proof.applications.some((app) => app.rule === 'section.area-projection') ? 9 : 8;
    if (model) {
      expect(model.stages.length).toBeLessThanOrEqual(ceiling);
      expect(new Set(model.stages.flatMap((s) => s.applications))).toEqual(new Set(proof.applications.map((a) => a.id)));
    }
    const reversed = { ...proof, applications: [...proof.applications].reverse() };
    expect(sectionTeachingModel(plan.snapshot, reversed)?.stages.map((s) => s.id)).toEqual(model?.stages.map((s) => s.id));
    for (const locale of localesFor(localeTurn++)) {
      setAppLocale(locale);
      const rendered = renderSectionSolution(plan.snapshot, proof, SECTION_RULES, plan.recipe, createSectionRenderPolicy([plan.snapshot]));
      expect(new Set(Object.values(rendered.rendered.diagnostics).flat())).toEqual(new Set(proof.applications.map((app) => app.id)));
      expect(rendered.solution.steps.length).toBeLessThanOrEqual(ceiling);
      expect(rendered.solution.steps.every((step) => step.lines.reduce((n, line) => n + line.split('\\\\').length, 0) <= 9)).toBe(true);
      expect(rendered.solution.steps.every((s) => s.cues.length > 0 && (s.note?.length ?? 0) <= 340)).toBe(true);
      expect(new Set(rendered.solution.steps.map((s) => s.title)).size).toBe(rendered.solution.steps.length);
      const comparison = rendered.solution.steps.at(-1)!.cues.filter((cue) => cue.kind === 'polygon');
      expect(new Set(comparison.map((cue) => cue.color))).toEqual(new Set(['a', 'b']));
      if (locale === 'en') expect(rendered.solution.steps.map((s) => s.note + s.title).join('')).not.toMatch(/[А-Яа-я]/);
    }
    const foreign = {
      ...proof,
      applications: proof.applications.map((a) => (a.rule === 'area.equilateral' ? { ...a, rule: 'angle.equilateral' as const } : a)),
    };
    if (proof.applications.some((a) => a.rule === 'area.equilateral')) expect(prismAreaTeachingModel(plan.snapshot, foreign)).toBeNull();
  }
}, 120_000);
