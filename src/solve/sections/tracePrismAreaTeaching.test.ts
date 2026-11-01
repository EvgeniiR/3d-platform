import { vEq } from '../../math/vec3';
import { afterEach, expect, it } from 'vitest';
import { setAppLocale } from '../../i18n/locale';
import { templateScene } from '../../test/scenes';
import { assembleSolveInput } from '../../tasks/taskSolveInput';
import { application, ref } from '../claim/core.testSupport';
import { factKey, stableKey } from '../claim/identity';
import type { Application, EvidenceRef, FactEntry } from '../claim/types';
import { replay } from '../claim/replay';
import { focusRules } from '../planning/focus';
import { SECTION_AUTHORITY } from '../rules/sectionSources';
import { prepareSection } from './prepare';
import { SECTION_RULES } from './registry';
import { sectionGoalPolicy } from './goalPolicy';
import { tracePrismAreaTeachingModel } from './tracePrismAreaTeaching';
import { sectionTeachingModel } from './teachingModel';
import { createSectionRenderPolicy } from './renderPolicy';
import { renderSectionSolution } from './templates';

/** Check the finite trace/strip producer directly; presentation tests need no competing search. */
function fixture(a: string, h: string, rename = false) {
  const scene = templateScene('prism', { n: '6', a, h });
  if (rename)
    scene.points.forEach((point, i) => {
      point.name = `V${i + 1}`;
    });
  const input = {
    ...assembleSolveInput({ scene, taskKind: 'section', slots: { plane: ['A1', 'B1', 'D'] } }),
    method: 'synthetic' as const,
  };
  const prepared = prepareSection(input, 'section', []);
  if (prepared.status !== 'ready') throw Error(prepared.reason);
  const plan = prepared.plans.find(
    ({ recipe }) =>
      recipe.demands.some(({ binding }) => binding.kind === 'section.area-trapezoid-strip') &&
      recipe.demands.some(({ binding }) => binding.kind === 'regular.transversal-division'),
  );
  if (!plan) throw Error('Missing general trace/strip proposal');
  const { snapshot, recipe } = plan,
    rules = focusRules(snapshot, recipe.demands, SECTION_RULES, recipe.ruleIds, { finiteOnly: true });
  const facts = new Map<string, FactEntry>(),
    evidence = new Map<string, EvidenceRef>(),
    apps = new Map<string, Application>(),
    applied = new Set<string>();
  for (let round = 0; round < 25; round++) {
    let progress = false;
    for (const rule of rules)
      for (const proposal of rule.propose({ snapshot, facts: [...facts.values()], spend: () => true })) {
        const binding = stableKey(proposal.binding);
        if (applied.has(binding)) continue;
        const checked = rule.check(
          snapshot,
          proposal.binding,
          proposal.premises.map((key) => facts.get(key)!.claim),
        );
        if (!checked) throw Error(`Unchecked fixture theorem ${rule.id}`);
        applied.add(binding);
        const app = application(
          snapshot,
          proposal.binding,
          proposal.premises.map((key) => evidence.get(key)!),
          checked.outputs,
          checked.introduces,
        );
        apps.set(app.id, app);
        checked.outputs.forEach((claim, index) => {
          const key = factKey(claim);
          if (!facts.has(key)) {
            facts.set(key, { key, claim });
            evidence.set(key, ref(app, index));
            progress = true;
          }
        });
      }
    if (!progress) break;
  }
  const goal = [...facts.values()].find(({ claim }) => claim.kind === 'section-area-sq');
  if (!goal) throw Error('Missing finite area proof');
  const root = evidence.get(goal.key)!,
    reached = new Set<string>();
  const visit = (r: EvidenceRef) => {
    if (reached.has(r.app)) return;
    reached.add(r.app);
    apps.get(r.app)!.premises.forEach(visit);
  };
  visit(root);
  const checked = replay(
    snapshot,
    { root, applications: [...reached] },
    Object.fromEntries(apps),
    SECTION_RULES,
    plan.limits,
    SECTION_AUTHORITY,
    { context: prepared.context, goalPolicy: sectionGoalPolicy(snapshot, prepared.context) },
  );
  if (!checked.ok) throw Error(checked.error);
  return { snapshot, proof: checked.proof, recipe };
}
afterEach(() => setAppLocale('ru'));
it.each([
  ['2', '3', false],
  ['3/2', 'sqrt(2)', true],
] as const)('retains complete trace construction and strip reasoning for a=%s h=%s', (a, h, rename) => {
  const { snapshot, proof, recipe } = fixture(a, h, rename);
  const model = tracePrismAreaTeachingModel(snapshot, proof)!;
  expect(model).not.toBeNull();
  expect(model.stages).toHaveLength(8);
  expect(new Set(model.stages.flatMap((s) => s.applications))).toEqual(new Set(proof.applications.map((app) => app.id)));
  expect(
    model.stages
      .filter((s) => s.id.startsWith('prism-trace'))
      .every((stage) => stage.applications.flatMap((id) => proof.applications.find((a) => a.id === id)!.introduces).length === 1),
  ).toBe(true);
  expect(sectionTeachingModel(snapshot, { ...proof, applications: [...proof.applications].reverse() })?.stages.map((s) => s.id)).toEqual(
    model.stages.map((s) => s.id),
  );
  for (const locale of ['ru', 'en'] as const) {
    setAppLocale(locale);
    const rendered = renderSectionSolution(snapshot, proof, SECTION_RULES, recipe, createSectionRenderPolicy([snapshot]));
    // A stage whose rows pass the board's bound is split in two by the renderer, so the steps number the stages or one more.
    expect(rendered.solution.steps.length).toBeGreaterThanOrEqual(model.stages.length);
    expect(rendered.solution.steps.length).toBeLessThanOrEqual(model.stages.length + 1);
    expect(rendered.solution.steps.every((step) => step.cues.length > 0 && (step.note?.length ?? 0) <= 340)).toBe(true);
    expect(new Set(rendered.solution.steps.map((step) => step.title)).size).toBe(rendered.solution.steps.length);
    const three = proof.applications.find((app) => app.binding.kind === 'perpendicular.three')!;
    if (three.binding.kind !== 'perpendicular.three') throw Error('Expected height witness');
    const t = three.binding;
    const required = [[t.point, t.projection], [t.projection, t.foot], [t.point, t.foot], t.line];
    const height = rendered.solution.steps.find((step) =>
      required.every(([a, b]) =>
        step.cues.some((cue) => {
          if (cue.kind !== 'segment') return false;
          return (
            (vEq(cue.from, proof.points[a]) && vEq(cue.to, proof.points[b])) ||
            (vEq(cue.from, proof.points[b]) && vEq(cue.to, proof.points[a]))
          );
        }),
      ),
    );
    expect(height).toBeDefined();
    expect(height!.cues.some((cue) => cue.kind === 'angle' && vEq(cue.at, proof.points[t.projection]))).toBe(true);
    const heightStage = model.stages.find((stage) => stage.applications.includes(three.id))!;
    expect(heightStage.rows.some((row) => row.app === three.id)).toBe(true);
    if (locale === 'en') expect(rendered.solution.steps.map((s) => s.title + s.note).join('')).not.toMatch(/[А-Яа-я]/);
    const result = rendered.solution.steps.at(-1)!.cues;
    expect(new Set(result.filter((cue) => cue.kind === 'polygon').map((cue) => cue.color))).toEqual(new Set(['a', 'b']));
  }
  const missing = { ...proof, applications: proof.applications.filter((app) => app.rule !== 'regular.transversal-division') };
  expect(tracePrismAreaTeachingModel(snapshot, missing)).toBeNull();
});
