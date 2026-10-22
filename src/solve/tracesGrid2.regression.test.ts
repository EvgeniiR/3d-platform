import { afterAll } from 'vitest';
/** The second share of the sweep over a grid of figures and point triples (`defineGridSweep` of `traces.testSupport.ts`). */

import { defineGridSweep, expectTracePublicOutcomes } from './traces.testSupport';

defineGridSweep(1, 2);

// Exact construction coverage remains separate from admitted metric explanations.
afterAll(() => expectTracePublicOutcomes({ answered: 1492, unsupportedVertex: 180 }));
