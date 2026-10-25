/** Source → real bounded search → independent replay → final teaching steps.
 * These engineering bounds remain agent-drafted/unreviewed; worksheet tests are separate. */
import { afterEach, describe, expect, it } from 'vitest';
import { renderToString } from 'katex';
import { setAppLocale } from '../../i18n/locale';
import { plainName } from '../../math/format';
import { radEq, radFromRat } from '../../math/rad';
import { rat, ratAdd, ratMul, ratSub } from '../../math/rational';
import { replay } from '../claim/replay';
import { SECTION_AUTHORITY } from '../rules/sectionSources';
import { SECTION_MIGRATION_REFERENCES } from '../bench/references.section-migration';
import { corpusDiagnostics } from '../bench/corpus';
import { serializeProofDiagnostics } from '../bench/proofDiagnostics';
import { createBaseline, scoreCorpus, type ReferenceYardstick, type ScorerRecord } from '../bench/scorer';
import { sectionGoalPolicy } from './goalPolicy';
import { sectionInput } from './prepare.testSupport';
import { SECTION_AREA_PLANNERS, SECTION_RULES } from './registry';
import { createSectionRenderPolicy } from './renderPolicy';
import { solveSection } from './solve';
import { renderSectionSolution } from './templates';
import { prepareSection } from './prepare';
import { localesFor } from '../../test/deep.testSupport';

/** The default tier renders the first use in both languages and each later one in one, alternating (`localesFor`); `DEEP=1` renders both everywhere. */
let localeTurn = 0;

afterEach(() => setAppLocale('ru'));

// Assigned before tuning. Membership and human review are independent attributes.
const cases = [
  { family: 'cube', size: '6', n: 6, d: 1, share: '1/3', tn: 1, td: 3, membership: 'calibration' },
  { family: 'pyramid', size: '6', n: 6, d: 1, share: '1/3', tn: 1, td: 3, membership: 'calibration' },
  { family: 'cube', size: '1/2', n: 1, d: 2, share: '4/5', tn: 4, td: 5, membership: 'calibration' },
  { family: 'cube', size: '5/2', n: 5, d: 2, share: '1/5', tn: 1, td: 5, membership: 'held-out' },
  { family: 'pyramid', size: '5/2', n: 5, d: 2, share: '1/3', tn: 1, td: 3, membership: 'held-out' },
] as const;

describe('standalone section source acceptance', () => {
  it.each(cases)(
    'accepts $family size=$size share=$share ($membership)',
    (c) => {
      const input = { ...sectionInput(c.family, c.share, c.size), method: 'synthetic' as const, chapter: 'perpendicularity' as const };
      // Vary source order and authored names without editing any admitted theorem inventory.
      if (c.membership === 'held-out') {
        if (input.faces) input.faces = [...input.faces].reverse();
        input.scene!.points.find((p) => p.id === (c.family === 'cube' ? 'K' : 'M'))!.name = 'Teacher point';
      }
      const outcome = solveSection(input, 'section', { planners: SECTION_AREA_PLANNERS });
      expect(
        outcome.status,
        JSON.stringify(outcome, (_k, v) => (typeof v === 'bigint' ? String(v) : v)),
      ).toBe('proved');
      if (outcome.status !== 'proved') return;
      const a = rat(c.n, c.d),
        t = rat(c.tn, c.td),
        a2 = ratMul(a, a),
        a4 = ratMul(a2, a2);
      // Independent projection: square minus two right triangles, cos²=1/3.
      // Pyramid: perpendicular section diagonals give S²=a⁴/6 for h=a.
      const projected = ratSub(ratAdd(rat(1, 2), t), ratMul(t, t));
      const expected = radFromRat(ratMul(a4, c.family === 'cube' ? ratMul(rat(3), ratMul(projected, projected)) : rat(1, 6)));
      expect(radEq(outcome.squaredArea, expected)).toBe(true);
      const prepared = prepareSection(input, 'section', SECTION_AREA_PLANNERS);
      if (prepared.status !== 'ready') throw Error('Source admission changed after search');
      const selected = prepared.plans.find((p) => p.recipe.id === outcome.planId)!;
      const independentlyChecked = replay(
        outcome.snapshot,
        outcome.candidate,
        outcome.store,
        SECTION_RULES,
        selected.limits,
        SECTION_AUTHORITY,
        {
          context: outcome.proof.context,
          goalPolicy: sectionGoalPolicy(outcome.snapshot, outcome.proof.context),
        },
      );
      expect(independentlyChecked.ok, !independentlyChecked.ok ? independentlyChecked.error : '').toBe(true);
      if (!independentlyChecked.ok) return;
      expect(independentlyChecked.proof).toEqual(outcome.proof);
      const recipe = selected.recipe;
      const policy = createSectionRenderPolicy(prepared.plans.map((p) => p.snapshot));
      for (const locale of localesFor(localeTurn++)) {
        setAppLocale(locale);
        const { solution, rendered } = renderSectionSolution(
          outcome.snapshot,
          independentlyChecked.proof,
          SECTION_RULES,
          recipe,
          policy,
          outcome.renderPlan,
        );
        const assigned = Object.values(rendered.diagnostics).flat();
        expect(new Set(assigned)).toEqual(new Set(outcome.proof.applications.map((a) => a.id)));
        expect(assigned.length).toBe(outcome.proof.applications.length);
        const record: ScorerRecord = {
          task: `standalone-${c.family}-${c.size}-${c.share}`,
          method: 'synthetic',
          kind: 'section',
          status: 'ok',
          stepCount: solution.steps.length,
          steps: solution.steps,
          answer: { tex: solution.answerTex ?? null, text: solution.answerText ?? null },
          diagnostics: {
            ...corpusDiagnostics('synthetic', solution.steps, true),
            semanticProof: serializeProofDiagnostics(
              { kind: 'semantic-proof', proof: outcome.proof, blocks: rendered.diagnostics },
              solution.steps,
              'synthetic',
            ),
          },
        };
        const reference: ReferenceYardstick = {
          task: record.task,
          method: 'synthetic',
          teacherSteps: SECTION_MIGRATION_REFERENCES.find(
            (r) => r.task === (c.family === 'cube' ? 'supplement1-cube-parallel-a1bc1' : 'supplement1-pyramid-mc-parallel-bd'),
          )!.teacherSteps,
          keyRules: [],
          acceptance: { basis: 'engineering-milestone', membership: c.membership, maxSteps: c.family === 'cube' ? 8 : 6 },
        };
        expect(scoreCorpus([record], createBaseline([record], [record]), [reference]).regressions).toEqual([]);
        const definitions = solution.steps.flatMap((s) => s.definedPoints ?? (s.defines ? [s.defines] : []));
        expect(new Set(definitions).size).toBe(definitions.length);
        expect(definitions.length).toBeGreaterThan(0);
        const auxiliaryLabels = new Set(
          Object.entries(outcome.snapshot.points)
            .filter(([, p]) => p.origin === 'auxiliary')
            .map(([id]) => plainName(rendered.names[id])),
        );
        const introduced = new Set<string>();
        for (const step of solution.steps) {
          (step.definedPoints ?? (step.defines ? [step.defines] : [])).forEach((name) => introduced.add(plainName(name)));
          for (const cue of step.cues) {
            if (cue.kind === 'point' && cue.label && auxiliaryLabels.has(plainName(cue.label)))
              expect(introduced.has(plainName(cue.label)), `Point ${cue.label} must be defined before its cue`).toBe(true);
          }
          expect(step.title.trim()).not.toBe('');
          expect(step.note?.trim().length).toBeGreaterThan(0);
          expect(step.note!.length).toBeLessThanOrEqual(340);
          expect(step.cues.length).toBeGreaterThan(0);
          expect(step.lines.length).toBeGreaterThan(0);
          expect(step.lines.reduce((n, line) => n + 1 + (line.match(/\\\\/g)?.length ?? 0), 0)).toBeLessThanOrEqual(9);
          for (const line of step.lines) {
            expect(() => renderToString(line, { throwOnError: true })).not.toThrow();
            for (const side of line.split('=')) expect((side.replace(/\\overline/g, '').match(/[+]/g) ?? []).length).toBeLessThanOrEqual(1);
          }
          if (locale === 'en') expect(step.title + step.note).not.toMatch(/[А-Яа-яЁё]/);
        }
        if (c.membership === 'held-out') expect(Object.values(rendered.names)).toContain('Teacher point');
        if (c.size === '6') expect(solution.answerTex).toBe(c.family === 'cube' ? 'S = 26\\sqrt{3}' : 'S = 6\\sqrt{6}');
      }
    },
    120_000,
  );
});
