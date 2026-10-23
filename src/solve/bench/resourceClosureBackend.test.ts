import { describe, expect, it } from 'vitest';
import {
  compileResourceClosureDecision,
  resourceClosureDecisionView,
  decodeResourceClosureAssignment,
} from '../claim/resourceClosureEncoding';
import {
  resourceInstance,
  resourceProblem,
  admittedResourceProblem,
  fixedCnfAssignment,
} from '../claim/resourceClosureFixture.testSupport';
import { createResourceClosureCliBackend, interpretResourceCliTranscript, RESOURCE_CLI_LIMITS } from './resourceClosureBackend.testSupport';

function fixture() {
  const problem = admittedResourceProblem(resourceProblem([resourceInstance('A', [], ['a'])], ['a']));
  const result = compileResourceClosureDecision(problem, { maximumCost: 1, generation: 7 });
  if (result.status !== 'compiled') throw Error(result.reason);
  const decision = result.decision,
    view = resourceClosureDecisionView(decision);
  const values = fixedCnfAssignment(
    view.cnf,
    view.payments.map(({ literal }) => literal),
  );
  if (!values) throw Error('Expected fixed fixture model');
  return { decision, view, output: `s SATISFIABLE\nv ${values.join(' ')} 0\n` };
}

describe('engineering resource CLI protocol without backend execution', () => {
  it('accepts only a complete matching SAT transcript, then uses the shared independent decoder', () => {
    const { decision, view, output } = fixture();
    const result = interpretResourceCliTranscript(decision, { binding: view.binding, stdout: output, exitCode: 10, signal: null });
    expect(result.status).toBe('sat');
    if (result.status !== 'sat') throw Error('Expected strict complete model');
    const checked = decodeResourceClosureAssignment(decision, result.model);
    expect(checked.status).toBe('feasible');
    if (checked.status === 'feasible') expect([checked.witness.cost, checked.witness.authority]).toEqual([1, 'plain-p0-only']);
  });

  it('does not certify a lower bound from a raw UNSAT exit or a caller transcript', () => {
    const { decision, view } = fixture();
    const result = interpretResourceCliTranscript(decision, {
      binding: view.binding,
      stdout: 's UNSATISFIABLE\n',
      exitCode: 20,
      signal: null,
    });
    expect(result.status).toBe('backend-unsat');
    expect('lowerBound' in result).toBe(false);
    expect('receipt' in result).toBe(false);
  });

  it('keeps malformed, stale, timeout and overflow outcomes inconclusive', () => {
    const { decision, view, output } = fixture();
    for (const changes of [
      { exitCode: 0 },
      { binding: { ...view.binding } },
      { signal: 'SIGKILL' },
      { guardFailure: 'backend:timeout' },
      { guardFailure: 'backend:proof-capacity' },
      { child: { pid: 123, cleanupVerified: false } },
      { stdout: 's SATISFIABLE\nv 1 0\n' },
      { stdout: 's SATISFIABLE\ns UNSATISFIABLE\n' },
    ]) {
      const result = interpretResourceCliTranscript(decision, {
        binding: view.binding,
        stdout: output,
        exitCode: 10,
        signal: null,
        ...changes,
      });
      expect(result.status).toBe('inconclusive');
      expect('lowerBound' in result).toBe(false);
    }
  });

  it('honors exhausted and cancelled cumulative runners without starting a process', async () => {
    const { decision } = fixture();
    const exhausted = createResourceClosureCliBackend({ binary: '/not-used', directory: '/not-created', limits: { calls: 0 } });
    expect((await exhausted.run(decision)).status).toBe('inconclusive');
    expect(exhausted.ledger().calls).toBe(0);
    const cancelled = new AbortController();
    cancelled.abort();
    const backend = createResourceClosureCliBackend({ binary: '/not-used', directory: '/not-created' });
    expect((await backend.run(decision, cancelled.signal)).status).toBe('inconclusive');
    expect(backend.ledger().calls).toBe(0);
    expect(() =>
      createResourceClosureCliBackend({ binary: '/not-used', directory: '/not-created', limits: { calls: RESOURCE_CLI_LIMITS.calls + 1 } }),
    ).toThrow('capacity');
  });
});
