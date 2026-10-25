import { afterEach, describe, expect, it } from 'vitest';
import { renderToString } from 'katex';
import { Window } from 'happy-dom';
import { setAppLocale } from '../../i18n/locale';
import { buildRenderPlan, renderProof } from '../claim/render';
import { createTeachingTemplate } from './teachingTemplate';
import { SECTION_RULES } from './registry';
import { createSectionRenderPolicy } from './renderPolicy';
import { sectionTeachingModel } from './teachingModel';
import { renderSectionSolution } from './templates';
import { teachingFixture } from './teaching.testSupport';
import { localesFor } from '../../test/deep.testSupport';

/** The default tier renders the first use in both languages and each later one in one, alternating (`localesFor`); `DEEP=1` renders both everywhere. */
let localeTurn = 0;

afterEach(() => setAppLocale('ru'));

describe('checked section teaching stages', () => {
  it.each([
    ['pyramid', false, false, 6, 45, 5],
    ['pyramid', false, true, 6, 45, 5],
    ['pyramid', true, false, 6, 50, 5],
    ['cube', false, false, 7, 80, 8],
    ['cube', false, true, 7, 80, 8],
  ] as const)('presents the source-replayed %s worksheet; fan=%s, authored=%s', (family, fan, authored, blocks, cost, introductions) => {
    const f = teachingFixture(family, fan, authored);
    const model = sectionTeachingModel(f.snapshot, f.proof);
    expect(model).not.toBeNull();
    const policy = createSectionRenderPolicy([f.snapshot]);
    const plan = buildRenderPlan(f.snapshot, f.proof, SECTION_RULES, { policy });
    expect(plan.blocks).toHaveLength(blocks);
    expect(plan.cost).toBe(f.proof.cost);
    expect(plan.cost).toBe(cost);
    const before = JSON.stringify(f.proof.applications, (_k, v) => (typeof v === 'bigint' ? v.toString() : v));
    for (const locale of localesFor(localeTurn++)) {
      setAppLocale(locale);
      const { solution, rendered } = renderSectionSolution(f.snapshot, f.proof, SECTION_RULES, f.recipe, policy, plan);
      expect(new Set(Object.values(rendered.diagnostics).flat())).toEqual(new Set(f.proof.applications.map((a) => a.id)));
      expect(Object.values(rendered.diagnostics).flat()).toHaveLength(f.proof.applications.length);
      expect(solution.answerTex).toBe(family === 'cube' ? 'S = 26\\sqrt{3}' : 'S = 6\\sqrt{6}');
      for (const step of solution.steps) {
        expect(step.lines.length).toBeGreaterThan(0);
        expect(step.lines.reduce((n, line) => n + 1 + (line.match(/\\\\/g)?.length ?? 0), 0)).toBeLessThanOrEqual(9);
        expect(step.note!.length).toBeLessThanOrEqual(340);
        expect(step.cues.length).toBeGreaterThan(0);
        for (const line of step.lines) {
          expect(() => renderToString(line, { throwOnError: true })).not.toThrow();
          for (const side of line.split('=')) expect((side.replace(/\\overline/g, '').match(/[+]/g) ?? []).length).toBeLessThanOrEqual(1);
        }
        if (locale === 'en') {
          expect(step.note).not.toMatch(/[А-Яа-яЁё]/);
          expect(step.title).not.toMatch(/[А-Яа-яЁё]/);
        }
      }
      const defined = solution.steps.flatMap((step) => step.definedPoints ?? (step.defines ? [step.defines] : []));
      expect(defined).toHaveLength(introductions);
      if (authored) expect(rendered.names[family === 'cube' ? 'K' : 'M']).toBe('Authored midpoint');
    }
    expect(JSON.stringify(f.proof.applications, (_k, v) => (typeof v === 'bigint' ? v.toString() : v))).toBe(before);
    const reverse = { ...f.proof, applications: [...f.proof.applications].reverse() };
    const reversePlan = buildRenderPlan(f.snapshot, reverse, SECTION_RULES, { policy });
    expect(reversePlan).toEqual(plan);
    expect(renderSectionSolution(f.snapshot, reverse, SECTION_RULES, f.recipe, policy, reversePlan).solution).toEqual(
      renderSectionSolution(f.snapshot, f.proof, SECTION_RULES, f.recipe, policy, plan).solution,
    );
  });
  it.each([
    ['cube', '1/2', '1/5'],
    ['cube', '5/2', '4/5'],
    ['pyramid', '1/2', '1/3'],
    ['pyramid', '5/2', '1/3'],
  ] as const)('keeps exact substitutions bounded for %s, size=%s, share=%s', (family, size, share) => {
    const f = teachingFixture(family, false, false, size, share);
    const policy = createSectionRenderPolicy([f.snapshot]);
    const plan = buildRenderPlan(f.snapshot, f.proof, SECTION_RULES, { policy });
    expect(plan.blocks).toHaveLength(family === 'cube' ? 7 : 6);
    setAppLocale('en');
    const { solution } = renderSectionSolution(f.snapshot, f.proof, SECTION_RULES, f.recipe, policy, plan);
    for (const step of solution.steps) {
      expect(step.lines.length).toBeLessThanOrEqual(9);
      const holder = new Window().document.createElement('div');
      for (const line of step.lines) {
        holder.innerHTML = renderToString(line, { output: 'mathml', throwOnError: true });
        expect(holder.querySelector('mfrac mfrac')).toBeNull();
      }
    }
  });
  it.each(['cube', 'pyramid'] as const)('rejects displayed use before construction despite valid %s application order', (family) => {
    const f = teachingFixture(family);
    const model = sectionTeachingModel(f.snapshot, f.proof)!;
    const policy = createSectionRenderPolicy([f.snapshot]);
    const plan = buildRenderPlan(f.snapshot, f.proof, SECTION_RULES, { policy });
    // Reverse only displayed rows, leaving the independently checked DAG and its
    // topological application visits intact. Both schemas contain derived uses.
    const reordered = {
      ...model,
      stages: model.stages.map((stage) => ({ ...stage, rows: [...stage.rows].reverse() })),
    };
    expect(() => renderProof(f.snapshot, f.proof, plan, createTeachingTemplate(f.snapshot, f.proof, reordered))).toThrow(
      'before its displayed construction',
    );
  });

  it('rejects malformed cost and retained evidence in isolated policy fixtures', () => {
    const f = teachingFixture();
    expect(sectionTeachingModel(f.snapshot, { ...f.proof, cost: f.proof.cost - 1 })).toBeNull();
    const index = f.proof.applications.findIndex((a) => a.premises.length);
    const changed = [...f.proof.applications];
    const app = changed[index];
    changed[index] = { ...app, premises: [{ ...app.premises[0], output: 999 }, ...app.premises.slice(1)] };
    expect(sectionTeachingModel(f.snapshot, { ...f.proof, applications: changed })).toBeNull();
  });
  it('falls back for a partial or foreign proof instead of inventing a complete teaching route', () => {
    const f = teachingFixture();
    expect(sectionTeachingModel(f.snapshot, { ...f.proof, snapshot: 'foreign' })).toBeNull();
    expect(sectionTeachingModel(f.snapshot, { ...f.proof, applications: f.proof.applications.slice(0, -1) })).toBeNull();
  });
});
