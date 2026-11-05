/** Real source arguments retain the reviewed school ceilings and complete bilingual publication checks. */
import { afterEach, describe, expect, it } from 'vitest';
import { renderToString } from 'katex';
import { setAppLocale } from '../../i18n/locale';
import { buildRenderPlan } from '../claim/render';
import { checkPrintedProof } from '../claim/presentationFinalize';
import { createSectionRenderPolicy } from './renderPolicy';
import { SECTION_RULES } from './registry';
import { renderSectionSolution } from './templates';
import { teachingFixture } from './teaching.testSupport';

afterEach(() => setAppLocale('ru'));
describe('checked section teaching stages', () => {
  it.each([
    // The block counts are the packing of complete notes at the 6-line card (340-character note). The cube's proof carries about
    // 4,760 characters of mandatory notes, so no packing of it goes below 14 cards.
    ['pyramid', false, false, 11, 45, 5],
    ['pyramid', false, true, 10, 45, 5],
    // The fan alternative withdraws the area by perpendicular diagonals, which the public proof takes, so no solve goes this way. Its
    // bars are measured on the proof this fixture selects; a fan of cost 50 exists with `metric.pythagoras-leg` withdrawn as well.
    ['pyramid', true, false, 12, 59, 5],
    ['cube', false, false, 18, 80, 8],
    ['cube', false, true, 20, 80, 8],
  ] as const)(
    'publishes the original %s school argument; alternative=%s, authored=%s',
    (family, fan, authored, blocks, cost, introductions) => {
      const fixture = teachingFixture(family, fan, authored);
      const before = JSON.stringify(fixture.proof.applications, (_key, value) => (typeof value === 'bigint' ? value.toString() : value));
      const policy = createSectionRenderPolicy([fixture.snapshot]);
      const plan = buildRenderPlan(fixture.snapshot, fixture.proof, SECTION_RULES, { policy });
      expect(fixture.proof.cost).toBeLessThanOrEqual(cost);
      for (const locale of ['ru', 'en'] as const) {
        setAppLocale(locale);
        const result = renderSectionSolution(fixture.snapshot, fixture.proof, SECTION_RULES, fixture.recipe, policy, plan);
        expect(result.derivation.gaps).toEqual([]);
        expect(result.solution.steps.length).toBeLessThanOrEqual(blocks);
        for (const step of result.solution.steps) {
          expect(step.lines.length).toBeGreaterThan(0);
          expect(step.lines.reduce((count, line) => count + 1 + (line.match(/\\\\/g)?.length ?? 0), 0)).toBeLessThanOrEqual(9);
          expect(step.note).toBeTruthy();
          expect(step.note!.length).toBeLessThanOrEqual(340);
          expect(step.cues.length).toBeGreaterThan(0);
          for (const line of step.lines) expect(() => renderToString(line, { throwOnError: true })).not.toThrow();
          if (locale === 'en') {
            expect(step.note).not.toMatch(/[А-Яа-яЁё]/);
            expect(step.title).not.toMatch(/[А-Яа-яЁё]/);
          }
        }
        const definitions = result.solution.steps.flatMap((step) => step.definedPoints ?? (step.defines ? [step.defines] : []));
        expect(definitions.length).toBeLessThanOrEqual(introductions);
        expect(new Set(definitions).size).toBe(definitions.length);
        if (authored) expect(result.rendered.names[family === 'cube' ? 'K' : 'M']).toBe('Authored midpoint');
      }
      expect(JSON.stringify(fixture.proof.applications, (_key, value) => (typeof value === 'bigint' ? value.toString() : value))).toBe(
        before,
      );
      expect(
        buildRenderPlan(fixture.snapshot, { ...fixture.proof, applications: [...fixture.proof.applications].reverse() }, SECTION_RULES, {
          policy,
        }),
      ).toEqual(plan);
    },
  );
  it.each(['cube', 'pyramid'] as const)('rejects missing displayed construction despite a replayed %s theorem graph', (family) => {
    const fixture = teachingFixture(family);
    const introduction = fixture.solution.steps.findIndex((step) => step.defines || step.definedPoints?.length);
    expect(introduction).toBeGreaterThanOrEqual(0);
    const steps = fixture.solution.steps.map((step, at) =>
      at === introduction ? { ...step, defines: undefined, definedPoints: undefined } : step,
    );
    expect(() =>
      checkPrintedProof(fixture.proof, { solution: { ...fixture.solution, steps }, rendered: fixture.rendered }, fixture.snapshot),
    ).toThrow();
  });
});
