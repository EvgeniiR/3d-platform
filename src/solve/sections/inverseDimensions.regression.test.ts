/** Shared inverse dimensions compose with an existing bounded section-area proof; activation stays separate. */
import { afterEach, describe, expect, it } from 'vitest';
import { setAppLocale } from '../../i18n/locale';
import { templateScene } from '../../test/scenes';
import { assembleSolveInput } from '../../tasks/taskSolveInput';
import { radEq, radFromInt } from '../../math/rad';
import { replay } from '../claim/replay';
import { SECTION_AUTHORITY } from '../rules/sectionSources';
import { SECTION_AREA_PLANNERS, SECTION_RULES } from './registry';
import { sectionGoalPolicy } from './goalPolicy';
import { solveSection } from './solve';
import { localesFor } from '../../test/deep.testSupport';

/** The default tier renders the first use in both languages and each later one in one, alternating (`localesFor`); `DEEP=1` renders both everywhere. */
let localeTurn = 0;

afterEach(() => setAppLocale('ru'));
describe('inverse dimensions in a native section-area source', () => {
  it('measures the same diagonal rectangle from direct edges and a stated cube diagonal', () => {
    // A cube with edge4: rectangle ACC1A1 has sides4sqrt(2),4, so squared area512.
    // The independent ceiling allows the three recovered axes plus the existing boundary/area proof.
    for (const locale of localesFor(localeTurn++))
      for (const inverse of [false, true]) {
        setAppLocale(locale);
        const scene = templateScene('cube', inverse ? { definition: 'space-diagonal', spaceDiagonal: '4*sqrt(3)' } : { a: '4' });
        const input = {
          ...assembleSolveInput({ scene, taskKind: 'section', slots: { target: ['figure'], plane: ['A', 'C', 'A1'] } }),
          method: 'synthetic' as const,
        };
        const outcome = solveSection(input, 'section', { planners: SECTION_AREA_PLANNERS });
        expect(outcome.status, 'error' in outcome ? outcome.error : 'reason' in outcome ? outcome.reason : outcome.status).toBe('proved');
        if (outcome.status !== 'proved') throw new Error('A source search proof is required');
        expect(radEq(outcome.squaredArea, radFromInt(512))).toBe(true);
        expect(outcome.visibleSteps).toBeLessThanOrEqual(18);
        expect(outcome.proof.applications.some((app) => app.rule === 'inverse.box-edge')).toBe(inverse);
        const checked = replay(outcome.snapshot, outcome.candidate, outcome.store, SECTION_RULES, undefined, SECTION_AUTHORITY, {
          context: outcome.proof.context,
          goalPolicy: sectionGoalPolicy(outcome.snapshot, outcome.proof.context),
        });
        expect(checked.ok, !checked.ok ? checked.error : '').toBe(true);
        expect(outcome.solution.steps.every((step) => step.cues.length && step.note && step.note.length <= 340)).toBe(true);
        if (locale === 'en') expect(outcome.solution.steps.flatMap((step) => [step.title, step.note]).join('\n')).not.toMatch(/[А-Яа-я]/);
      }
  }, 30_000);
});
