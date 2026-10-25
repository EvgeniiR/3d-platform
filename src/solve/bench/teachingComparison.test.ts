import { expect, it } from 'vitest';
import { teachingPromotionGate, teachingPoolOrder, type TeachingPoolRecord, type TeachingPreference } from './teachingComparison';
import type { TeachingQuality } from '../claim/teachingQuality';
const row = (signature: string, score: number): TeachingPoolRecord => ({
  plan: signature,
  snapshot: 'source',
  root: { app: 'app', output: 0, fact: 'fact' },
  status: 'publishable',
  presentationSignature: 'presentation-' + signature,
  score: { score, contributions: { ideas: score, transitions: 0, arithmetic: 0, construction: 0, general: 0, exterior: 0 } },
  teaching: { signature, status: 'measured', unknown: [] } as unknown as TeachingQuality,
});
const records = [row('first', 1), row('second', 2), row('held-first', 1), row('held-second', 2)];
const preference = (membership: 'calibration' | 'held-out', reviewed = false): TeachingPreference => ({
  id: membership,
  structuralFamily: membership,
  first: membership === 'held-out' ? 'held-first' : 'first',
  second: membership === 'held-out' ? 'held-second' : 'second',
  preferred: 'first',
  firstPresentation: membership === 'held-out' ? 'presentation-held-first' : 'presentation-first',
  secondPresentation: membership === 'held-out' ? 'presentation-held-second' : 'presentation-second',
  membership,
  review: reviewed
    ? { status: 'teacher-reviewed', reviewer: 'Explicit test reviewer', reviewedAt: '2026-10-21T00:00:00Z' }
    : { status: 'pending' },
});
it('does not promote exact or engineering-reviewed references without actual teacher review', () => {
  const pending = teachingPromotionGate(records, [preference('calibration'), preference('held-out')]);
  expect(pending.ready).toBe(false);
  expect(pending.reasons).toContain('missing-teacher-review');
  expect(pending.reasons).toContain('no-reviewed-structural-holdout');
});
it('requires complete feature accounting and a separate held-out proof structure', () => {
  expect(teachingPromotionGate(records, [preference('calibration', true), preference('held-out', true)]).ready).toBe(true);
  expect(
    teachingPromotionGate(records, [
      preference('calibration', true),
      { ...preference('held-out', true), first: 'first', firstPresentation: 'presentation-first' },
    ]).reasons,
  ).toContain('held-out-proof-leakage');
  const leaked = { ...preference('held-out', true), structuralFamily: 'calibration' };
  expect(teachingPromotionGate(records, [preference('calibration', true), leaked]).reasons).toContain('structural-holdout-leakage');
  expect(teachingPromotionGate([...records, { ...row('unknown', 0), score: null }], []).reasons).toContain('incomplete-feature-accounting');
  expect(teachingPoolOrder([...records, { ...row('unknown', 0), score: null }]).map((r) => r.plan)).toEqual([
    'first',
    'held-first',
    'held-second',
    'second',
  ]);
});
it('rejects stale or disagreeing preference evidence and retains format rejections as explicit dispositions', () => {
  expect(teachingPromotionGate(records, [{ ...preference('held-out', true), first: 'stale' }]).reasons).toContain(
    'stale-or-unmeasured-preference',
  );
  expect(teachingPromotionGate(records, [{ ...preference('held-out', true), preferred: 'second' }]).reasons).toContain(
    'teacher-preference-disagreement',
  );
  const failed = { ...records[0], status: 'format-rejected' as const, reason: 'physical formula overflow' };
  expect(teachingPromotionGate([...records, failed], [preference('calibration', true), preference('held-out', true)]).ready).toBe(true);
});

it('preserves agent-review provenance and requires explicit authorization and attributable evidence', () => {
  const preferences = ['calibration', 'held-out'].map((membership) => ({
    ...preference(membership as 'calibration' | 'held-out'),
    review: {
      status: 'agent-reviewed' as const,
      reviewer: 'AI test reviewer',
      reviewedAt: '2026-10-21',
      evidence: 'frozen-pool-and-presentation-signatures.json',
      rationale: 'The direct argument uses established geometry.',
    },
  }));
  expect(teachingPromotionGate(records, preferences).ready).toBe(false);
  expect(teachingPromotionGate(records, preferences, { authorizedAgentReview: true }).ready).toBe(true);
  expect(preferences.every((p) => p.review.status === 'agent-reviewed')).toBe(true);
  for (const field of ['reviewer', 'evidence', 'rationale', 'reviewedAt'] as const) {
    const invalid = preferences.map((p) => ({ ...p, review: { ...p.review, [field]: '' } }));
    expect(teachingPromotionGate(records, invalid, { authorizedAgentReview: true }).ready).toBe(false);
  }
});

it('invalidates a mathematical preference when its final presentation changes', () => {
  const preferences = [preference('calibration', true), preference('held-out', true)];
  const changed = records.map((r) => (r.plan === 'first' ? { ...r, presentationSignature: 'edited' } : r));
  expect(teachingPromotionGate(changed, preferences).reasons).toContain('stale-or-missing-presentation-review');
});
