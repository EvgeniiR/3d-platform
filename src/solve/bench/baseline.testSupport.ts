/**
 * What the committed baseline still guards: no task/method lost or turned into an error or a new refusal, no changed kind,
 * the structural checks of the proofs, and the absolute ceilings of the accepted references. The baseline's printed answer text,
 * step counts and costs are not pinned: they move with every valid change of the presentation and of the search, and the answers
 * are held to independent truth by the reference validation and by `printedAnswers.*.regression.test.ts`.
 */
const MOVES_WITH_IMPROVEMENT =
  /: (answer changed|steps worsened|pedagogical cost worsened|mathematical quality worsened|coordinate cost worsened|coordinate proof blocks worsened|one-dimension steps worsened)/;

/**
 * The committed wave-0 benchmark in shares: each share collects the printed records of every third book task and ratchets
 * exactly those task/method pairs against the committed baseline, so that the files of the run go to different workers.
 * The coverage of the whole inventory and the independent reference truth are checked once, in `baseline.regression.test.ts`.
 */
import { expect, it } from 'vitest';
import { LIBRARY } from '../../tasks/library';
import { collectLibraryCorpus } from '../../tasks/libraryCorpus.testSupport';
import { CORPUS_METHODS, type CorpusRecord } from './corpus';
import baselineJson from './bench-baseline.json';
import refusalsJson from './bench-refusals.json';
import { parseRefusals } from './refusals';
import { BENCHMARK_REFERENCES, TEACHER_REFERENCES } from './references';
import { caseKey, formatScore, parseBaseline, scoreCorpus } from './scorer';

const BASELINE_PARTS = 3;

export const baselineInventory = LIBRARY.flatMap((task) => CORPUS_METHODS.map((method) => ({ task: task.id, method })));
export const baseline = parseBaseline(baselineJson, baselineInventory);
export const declaredRefusals = parseRefusals(refusalsJson);

export function defineBaselineShare(part: number): void {
  const tasks = LIBRARY.filter((_, index) => index % BASELINE_PARTS === part);
  const ids = new Set(tasks.map((task) => task.id));
  const inShare = (pair: { task: string }) => ids.has(pair.task);
  const records: CorpusRecord[] = [];
  it.each(tasks.map((task) => [task.id, task] as const))('%s contributes all method evidence to the benchmark', (_id, task) => {
    const collected = collectLibraryCorpus([task]);
    expect(collected.records).toHaveLength(CORPUS_METHODS.length);
    expect(
      collected.records.filter((record) => record.status !== 'ok' && record.status !== 'refused'),
      `${task.id}: every method completes without an internal, input or load error`,
    ).toEqual([]);
    records.push(...collected.records);
  });
  it(`keeps every book pair of share ${part + 1} of ${BASELINE_PARTS} answered and structurally sound against the committed baseline`, () => {
    const score = scoreCorpus(
      records,
      { ...baseline, records: baseline.records.filter(inShare) },
      BENCHMARK_REFERENCES.filter(inShare),
      'full',
      declaredRefusals.filter(inShare),
    );
    console.info(formatScore(score));
    expect(
      score.regressions.filter((regression) => !MOVES_WITH_IMPROVEMENT.test(regression)),
      formatScore(score),
    ).toEqual([]);
    for (const record of records) if (record.status === 'ok') expect(record.answer?.tex.trim(), caseKey(record)).toBeTruthy();
    expect(score.total.cases).toBe(baselineInventory.filter(inShare).length);
    const answered = new Set(records.filter((record) => record.status === 'ok').map(caseKey));
    expect(score.total.referenced).toBe(TEACHER_REFERENCES.filter(inShare).filter((reference) => answered.has(caseKey(reference))).length);
  });
}
