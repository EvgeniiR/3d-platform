import { afterAll, expect } from 'vitest';
/** The second share of the sweep over planes given by parallelism (`defineGivenPlaneSweep` of `traces.testSupport.ts`). */

import { defineGivenPlaneSweep, tracePublicOutcomes } from './traces.testSupport';

defineGivenPlaneSweep(1, 2);

// Exact construction coverage remains separate from admitted metric explanations.
// Most metric solves answer; the refusals of an unsupported vertex proof are the minority.
afterAll(() => expect(tracePublicOutcomes.answered).toBeGreaterThan(tracePublicOutcomes.unsupportedVertex));
