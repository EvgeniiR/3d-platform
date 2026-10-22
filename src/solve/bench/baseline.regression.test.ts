import { describe, expect, it } from 'vitest';
import { caseKey } from './scorer';
import { TEACHER_REFERENCES } from './references';
import { validateReference } from './references.validation';
import { baseline, baselineInventory, declaredRefusals, defineBaselineShare } from './baseline.testSupport';

/** The first share of the committed benchmark ratchet (`baseline.testSupport.ts`) and the checks that need no solving. */
describe('committed wave-0 benchmark', () => {
  it('covers every current task/method, including refusals, exactly once', () => {
    expect(baseline.records.map(caseKey).sort()).toEqual(baselineInventory.map(caseKey).sort());
    for (const reference of TEACHER_REFERENCES)
      expect(baseline.records.some((record) => caseKey(record) === caseKey(reference))).toBe(true);
  });

  it('records existing refusals and explicit engine-retirement losses against the original baseline', () => {
    expect(declaredRefusals.length).toBeGreaterThan(0);
    for (const refusal of declaredRefusals) {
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

  defineBaselineShare(0);
});
