import { readFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  compileResourceClosureDecision,
  decodeResourceClosureAssignment,
  resourceClosureDecisionView,
  type ResourceClosureDecision,
} from '../claim/resourceClosureEncoding';
import { admittedResourceProblem, resourceInstance, resourceProblem } from '../claim/resourceClosureFixture.testSupport';
import {
  BROWSER_SAT_LIMITS,
  browserSatUnsatReceipt,
  runBrowserSatDecision,
  verifyBrowserSatProof,
  type BrowserSatBounds,
} from './browserSat';

const bounds: BrowserSatBounds = {
  wallMilliseconds: 5000,
  maxSlices: 8,
  conflictsPerSlice: 128,
  decisionsPerSlice: 1024,
  proofBytes: 8192,
};
function decision(cost: number, generation = 1) {
  const problem = admittedResourceProblem(resourceProblem([resourceInstance('A', [], ['a'])], ['a'], 2));
  const compiled = compileResourceClosureDecision(problem, { maximumCost: cost, generation });
  if (compiled.status !== 'compiled') throw Error(compiled.reason);
  return compiled.decision;
}
function unitConflictProof(query: ResourceClosureDecision) {
  const { cnf } = resourceClosureDecisionView(query);
  for (let first = 0; first < cnf.clauses.length; first++)
    for (let second = first + 1; second < cnf.clauses.length; second++)
      if (cnf.clauses[first].length === 1 && cnf.clauses[second].length === 1 && cnf.clauses[first][0] === -cnf.clauses[second][0])
        return new TextEncoder().encode(`${cnf.clauses.length + 1} 0 ${first + 1} ${second + 1} 0\n`);
  throw Error('The tiny cost-zero fixture needs opposite unit clauses');
}
beforeEach(() => {
  vi.stubGlobal('fetch', async (url: URL) => new Response(new Uint8Array(await readFile(url))));
});
afterEach(() => vi.unstubAllGlobals());

describe('browser resource decision binding', () => {
  it('returns an untrusted complete model for the shared full-clause and closure checker', async () => {
    const query = decision(1);
    const result = await runBrowserSatDecision(query, bounds);
    expect(result.status).toBe('sat');
    if (result.status !== 'sat') throw Error('Expected a model');
    const checked = decodeResourceClosureAssignment(query, result.model);
    expect(checked.status).toBe('feasible');
    if (checked.status !== 'feasible') throw Error(checked.reason);
    expect(checked.witness.cost).toBe(1);
    expect(decodeResourceClosureAssignment(decision(1, 2), result.model).status).toBe('unsupported');
    expect(Object.isFrozen(result.model)).toBe(true);
    expect(Object.isFrozen(result.model.values)).toBe(true);
  });

  it('issues a receipt only for the exact owned decision and independently checked CNF', async () => {
    const query = decision(0);
    const result = await runBrowserSatDecision(query, bounds);
    expect(result.status).toBe('checked-unsat');
    if (result.status !== 'checked-unsat') throw Error('Expected a checked CNF theorem');
    const evidence = browserSatUnsatReceipt(result.receipt, query);
    expect(evidence?.binding.maximumCost).toBe(0);
    expect(evidence?.check.checkedEmptyClauseExit).toBe(20);
    expect(evidence?.check.checkerSource).toBe('13ba351a1beaddf814d1afebf983235dd4a612c677c5f3999a94df07949318d9');
    expect(Object.isFrozen(evidence)).toBe(true);
    expect(browserSatUnsatReceipt({ ...result.receipt }, query)).toBeUndefined();
    expect(browserSatUnsatReceipt(structuredClone(result.receipt), query)).toBeUndefined();
    expect(browserSatUnsatReceipt(result.receipt, decision(0))).toBeUndefined();
    expect(browserSatUnsatReceipt(result.receipt, decision(0, 2))).toBeUndefined();
    expect(browserSatUnsatReceipt({ binding: evidence!.binding, check: evidence!.check }, query)).toBeUndefined();
    expect(browserSatUnsatReceipt(result.receipt, {} as ResourceClosureDecision)).toBeUndefined();
  });

  it('rejects foreign decisions before loading the backend or admitting a certificate', async () => {
    const result = await runBrowserSatDecision({} as ResourceClosureDecision, bounds);
    expect(result.status).toBe('inconclusive');
    expect(result.ledger.slices).toBe(0);
    expect(result.ledger.assetBytes).toBe(0);
    expect(result.ledger.proofStatus).toBe('not-run');
  });

  it('checks an untrusted ASCII LRAT artifact with the same checker without rerunning SAT or retaining its mutable input', async () => {
    const query = decision(0);
    const bytes = unitConflictProof(query);
    const expected = createHash('sha256').update(bytes).digest('hex');
    const pending = verifyBrowserSatProof(query, bytes, bounds);
    bytes.fill(0);
    const result = await pending;
    expect(result.status).toBe('checked-unsat');
    if (result.status !== 'checked-unsat') throw Error('Expected independent LRAT acceptance');
    const evidence = browserSatUnsatReceipt(result.receipt, query)!;
    expect(evidence.check.proofSha256).toBe(expected);
    expect(evidence.check.solverSource).toBeNull();
    expect(result.ledger.slices).toBe(0);
    expect(result.ledger.backendStatus).toBeNull();
    expect(result.ledger.phaseMilliseconds.solve).toBe(0);
    expect(result.ledger.proofInputBytes).toBe(bytes.byteLength);
    const corrupted = await verifyBrowserSatProof(query, bytes, bounds);
    expect(corrupted.status).toBe('inconclusive');
    expect(corrupted.ledger.proofStatus).not.toBe('verified');
  });

  it('caps and accounts for the whole backing buffer of an external proof view', async () => {
    const query = decision(0);
    const bytes = unitConflictProof(query);
    for (const capacity of [BROWSER_SAT_LIMITS.proofBytes - 1, BROWSER_SAT_LIMITS.proofBytes, BROWSER_SAT_LIMITS.proofBytes + 1]) {
      const storage = new Uint8Array(capacity);
      const view = storage.subarray(0, bytes.byteLength);
      view.set(bytes);
      const result = await verifyBrowserSatProof(query, view, bounds);
      if (capacity > BROWSER_SAT_LIMITS.proofBytes) {
        expect(result.status).toBe('inconclusive');
        if (result.status !== 'inconclusive') throw Error('Expected a backing-buffer refusal');
        expect(result.reason).toBe('proof-limit');
        expect(result.ledger.proofStatus).toBe('not-run');
      } else {
        expect(result.status).toBe('checked-unsat');
        expect(result.ledger.proofInputBytes).toBe(capacity);
        expect(result.ledger.jsBufferBytesPeak).toBeGreaterThanOrEqual(capacity + bytes.byteLength);
      }
      expect(result.ledger.slices).toBe(0);
    }
  });
});
