import { describe } from 'vitest';
import { defineBaselineShare } from './baseline.testSupport';

/** Share 3 of the committed benchmark ratchet (`baseline.testSupport.ts`). */
describe('committed wave-0 benchmark', () => {
  defineBaselineShare(2);
});
