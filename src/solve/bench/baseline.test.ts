import { describe, expect, it } from 'vitest';
import { LIBRARY } from '../../tasks/library';
import { FAST_TIER } from '../../test/tier';
import { collectCorpus, CORPUS_METHODS } from './corpus';
import baselineJson from './bench-baseline.json';
import refusalsJson from './bench-refusals.json';
import { parseRefusals } from './refusals';
import { TEACHER_REFERENCES } from './references';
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

  it('declares only refusals that the benchmark records as refused, each with its reason', () => {
    expect(declared.length).toBeGreaterThan(0);
    for (const refusal of declared)
      expect(baseline.records.find((record) => caseKey(record) === caseKey(refusal))?.status, caseKey(refusal)).toBe('refused');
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

  it('ratchets reference pairs in the fast tier and every book pair in the full tier', () => {
    const selected = new Set(TEACHER_REFERENCES.map(caseKey));
    const tasks = FAST_TIER ? LIBRARY.filter((task) => TEACHER_REFERENCES.some((reference) => reference.task === task.id)) : LIBRARY;
    const snapshot = collectCorpus(tasks);
    const records = FAST_TIER ? snapshot.records.filter((record) => selected.has(caseKey(record))) : snapshot.records;
    const score = scoreCorpus(records, baseline, TEACHER_REFERENCES, FAST_TIER ? 'references' : 'full', declared);
    if (!FAST_TIER) console.info(formatScore(score));
    expect(score.regressions, formatScore(score)).toEqual([]);
    expect(score.total.cases).toBe(FAST_TIER ? selected.size : inventory.length);
    expect(score.total.referenced).toBe(TEACHER_REFERENCES.length);
  });
});
