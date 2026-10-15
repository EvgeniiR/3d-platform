import { describe, expect, it } from 'vitest';
import { routeKey } from '../solve/routes';
import { solve } from '../solve/solvers';
import { answerKey } from '../solve/types';
import { libraryInput } from './libraryCorpus.testSupport';
import { atLeast, BOOK } from './libraryTier.testSupport';

/**
 * The route choice is offered on every task that lists routes, so each listed code must come
 * back as itself: asked for, the solver gives that route, the same answer, and no fallback.
 * Sweeping the whole book keeps a producer from listing a route its own solver cannot reproduce.
 */
describe('every listed route of the task book solves', () => {
  const cases = BOOK.flatMap((task) => (task.methods ?? [task.method ?? 'coordinate']).map((method) => ({ task, method })));

  it('resolves each route code to a solution with the same answer', () => {
    let swept = 0;
    for (const { task, method } of cases) {
      const input = libraryInput(task).input;
      const first = solve(task.kind, { ...input, method });
      if (!first.ok || !first.solution.routes) continue;
      const answer = answerKey(first.solution);
      for (const listed of first.solution.routes) {
        const again = solve(task.kind, { ...input, method, route: listed.code });
        const where = `${task.id} / ${method} / ${routeKey(listed.code)}`;
        expect(again.ok, where).toBe(true);
        if (!again.ok) continue;
        expect(again.solution.route ? routeKey(again.solution.route) : null, where).toBe(routeKey(listed.code));
        expect(again.solution.routeFallback, where).toBeUndefined();
        expect(answerKey(again.solution), where).toBe(answer);
        swept++;
      }
    }
    // The book has tasks with routes; an empty sweep would pass vacuously.
    expect(swept).toBeGreaterThan(atLeast(20));
  }, 120_000);
});
