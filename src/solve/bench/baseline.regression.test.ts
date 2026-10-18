import { describe, expect, it } from 'vitest';
import { LIBRARY } from '../../tasks/library';
import { collectLibraryCorpus } from '../../tasks/libraryCorpus.testSupport';
import { CORPUS_METHODS } from './corpus';
import baselineJson from './bench-baseline.json';
import refusalsJson from './bench-refusals.json';
import { parseRefusals } from './refusals';
import { BENCHMARK_REFERENCES, TEACHER_REFERENCES } from './references';
import { validateReference } from './references.validation';
import { caseKey, formatScore, parseBaseline, scoreCorpus } from './scorer';

describe('committed wave-0 benchmark', () => {
  const inventory = LIBRARY.flatMap((task) => CORPUS_METHODS.map((method) => ({ task: task.id, method })));
  const baseline = parseBaseline(baselineJson, inventory);
  const declared = parseRefusals(refusalsJson);

  it('covers every current task/method, including refusals, exactly once', () => {
    expect(baseline.records.map(caseKey).sort()).toEqual(inventory.map(caseKey).sort());
    for (const reference of TEACHER_REFERENCES)
      expect(baseline.records.some((record) => caseKey(record) === caseKey(reference))).toBe(true);
  });

  it('records existing refusals and explicit engine-retirement losses against the original baseline', () => {
    expect(declared.length).toBeGreaterThan(0);
    for (const refusal of declared) {
      const previous = baseline.records.find((record) => caseKey(record) === caseKey(refusal));
      expect(previous?.status, caseKey(refusal)).toBe(refusal.tag === 'engine-retired' ? 'ok' : 'refused');
    }
  });

  it('validates reference truth independently of solver output and presentation TeX', () => {
    for (const reference of TEACHER_REFERENCES) {
      const checks = validateReference(reference);
      expect(
        checks.some((check) => check.role === 'answer'),
        caseKey(reference),
      ).toBe(true);
      expect(
        checks.filter((check) => !check.holds),
        caseKey(reference),
      ).toEqual([]);
      expect(reference.validation).toMatchObject({
        scope: 'answer-and-selected-intermediates',
        proofReplay: 'not-implemented',
        pedagogy: 'unreviewed',
      });
    }
  });

  it('ratchets every book pair against the committed baseline', () => {
    const tasks = LIBRARY;
    const snapshot = collectLibraryCorpus(tasks);
    const records = snapshot.records;
    const score = scoreCorpus(records, baseline, BENCHMARK_REFERENCES, 'full', declared);
    console.info(formatScore(score));
    expect(score.regressions, formatScore(score)).toEqual([]);
    expect(score.total.cases).toBe(inventory.length);
    const answered = new Set(records.filter((record) => record.status === 'ok').map(caseKey));
    expect(score.total.referenced).toBe(TEACHER_REFERENCES.filter((reference) => answered.has(caseKey(reference))).length);
  });
});
