/** Independent frozen references across source admission, replay and final RU/EN presentation. */
import { afterEach, describe, expect, it } from 'vitest';
import { renderToString } from 'katex';
import { setAppLocale } from '../../i18n/locale';
import { radEq } from '../../math/rad';
import { loadLibraryTask } from '../../tasks/library';
import { taskSolveInput } from '../../tasks/taskSolveInput';
import { angleMethodPolicy } from '../angles/methodPolicy';
import { prepareAngle } from '../angles/prepare';
import { ANGLE_RULES } from '../angles/registry';
import { solveAngle } from '../angles/solve';
import { replay } from '../claim/replay';
import { FIGURE_AUTHORITY } from '../rules/figureSources';
import { SECTION_AUTHORITY } from '../rules/sectionSources';
import { sectionGoalPolicy } from '../sections/goalPolicy';
import { SECTION_KIND_PLANNERS, SECTION_RULES } from '../sections/registry';
import { solveSection } from '../sections/solve';
import { skewMethodPolicy } from '../skew/methodPolicy';
import { prepareSkew } from '../skew/prepare';
import { SKEW_RULES } from '../skew/registry';
import { solveSkew } from '../skew/solve';
import { solve } from '../solvers';
import { corpusDiagnostics } from './corpus';
import { NATIVE_FAMILY_REFERENCES } from './references.native-families';
import { serializeProofDiagnostics } from './proofDiagnostics';
import { createBaseline, scoreCorpus, type ScorerRecord } from './scorer';
import { localesFor } from '../../test/deep.testSupport';

/** The default tier renders the first use in both languages and each later one in one, alternating (`localesFor`); `DEEP=1` renders both everywhere. */
let localeTurn = 0;

afterEach(() => setAppLocale('ru'));

/** Skew-line sources the skew solver does not prove at present; the gap is listed in the producer inventory of the solver notes. */
const UNPROVED = new Set(['native-skew-pyramid-14-9', 'native-skew-pyramid-shallow', 'native-skew-pyramid-apex-foot']);

describe('native family source acceptance against independent references', () => {
  it.each(NATIVE_FAMILY_REFERENCES.filter((reference) => !UNPROVED.has(reference.task)))('$task ($family)', (reference) => {
    for (const locale of localesFor(localeTurn++)) {
      setAppLocale(locale);
      const loaded = loadLibraryTask(reference.source);
      if (!loaded.ok) throw Error(loaded.error);
      const { scene, slots, statement } = loaded.loaded;
      const input = taskSolveInput({
        scene,
        slots,
        scale: { kind: 'plain' },
        taskKind: reference.source.kind,
        statement: { mode: 'scene', edited: false, nodes: statement },
      });
      if (!input) throw Error('Missing source task input');
      input.method = 'synthetic';
      input.chapter = 'perpendicularity';
      const outcome =
        reference.family === 'angle'
          ? solveAngle('angle-planes', input, { rules: ANGLE_RULES })
          : reference.family === 'skew'
            ? solveSkew(input, { rules: SKEW_RULES })
            : solveSection(input, 'section-kind', { planners: SECTION_KIND_PLANNERS });
      expect(outcome.status, `${reference.task}: ${outcome.status}`).toBe('proved');
      if (outcome.status !== 'proved') continue;
      if (reference.expected.quantity === 'cosine-angle') {
        if (typeof outcome.value === 'string' || !('cosSquared' in outcome.value)) throw Error('Missing angle value');
        expect(radEq(outcome.value.cosSquared, reference.expected.squared)).toBe(true);
      } else if (reference.expected.quantity === 'distance') {
        if (typeof outcome.value === 'string' || !('terms' in outcome.value)) throw Error('Missing distance value');
        expect(radEq(outcome.value, reference.expected.squared)).toBe(true);
      } else if (reference.expected.quantity === 'polygon-kind') {
        expect(outcome.value).toBe(reference.expected.kind);
      }
      const registry = reference.family === 'angle' ? ANGLE_RULES : reference.family === 'skew' ? SKEW_RULES : SECTION_RULES;
      const authority = reference.family === 'section-kind' ? SECTION_AUTHORITY : FIGURE_AUTHORITY;
      const goalPolicy = (() => {
        if (reference.family === 'angle') {
          const prepared = prepareAngle('angle-planes', input);
          if (prepared.status !== 'ready') throw Error('Angle source admission changed');
          return angleMethodPolicy(outcome.snapshot, prepared.question, 'geometry');
        }
        if (reference.family === 'skew') {
          const prepared = prepareSkew(input);
          if (prepared.status !== 'ready') throw Error('Skew source admission changed');
          return skewMethodPolicy(outcome.snapshot, prepared.originalSkewQuestion, 'geometry');
        }
        return sectionGoalPolicy(outcome.snapshot, outcome.proof.context);
      })();
      const checked = replay(outcome.snapshot, outcome.candidate, outcome.store, registry, undefined, authority, {
        context: outcome.proof.context,
        goalPolicy,
      });
      expect(checked.ok, !checked.ok ? checked.error : '').toBe(true);
      if (checked.ok) expect(checked.proof).toEqual(outcome.proof);
      const { solution, rendered } = outcome;
      const record: ScorerRecord = {
        task: reference.task,
        method: 'synthetic',
        kind: reference.source.kind,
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
      const scored = scoreCorpus([record], createBaseline([record], [record]), [reference]);
      expect(scored.regressions).toEqual([]);
      expect(scored.proofDiagnostics[0]).toMatchObject({ status: 'measured', structuralIssues: [], forwardReferences: 0 });
      expect(new Set(solution.steps.map((step) => step.title)).size).toBe(solution.steps.length);
      for (const step of solution.steps) {
        expect(step.note?.trim().length).toBeGreaterThan(0);
        expect(step.note!.length).toBeLessThanOrEqual(340);
        expect(step.lines.reduce((rows, line) => rows + 1 + (line.match(/\\\\/gu)?.length ?? 0), 0)).toBeLessThanOrEqual(9);
        expect(step.cues.length).toBeGreaterThan(0);
        expect(step.lines.length).toBeGreaterThan(0);
        for (const line of step.lines) expect(() => renderToString(line, { throwOnError: true })).not.toThrow();
        if (locale === 'en') expect(step.title + step.note).not.toMatch(/[А-Яа-яЁё]/u);
      }
      if (reference.family === 'angle') {
        const publicResult = solve('angle-planes', input);
        expect(publicResult.ok).toBe(true);
        if (publicResult.ok) {
          expect(publicResult.solution.answerTex).toBe(solution.answerTex);
          expect(publicResult.diagnostics?.kind).toBe('semantic-proof');
          expect(publicResult.solution.steps.length).toBeLessThanOrEqual(reference.acceptance.maxSteps);
        }
      }
    }
  });
});
