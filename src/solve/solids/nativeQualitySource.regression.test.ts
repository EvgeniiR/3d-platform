/** Actual authored sources exercise the disabled public boundary; independent drafts stay unchanged. */
import { appendFileSync } from 'node:fs';
import katex from 'katex';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { setAppLocale } from '../../i18n/locale';
import { plainName, radToPlain, rootSumValue, rootValue } from '../../math/format';
import { parseExact } from '../../math/parse';
import { radEq, radMul, radSquare } from '../../math/rad';
import { ratCmp } from '../../math/rational';
import { findLibraryTask, loadLibraryTask } from '../../tasks/library';
import { taskSolveInput } from '../../tasks/taskSolveInput';
import * as competition from '../claim/competition';
import { stableKey } from '../claim/identity';
import { replay } from '../claim/replay';
import { inspectProofDiagnostics, serializeProofDiagnostics } from '../bench/proofDiagnostics';
import { SOLID_QUALITY_REFERENCES } from '../bench/references.solid-quality';
import { SOLID_QUALITY_COST_ITEMS, solidReferenceCost } from '../bench/references.solid-quality-costs';
import { SOLID_QUALITY_FIXTURES } from '../bench/references.solid-quality-fixtures';
import { canonicalReferenceTerms, validateSolidQualityReference } from '../bench/references.solid-quality-validation';
import { FIGURE_AUTHORITY } from '../rules/figureSources';
import { stepDefinedLabels } from '../solutionLabels';
import { NOTE_BUDGET } from '../types';
import { prepareSolid } from './prepare';
import { solidOutcome } from './publicAdapter';
import { SOLID_ACTIVATION_ENABLED, SOLID_RULES } from './registry';
import { solidGoalPolicy } from './solve';
import type { SolidValue } from './types';
import { localesFor } from '../../test/deep.testSupport';

/** The default tier renders the first use in both languages and each later one in one, alternating (`localesFor`); `DEEP=1` renders both everywhere. */
let localeTurn = 0;

/** Addition order may differ; roots and their exact coefficients must match the independent answer. */
function answerTerms(tex: string): string[] {
  const expression = tex.slice(tex.indexOf('=') + 1).replace(/\s/gu, ''),
    terms: string[] = [];
  let depth = 0,
    start = 0;
  for (let at = 0; at < expression.length; at++) {
    if (expression[at] === '{') depth++;
    else if (expression[at] === '}') depth--;
    else if (expression[at] === '+' && depth === 0) {
      terms.push(expression.slice(start, at));
      start = at + 1;
    }
  }
  return [...terms, expression.slice(start)].sort();
}

afterEach(() => {
  vi.restoreAllMocks();
  setAppLocale('ru');
});
const sourceCases = SOLID_QUALITY_REFERENCES.flatMap((reference) =>
  ['1', '1/3', 'sqrt(2)', '7/2'].map((scale, at) => ({
    task: reference.task,
    reference,
    scale,
    renamed: at > 0,
    reordered: at === 1 || at === 3,
  })),
);
describe('native whole-solid source to public proof acceptance', () => {
  it.each(sourceCases)(
    'meets the retained draft for $task at scale $scale in both languages',
    ({ reference, scale, renamed, reordered }) => {
      const fixture = SOLID_QUALITY_FIXTURES[reference.task],
        original = fixture.origin === 'library' ? findLibraryTask(reference.task)! : fixture.source,
        factor = parseExact(scale),
        square = radSquare(factor),
        fourth = radSquare(square),
        sixth = radMul(fourth, square),
        source = {
          ...original,
          template: {
            ...original.template,
            params: Object.fromEntries(
              Object.entries(original.template.params).map(([key, value]) => [
                key,
                key === 'n' ? value : radToPlain(radMul(parseExact(value), factor)),
              ]),
            ),
          },
        },
        loaded = loadLibraryTask(source),
        expected =
          reference.expected.quantity === 'area-root-sum'
            ? {
                ...reference.expected,
                terms: reference.expected.terms.map((term) => ({ ...term, radicand: radMul(term.radicand, fourth) })),
              }
            : {
                ...reference.expected,
                squared: radMul(reference.expected.squared, reference.expected.quantity === 'volume' ? sixth : fourth),
              },
        answerTex =
          scale === '1'
            ? reference.expected.tex
            : expected.quantity === 'area-root-sum'
              ? rootSumValue(expected.terms).tex
              : rootValue(expected.squared).tex;
      if (loaded.ok) {
        if (renamed) loaded.loaded.scene.points.forEach((point, at) => (point.name = `X${at + 1}`));
        if (reordered) loaded.loaded.scene.points.reverse();
      }
      if (!loaded.ok) throw Error(loaded.error);
      expect(original.template).toEqual(fixture.source.template);
      expect(validateSolidQualityReference(reference, original).filter((check) => !check.holds)).toEqual([]);
      expect(reference.provenance.status).toBe('agent-drafted/unreviewed');
      expect(reference.validation.proofReplay).toBe('not-implemented');
      const input = taskSolveInput({
        scene: loaded.loaded.scene,
        slots: loaded.loaded.slots,
        scale: { kind: 'plain' },
        taskKind: source.kind,
        statement: {
          mode: 'scene',
          edited: false,
          nodes: loaded.loaded.statement,
          ...(fixture.origin === 'library' ? { generator: { kind: 'library' as const, taskId: source.id } } : {}),
        },
      });
      if (!input || (source.kind !== 'solid-volume' && source.kind !== 'solid-surface-area'))
        throw Error('Missing whole-solid source input');
      const request = { ...input, method: 'synthetic' as const },
        prepared = prepareSolid(source.kind, request);
      if (prepared.status !== 'ready') throw Error(`${reference.task}: ${prepared.status}`);
      expect(prepared.context).toEqual(fixture.context);
      expect(SOLID_ACTIVATION_ENABLED).toBe(true);
      // This spy delegates unchanged to the real competition and only retains its receipt.
      const actualCompetition = vi.spyOn(competition, 'compete');
      for (const locale of localesFor(localeTurn++)) {
        setAppLocale(locale);
        actualCompetition.mockClear();
        const answer = solidOutcome(source.kind, request, true);
        expect(actualCompetition).toHaveBeenCalledTimes(1);
        const found = actualCompetition.mock.results[0].value as competition.CompetitionResult<SolidValue>;
        if (found.status !== 'proved' || !answer?.ok || answer.diagnostics?.kind !== 'semantic-proof')
          throw Error(
            `${reference.task}/${locale}: ${found.status}; ${answer && !answer.ok ? answer.error : 'missing public certificate'}`,
          );
        expect(answer.finish).toBe('semantic-proof');
        expect(stableKey(answer.diagnostics.proof)).toBe(stableKey(found.proof));
        const fresh = replay(found.snapshot, found.candidate, found.store, SOLID_RULES, undefined, FIGURE_AUTHORITY, {
          context: found.proof.context,
          goalPolicy: solidGoalPolicy(found.snapshot, prepared.question),
        });
        expect(fresh.ok, fresh.ok ? '' : fresh.error).toBe(true);
        // Bounded alternatives remain honest even when a freshly replayed winner is available.
        expect(found.search).toBe(
          found.stats.caps.length || found.stats.pruned.length || found.candidates?.capHit ? 'bounded' : 'exhausted',
        );
        expect(found.proof.cost).toBeLessThanOrEqual(solidReferenceCost(SOLID_QUALITY_COST_ITEMS[reference.task], fixture.context).total);
        const root = found.proof.applications.find((app) => app.id === found.proof.root.app)!.outputs[found.proof.root.output];
        if (expected.quantity === 'area-root-sum') {
          if (root.kind !== 'solid-surface-area') throw Error('Missing positive surface root sum');
          const actual = canonicalReferenceTerms(root.terms),
            wanted = canonicalReferenceTerms(expected.terms);
          expect(actual).toHaveLength(wanted.length);
          actual.forEach((term, at) => {
            expect(radEq(term.radicand, wanted[at].radicand)).toBe(true);
            expect(ratCmp(term.coefficient, wanted[at].coefficient)).toBe(0);
          });
        } else if (expected.quantity === 'volume') {
          expect(root.kind === 'solid-volume-sq' && radEq(root.value, expected.squared)).toBe(true);
        } else {
          if (root.kind !== 'solid-surface-area') throw Error('Missing native surface root');
          const exact = rootSumValue(root.terms).exact;
          expect(exact && radEq(radSquare(exact), expected.squared)).toBe(true);
        }
        const solution = answer.solution,
          proof = answer.diagnostics.proof;
        expect(answerTerms(solution.answerTex.split(' \\approx ')[0])).toEqual(answerTerms(answerTex));
        expect(solution.steps.length).toBeLessThanOrEqual(reference.teacherSteps.length);
        expect(proof.applications.flatMap((app) => app.introduces).length).toBeLessThanOrEqual(reference.evidence.constructions.length);
        expect(new Set(solution.steps.map((step) => step.title)).size).toBe(solution.steps.length);
        expect(
          inspectProofDiagnostics(serializeProofDiagnostics(answer.diagnostics, solution.steps, 'synthetic'), solution.steps, 'synthetic'),
        ).toMatchObject({ status: 'measured', structuralIssues: [], forwardReferences: 0 });
        const known = new Set(
          Object.values(found.snapshot.points).flatMap((point) => (point.origin === 'given' && point.name ? [plainName(point.name)] : [])),
        );
        for (const step of solution.steps) {
          stepDefinedLabels(step).forEach((name) => known.add(plainName(name)));
          for (const cue of step.cues)
            if (cue.kind === 'point' && cue.label)
              expect(known.has(plainName(cue.label)), `Define ${cue.label} before drawing it`).toBe(true);
          expect(step.note?.trim()).toBeTruthy();
          expect(step.note!.length).toBeLessThanOrEqual(NOTE_BUDGET);
          expect(step.lines.reduce((count, line) => count + line.split('\\\\').length, 0)).toBeLessThanOrEqual(9);
          expect(step.cues.length).toBeGreaterThan(0);
          expect(step.lines.length).toBeGreaterThan(0);
          step.lines.forEach((line) => expect(() => katex.renderToString(line, { throwOnError: true, strict: 'ignore' })).not.toThrow());
          if (locale === 'en') expect(step.title + step.note).not.toMatch(/[А-Яа-яЁё]/u);
        }
        const receipt = process.env.SOLVER_NATIVE_SOLID_RECEIPT;
        if (receipt)
          appendFileSync(
            receipt,
            JSON.stringify(
              {
                task: reference.task,
                scale,
                renamed,
                reordered,
                locale,
                source: source.template,
                referenceSteps: reference.teacherSteps.length,
                steps: solution.steps,
                answer: solution.answerTex,
                proof: proof.applications.map((app) => ({ rule: app.rule, introduces: app.introduces })),
                cost: proof.cost,
                search: found.search,
                aggregateStats: found.stats,
                allocatedLimits: found.attempts.map((attempt) => attempt.allocatedLimits),
                checkedReplay: fresh.ok,
                stats: found.attempts.map((attempt) => attempt.found.stats),
                humanReview: 'pending',
              },
              (_key, value: unknown) => (typeof value === 'bigint' ? String(value) : value),
            ) + '\n',
          );
      }
    },
    180000,
  );
});
