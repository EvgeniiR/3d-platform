/** Source-to-replay acceptance for complete general-solid area arguments. */
import { afterEach, describe, expect, it } from 'vitest';
import { renderToString } from 'katex';
import { Window } from 'happy-dom';
import { radEq, radFromRat } from '../../math/rad';
import { rat } from '../../math/rational';
import { LIBRARY } from '../../tasks/library';
import { libraryInput } from '../../tasks/libraryCorpus.testSupport';
import { setAppLocale } from '../../i18n/locale';
import { search } from '../claim/search';
import { buildRenderPlan, renderProof } from '../claim/render';
import { focusRules } from '../planning/focus';
import { SECTION_AUTHORITY } from '../rules/sectionSources';
import { SECTION_RULES } from './registry';
import { prepareSection } from './prepare';
import { parallelFaceSectionCorners } from './parallelFaceSectionStrategies';
import { extendParallelFaceSectionAreaRecipes } from './parallelFaceSectionAreaStrategies';
import { extendRightGeneralPrismAreaRecipe } from './generalSectionAreaMetrics';
import { generalParallelFaceAreaTeachingModel } from './generalParallelFaceAreaTeaching';
import { createTeachingTemplate } from './teachingTemplate';
import { teachingPartitions } from './teachingModel';
import { sectionGoalPolicy } from './goalPolicy';
import { sectionTraceCertificate } from './traceCertificate';
import type { SectionPlanner } from './types';
import { localesFor } from '../../test/deep.testSupport';

/** The default tier renders the first use in both languages and each later one in one, alternating (`localesFor`); `DEEP=1` renders both everywhere. */
let localeTurn = 0;

const planner: SectionPlanner = (input) =>
  parallelFaceSectionCorners(input).flatMap((c) => {
    const right = extendRightGeneralPrismAreaRecipe(input.base, input.context, c);
    return right ? [right] : extendParallelFaceSectionAreaRecipes(input.base, input.context, c);
  });
afterEach(() => setAppLocale('ru'));
describe('searched general-source complete area teaching', () => {
  it.each([
    ['supplement1-parallelogram-pyramid-abk', 5, 1024, 3],
    ['supplement1-parallelepiped-a1d1-midpoint', 4, 144, 1],
    ['supplement1-prism-kb1c1-oblique-base', 5, 3675, 4],
  ] as const)(
    '%s retains every checked theorem within %i full steps',
    (id, limit, numerator, denominator) => {
      const input = { ...libraryInput(LIBRARY.find((t) => t.id === id)!).input, method: 'traces' as const };
      const task = prepareSection(input, 'section', planner);
      if (task.status !== 'ready') throw Error(JSON.stringify(task));
      const { snapshot, recipe } = task.plans[0];
      const found = search({
        snapshot,
        context: task.context,
        authority: SECTION_AUTHORITY,
        rules: focusRules(snapshot, recipe.demands, SECTION_RULES, recipe.ruleIds, { gated: true }),
        producers: 'first',
        goal: (c) => c.kind === 'section-area-sq',
        goalPolicy: sectionGoalPolicy(snapshot, task.context),
        limits: { ...task.plans[0].limits, proposals: 70 * recipe.demands.length },
      });
      expect(found.status, found.status === 'proved' ? '' : JSON.stringify(found)).toBe('proved');
      if (found.status !== 'proved') return;
      const proof = found.proof,
        model = generalParallelFaceAreaTeachingModel(snapshot, proof);
      expect(sectionTraceCertificate(snapshot, recipe, proof)).not.toBeNull();
      expect(model).not.toBeNull();
      if (!model) return;
      const goal = proof.applications.find((a) => a.id === proof.root.app)!.outputs[proof.root.output];
      expect(goal.kind).toBe('section-area-sq');
      if (goal.kind === 'section-area-sq') expect(radEq(goal.value, radFromRat(rat(numerator, denominator)))).toBe(true);
      if (id.includes('prism-kb1c1')) {
        expect(proof.applications.some((a) => a.rule === 'construction.foot-line')).toBe(false);
        expect(
          proof.applications
            .filter((a) => a.rule === 'section.area-parallel-bases')
            .every((a) => a.binding.kind === 'section.area-parallel-bases' && snapshot.points[a.binding.foot].name === 'K'),
        ).toBe(true);
      }
      const before = JSON.stringify(proof, (_k, v) => (typeof v === 'bigint' ? String(v) : v));
      const reversedModel = generalParallelFaceAreaTeachingModel(snapshot, { ...proof, applications: [...proof.applications].reverse() });
      expect(reversedModel).not.toBeNull();
      expect(reversedModel?.stages.map(({ rows, ...stage }) => ({ ...stage, rows: rows.map((r) => r.app) }))).toEqual(
        model.stages.map(({ rows, ...stage }) => ({ ...stage, rows: rows.map((r) => r.app) })),
      );
      const policy = {
        id: 'test.general-area-teaching',
        partition: () => model.stages.map((s) => s.applications),
        split: (block: Parameters<typeof teachingPartitions>[0]) => teachingPartitions(block, model),
      };
      const plan = buildRenderPlan(snapshot, proof, SECTION_RULES, { policy });
      expect(plan.blocks.length).toBeLessThanOrEqual(limit);
      for (const locale of localesFor(localeTurn++)) {
        setAppLocale(locale);
        const rendered = renderProof(snapshot, proof, plan, createTeachingTemplate(snapshot, proof, model));
        expect(new Set(Object.values(rendered.diagnostics).flat())).toEqual(new Set(proof.applications.map((a) => a.id)));
        expect(Object.values(rendered.diagnostics).flat()).toHaveLength(proof.applications.length);
        for (const step of rendered.steps) {
          expect(step.lines.reduce((n, l) => n + 1 + (l.match(/\\\\/g)?.length ?? 0), 0)).toBeLessThanOrEqual(9);
          expect(step.note!.length).toBeLessThanOrEqual(340);
          expect(step.cues.length).toBeGreaterThan(0);
          for (const line of step.lines) {
            expect(() => renderToString(line, { throwOnError: true })).not.toThrow();
            const holder = new Window().document.createElement('div');
            holder.innerHTML = renderToString(line, { output: 'mathml', throwOnError: true });
            expect(holder.querySelector('mfrac mfrac')).toBeNull();
            expect(line).not.toMatch(/ : 2(?:$|=)/);
            for (const side of line.split('=')) expect((side.match(/[+]/g) ?? []).length).toBeLessThanOrEqual(1);
          }
          if (locale === 'en') {
            expect(step.note).not.toMatch(/[А-Яа-яЁё]/);
            expect(step.title).not.toMatch(/[А-Яа-яЁё]/);
          }
        }
      }
      expect(JSON.stringify(proof, (_k, v) => (typeof v === 'bigint' ? String(v) : v))).toBe(before);
    },
    120_000,
  );
});
