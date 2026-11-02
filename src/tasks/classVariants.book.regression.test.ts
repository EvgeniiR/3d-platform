import { describe, expect, it } from 'vitest';
import { activeParams, getTemplate } from '../model/templates';
import { answerShape } from '../solve/answerShape';
import { answerKey, type SolutionMethod } from '../solve/types';
import { classVariantsEligibility, MIN_VARIANTS, variantStatementText } from './classVariants';
import { retiredLibraryMethod, supportedLibraryMethods } from './libraryCorpus.testSupport';
import { LIBRARY } from './library';
import { DEEP, sweepSize } from '../test/deep.testSupport';
import { statementText } from './statement';
import {
  generateClassVariants,
  authoredBoardTask,
  coordinateFixture,
  solveAnswer,
  REFUSED_BY_ID,
  FEWER_THAN_FOUR,
  REFUSED_BY_KIND,
  SAMPLE_COUNT,
  refusalOf,
  expectProfileKept,
  expectAspectCapped,
  expectWholeValuesStayRational,
} from './classVariants.testSupport';

/**
 * The tasks a default-tier sweep generates variants for; `DEEP=1` keeps the whole book.
 *
 * Generating four variants and solving each with every method costs seconds per variant (a section task about ten, and the
 * geometric search is slower still), so a sweep over the book is most of an hour. The default tier keeps the first task of every
 * cell (task kind, method of the opener) and every task whose refusal or shortfall is stated by id: all kinds and openers
 * stay represented (except the cells that only slow searches open, `SLOW_SEARCH`), and the tasks between are left to the deep tier. It also solves each variant
 * with the opener's method only, and asks for the least set (`MIN_VARIANTS`) unless the task states a shortfall by id; `DEEP=1`
 * solves it with every method the task advertises and asks for four.
 */
const NAMED = new Set([...Object.keys(REFUSED_BY_ID), ...Object.keys(FEWER_THAN_FOUR)]);
/** Tasks whose search takes 7 to 55 seconds; the default tier leaves them out (a named shortfall stays covered by its siblings) and the next task of a cell represents it. */
const SLOW_SEARCH = new Set([
  'cube-distance-skew',
  'cube-section-triangle',
  'cube-section-hexagon',
  'school-box-diagonal-section',
  'school-prism3-skew-diagonals-angle',
  'school-prism3-triangle-two-top-vertices',
  'school-octahedron-volume',
  'supplement1-box-plane-cm-b1d',
  'supplement1-pyramid-abk',
  'supplement1-box-a1d1k',
]);
const BOOK = (() => {
  if (DEEP) return LIBRARY;
  const seen = new Set<string>();
  return LIBRARY.filter((task) => {
    if (SLOW_SEARCH.has(task.id)) return false;
    const cell = `${task.kind}/${task.method ?? 'coordinate'}`;
    const first = !seen.has(cell);
    seen.add(cell);
    return first || NAMED.has(task.id);
  });
})();

/** The generator over every task of the task book: refusals, balance, methods and aspect of each variant. */
describe('problem variants over the task book', () => {
  it('names only tasks that exist', () => {
    const ids = new Set(LIBRARY.map((task) => task.id));
    for (const id of [...Object.keys(REFUSED_BY_ID), ...Object.keys(FEWER_THAN_FOUR)]) expect(ids.has(id), id).toBe(true);
  });

  it.each(BOOK.map((task) => [task.id, task] as const))(
    '%s',
    async (id, task) => {
      const state = authoredBoardTask(task);
      const expected =
        REFUSED_BY_ID[id] ??
        (REFUSED_BY_KIND[task.kind] ? { code: 'answer-independent' as const, reason: REFUSED_BY_KIND[task.kind]! } : undefined);
      const eligibility = classVariantsEligibility(state);

      if (retiredLibraryMethod(task, state.solutionMethod) && eligibility.ok) {
        expect(solveAnswer(state, state.solutionMethod).ok, `${id}: retired opener must refuse`).toBe(false);
        expect(await refusalOf(state), `${id}: a retired opener cannot generate variants`).toBe('not-solved');
        // Shape invariance remains independently checkable through the active coordinate argument.
        if (expected?.code === 'answer-independent') expect(await refusalOf(coordinateFixture(task)), expected.reason).toBe(expected.code);
        return;
      }
      if (expected !== undefined && expected.code !== 'too-few') {
        expect(await refusalOf(state), expected.reason).toBe(expected.code);
        return;
      }
      expect(eligibility.ok, eligibility.ok ? '' : `refused by ${eligibility.code}`).toBe(true);
      const count = DEEP || expected?.code === 'too-few' || id in FEWER_THAN_FOUR ? SAMPLE_COUNT : MIN_VARIANTS;
      const result = await generateClassVariants(state, { count });
      if (expected?.code === 'too-few') {
        expect(result.ok, expected.reason).toBe(false);
        if (result.ok) return;
        expect(result.code, expected.reason).toBe(expected.code);
        expect(result.found).toBeLessThan(MIN_VARIANTS);
        expect(result.found).toBeGreaterThanOrEqual(expected.minimumRetained ?? 0);
        expect(result.variants).toHaveLength(result.found);
      } else {
        expect(result.ok, result.ok ? '' : `refused by ${result.code} with ${result.found} found`).toBe(true);
        if (!result.ok) return;
        expect(result.requested).toBe(count);
        const short = FEWER_THAN_FOUR[id];
        if (short !== undefined) {
          // A named shortfall is an allowance, not a count to hit: the search may find the full set.
          expect(result.variants.length, short).toBeGreaterThanOrEqual(MIN_VARIANTS);
        } else {
          expect(result.variants).toHaveLength(count);
        }
      }

      const primary = task.method ?? 'coordinate';
      const methods = new Set<SolutionMethod>(supportedLibraryMethods(task));
      const original = solveAnswer(state, primary);
      expect(original.ok, original.ok ? '' : original.error).toBe(true);
      if (!original.ok) return;
      const originalShape = answerShape(original.answerTex, original.answerText);
      expect(originalShape.kind, 'the original answer is classified').not.toBe('unknown');

      const template = getTemplate(task.template.id)!;
      const choiceKeys = activeParams(template, state.scene.template!.params)
        .filter((param) => param.kind === 'choice')
        .map((param) => param.key);
      const originalStatement = statementText(state);
      const seen = new Set<string>([answerKey({ answerTex: original.answerTex, answerText: original.answerText })]);

      // A retained choice remains subject to every quality check even when it cannot fill a set.
      for (const variant of result.variants ?? []) {
        // A choice (n-gon side count, angle, coordinate origin) is not a dimension and is never touched (D-004).
        for (const key of choiceKeys)
          expect(variant.params[key]).toBe(state.scene.template!.params[key] ?? template.params.find((p) => p.key === key)!.default);
        expectProfileKept(task, variant.params);
        expectAspectCapped(task, variant.params);
        expect(['strict', 'loose']).toContain(variant.balance);
        expect(variant.task.taskKind).toBe(task.kind);
        expect(variant.task.slots).toEqual(state.slots);

        const checkedAnswers = new Map<SolutionMethod, ReturnType<typeof solveAnswer>>();
        for (const method of methods) {
          // The default tier solves every variant with the opener only; `DEEP=1` solves it with every method.
          if (!DEEP && method !== primary) continue;
          const outcome = solveAnswer(variant.task, method);
          expect(outcome.ok, outcome.ok ? '' : `${id} ${JSON.stringify(variant.lengths)} / ${method}: ${outcome.error}`).toBe(true);
          checkedAnswers.set(method, outcome);
        }
        const answer = checkedAnswers.get(primary) ?? solveAnswer(variant.task, primary);
        expect(answer.ok).toBe(true);
        if (!answer.ok) continue;

        const shape = answerShape(answer.answerTex, answer.answerText);
        expect(shape.kind, 'same shape of the answer').toBe(originalShape.kind);
        expect(shape.height, 'numbers no more than a digit longer').toBeLessThanOrEqual(originalShape.height + 1);
        expect(answer.steps, 'a solution as long as the original').toBe(original.steps);
        expectWholeValuesStayRational(original.stepLines, answer.stepLines, `${id} ${JSON.stringify(variant.lengths)}`);
        const key = answerKey({ answerTex: answer.answerTex, answerText: answer.answerText });
        expect(seen.has(key), `answers differ from each other and from the original's: ${answer.answerTex}`).toBe(false);
        seen.add(key);
        // The variant's own record is what an independent solution prints (a plain quantity here).
        expect(variant.answerTex).toBe(answer.answerTex);

        expect(variantStatementText(variant)).not.toBe(originalStatement);
      }
    },
    // A section task costs about ten seconds per accepted variant in the school-proof search, and a task has four.
    sweepSize(420_000, 900_000),
  );
});
