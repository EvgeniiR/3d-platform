import { expect, it } from 'vitest';
import { ownExplorationRequest } from './admission';
import { admittedNativeExplorationLimits, admittedSchoolProofLimits, SCHOOL_PROOF_LIMITS } from './limits';
import { RETENTION_CEILINGS } from './schoolProofAccounting';
import { libraryRequest } from './schoolProofExploration.testSupport';
import { probeSchoolProofExploration } from './schoolProofSupport';
import { EXPLORATION_LIMITS } from './types';

it('uses the existing generic witness default while honoring explicit three- and four-witness ceilings', () => {
  const request = libraryRequest('cube-line-plane');
  expect(admittedSchoolProofLimits(request).witnesses).toBe(48);
  for (const witnesses of [3, 4]) {
    const bounded = { ...request, options: { limits: { witnesses } } };
    const owned = ownExplorationRequest(bounded);
    expect(admittedSchoolProofLimits(owned.request).witnesses).toBe(witnesses);
    expect(probeSchoolProofExploration(bounded)).toEqual({ supported: true });
    owned.assertCurrent();
  }
  expect(SCHOOL_PROOF_LIMITS.macros).toBe(EXPLORATION_LIMITS.macros);
  expect(SCHOOL_PROOF_LIMITS.states).toBe(EXPLORATION_LIMITS.states);
  expect(RETENTION_CEILINGS.bytes).toBe(32 * 1024 * 1024);
});

it.each([-1, 1.5, 49, Infinity, NaN])('refuses a malformed or above-profile generic witness ceiling %s', (witnesses) => {
  const request = { ...libraryRequest('cube-line-plane'), options: { limits: { witnesses } } };
  expect(() => admittedSchoolProofLimits(request)).toThrow('Invalid exploration limit');
  expect(probeSchoolProofExploration(request).supported).toBe(false);
});

it('keeps the native witness profile independent of the generic ceiling', () => {
  const request = libraryRequest('cube-line-plane');
  expect(admittedNativeExplorationLimits(request)).toMatchObject({ jobs: 8, witnesses: 4, macros: 64, states: 513 });
  expect(() => admittedNativeExplorationLimits({ ...request, options: { limits: { witnesses: 5 } } })).toThrow('Invalid exploration limit');
  expect(admittedNativeExplorationLimits({ ...request, options: { limits: { witnesses: 2 } } }).states).toBe(257);
});
