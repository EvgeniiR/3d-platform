import { afterAll, expect } from 'vitest';
/** The second share of the sweep over planes given by parallelism (`defineGivenPlaneSweep` of `traces.testSupport.ts`). */

import { defineGivenPlaneSweep, tracePublicOutcomes } from './traces.testSupport';

defineGivenPlaneSweep(1, 2);

// Exact construction coverage remains separate from admitted metric explanations.
// Some metric solves answer; the rest end in a documented refusal (see `refusalKind` in traces.testSupport.ts).
afterAll(() => expect(tracePublicOutcomes.answered).toBeGreaterThan(0));
