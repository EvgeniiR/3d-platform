import type { MockInstance } from 'vitest';
import type { SolutionMethod } from './types';

/**
 * A refusal that advises another method also solves the other methods of the kind to name only those
 * that answer (`answeringMethods` in `solvers.ts`). Those probes go through the same shared solver
 * functions a test spies on, so a spy cannot tell the refused method's own path from a probe. This
 * reads the method a call was made for: the `method` of a task input (absent: coordinate) or the
 * proof context of a prepared task. "Never rescued", "prepared once" and "never searched" are claims
 * about the calls of the refused method, and the probes of the others stay out of them.
 */
function methodOfCall(args: readonly unknown[]): SolutionMethod {
  for (const arg of args) {
    if (typeof arg !== 'object' || arg === null) continue;
    const { context, method } = arg as { context?: { method?: SolutionMethod }; method?: SolutionMethod };
    if (context?.method) return context.method;
    if (method) return method;
  }
  return 'coordinate';
}

/** The calls of `spy` made for `method`, each with the value it returned (spies of different families are read alike). */
export function callsForMethod(spy: MockInstance<(...args: any[]) => any>, method: SolutionMethod) {
  return spy.mock.calls.flatMap((args, index) => (methodOfCall(args) === method ? [{ args, result: spy.mock.results[index].value }] : []));
}
