import { afterAll, expect } from 'vitest';
/** The second share of the sweep over planes given by parallelism (`defineGivenPlaneSweep` of `traces.testSupport.ts`). */

import { defineGivenPlaneSweep, tracePublicOutcomes } from './traces.testSupport';

defineGivenPlaneSweep(1, 2);

// Exact construction coverage remains separate from admitted metric explanations.
afterAll(() => expect(tracePublicOutcomes).toEqual({ answered: 904, unsupportedVertex: 43 }));
