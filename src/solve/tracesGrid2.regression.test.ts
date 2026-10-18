import { afterAll, expect } from 'vitest';
/** The second share of the sweep over a grid of figures and point triples (`defineGridSweep` of `traces.testSupport.ts`). */

import { defineGridSweep, tracePublicOutcomes } from './traces.testSupport';

defineGridSweep(1, 2);

// Exact construction coverage remains separate from admitted metric explanations.
afterAll(() => expect(tracePublicOutcomes).toEqual({ answered: 1492, unsupportedVertex: 180 }));
