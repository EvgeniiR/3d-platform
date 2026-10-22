import { describe, expect, it } from 'vitest';
import { createExactInferenceJob, type ExactInferenceEvent, type ExactInferenceJob } from './exactInferenceSearch';
import { createInferenceWorkspace, type InferenceWorkspace } from './inferenceWorkspace';
import { nativeTetrahedronAlternatives } from './episodeNativeAlternatives.testSupport';
import { collectInferenceOracle } from './inferenceOracle.testSupport';
import { fixtureAuthority as authority, GOAL, graphRule, q, R, source, world, X, Y } from './core.testSupport';
import { factKey, freezeSnapshot, stableKey } from './identity';
import { replay } from './replay';
import { PILOT_PROOF_CONTEXT as context } from './policy';
import { FIGURE_AUTHORITY } from '../rules/figureSources';
import type { Claim, RuleBinding, RuleSpec } from './types';

const middle: RuleBinding = { kind: 'metric.pythagoras', at: 'A', a: 'B', b: 'C' };
const goalBinding: RuleBinding = { kind: 'distance.perpendicular', point: 'D', foot: 'A', plane: 'base' };
const goal = (claim: Claim) => factKey(claim) === factKey(GOAL);
const intern = (ws: InferenceWorkspace, binding: RuleBinding, premises: readonly Claim[]) => {
  expect(
    ws.intern(
      binding,
      premises.map((claim) => ws.fact(factKey(claim))!),
    ),
  ).not.toBeNull();
};
function simple() {
  const ws = createInferenceWorkspace(
    world(),
    context,
    [source(), graphRule(middle, [R], [X, Y]), graphRule(goalBinding, [X, Y], [GOAL])],
    authority,
  );
  intern(ws, { kind: 'source.admit', source: 'edge' }, []);
  intern(ws, middle, [R]);
  intern(ws, goalBinding, [X, Y]);
  return ws;
}
function drain(job: ExactInferenceJob, supply = 64) {
  const events: ExactInferenceEvent[] = [];
  for (let i = 0; i < 500_000; i++) {
    const next = job.advance(supply);
    if (next.event) events.push(next.event);
    if (next.completion.status !== 'running') return { events, completion: next.completion };
  }
  throw Error('Test exact job did not terminate');
}
const request = (workspace: InferenceWorkspace) => ({
  workspace,
  authority,
  goal,
  roots: [{ fact: workspace.fact(factKey(GOAL))! }],
  depth: 24,
});

describe('original-workspace exact checking job', () => {
  it.each([1, 7, 64])('checks both original native certificates with fresh replay at supply %s', (supply) => {
    const native = nativeTetrahedronAlternatives();
    const result = drain(
      createExactInferenceJob({
        workspace: native.workspace,
        authority: FIGURE_AUTHORITY,
        goal: (claim) => factKey(claim) === factKey(native.rootClaim),
        roots: [{ fact: native.manifest.rootFact }],
        depth: 24,
      }),
      supply,
    );
    expect(result.completion.status).toBe('complete');
    expect(result.completion.evaluated).toBe(2);
    expect(result.completion.accepted).toBe(2);
    const actual = result.events.flatMap((event) => (event.kind === 'checked' ? [event] : []));
    expect(actual.map(({ proof }) => proof.applications.length)).toEqual([16, 16]);
    const oracle = collectInferenceOracle(native.workspace, native.manifest.rootFact);
    expect(oracle.status).toBe('complete');
    expect(new Set(actual.map(({ candidate, store }) => stableKey({ candidate, store })))).toEqual(
      new Set(oracle.proofs.map((ref) => stableKey(native.workspace.materialize(ref)))),
    );
    for (const event of actual)
      expect(
        replay(native.workspace.snapshot, event.candidate, event.store, native.workspace.registry, {}, FIGURE_AUTHORITY, {
          context: native.workspace.context,
        }).ok,
      ).toBe(true);
  });
  it('keeps shared output references and the original authority identity', () => {
    const ws = simple();
    const result = drain(createExactInferenceJob(request(ws)));
    expect(result.completion.status).toBe('complete');
    const event = result.events[0];
    if (event.kind !== 'checked') throw Error('Expected checked event');
    const root = event.store[event.candidate.root.app];
    expect(root.premises.map((ref) => ref.output)).toEqual([0, 1]);
    expect(root.premises[0].app).toBe(root.premises[1].app);
    expect(event.support.node.namespace).toBe(ws.namespace);
    expect(event.support.node.edge).toBe(ws.edges[event.support.node.inference]);
  });
  it('keeps structural completion separate from exhausted checked admissibility', () => {
    const ws = simple();
    const result = drain(createExactInferenceJob({ ...request(ws), goalPolicy: { id: 'reject-all', accept: () => false } }));
    expect(result.completion.status).toBe('exhausted');
    expect(result.completion.extraction.status).toBe('complete');
    expect(result.completion.evaluated).toBe(1);
    expect(result.completion.rejected).toBe(1);
    expect(result.events[0].kind).toBe('rejected');
  });
  it('never turns a replay budget interruption into checked exhaustion', () => {
    const result = drain(createExactInferenceJob({ ...request(simple()), replayLimits: { replayOperations: 0 } }));
    expect(result.completion.status).toBe('inconclusive');
    expect(result.completion.reason).toMatch(/replay.*budget/i);
    expect(result.completion.evaluated).toBe(1);
    expect(result.completion.rejected).toBe(0);
  });
  it('completes an empty graph at evaluation zero but interrupts before checking a real support', () => {
    const empty = createInferenceWorkspace(world(), context, [source()], authority);
    const exhausted = drain(createExactInferenceJob({ ...request(empty), roots: [{ fact: 99 }], evaluations: 0 }));
    expect(exhausted.completion.status).toBe('exhausted');
    expect(exhausted.completion.evaluated).toBe(0);
    const full = drain(createExactInferenceJob({ ...request(simple()), evaluations: 0 }));
    expect(full.completion.status).toBe('inconclusive');
    expect(full.completion.reason).toBe('evaluations');
    expect(full.completion.evaluated).toBe(0);
  });
  it('latches a throwing goal callback even if the caller attempts to resume', () => {
    let calls = 0;
    const job = createExactInferenceJob({
      ...request(simple()),
      goal() {
        calls++;
        throw Error('temporary callback fault');
      },
    });
    const result = drain(job);
    expect(result.completion.status).toBe('unsupported');
    expect(result.completion.reason).toContain('temporary callback fault');
    expect(job.advance().completion.status).toBe('unsupported');
    expect(job.completion().accepted).toBe(0);
    expect(calls).toBe(1);
  });
  it('latches a throwing goal policy rather than converting its exception into exhausted rejection', () => {
    let calls = 0;
    const job = createExactInferenceJob({
      ...request(simple()),
      goalPolicy: {
        id: 'fault',
        accept() {
          calls++;
          throw Error('policy fault');
        },
      },
    });
    const result = drain(job);
    expect(result.completion.status).toBe('unsupported');
    expect(result.completion.reason).toContain('policy fault');
    expect(result.completion.rejected).toBe(0);
    expect(job.advance().completion.status).toBe('unsupported');
    expect(calls).toBe(1);
  });
  it('captures the original graph fork and root selections before suspension', () => {
    const ws = simple();
    const roots = [{ fact: ws.fact(factKey(GOAL))! }];
    const job = createExactInferenceJob({ ...request(ws), roots });
    roots[0].fact = 999;
    expect(drain(job).completion.status).toBe('complete');
  });
  it('rejects an altered original authority instead of authorizing it through a wrapper', () => {
    const ownAuthority = { ...authority };
    const ws = createInferenceWorkspace(world(), context, [source()], ownAuthority);
    intern(ws, { kind: 'source.admit', source: 'edge' }, []);
    const job = createExactInferenceJob({
      ...request(ws),
      authority: ownAuthority,
      roots: [{ fact: ws.fact(factKey(R))! }],
      goal: () => true,
    });
    job.advance(1);
    ownAuthority.validate = () => true;
    expect(job.advance().completion.status).toBe('unsupported');
    expect(job.completion().reason).toContain('callbacks changed');
  });
  it('preserves owner-in-consumer-ancestry and same-owner normalization through replay', () => {
    const snap = freezeSnapshot({
      ...world(),
      points: { ...world().points, M: { origin: 'auxiliary', definition: { kind: 'midpoint', a: 'A', b: 'B' } } },
    });
    const owner: RuleBinding = { kind: 'construction.midpoint', point: 'M', a: 'A', b: 'B' };
    const division: Claim = { kind: 'division', point: 'M', a: 'A', b: 'B', t: q('1/2') };
    const orphan: RuleBinding = { kind: 'incidence.affine', point: 'M', carrier: { kind: 'line', line: ['A', 'B'] } };
    const valid: RuleBinding = { kind: 'metric.pythagoras', at: 'M', a: 'A', b: 'B' };
    const construction: RuleSpec = { ...graphRule(owner, [], [division]), check: () => ({ outputs: [division], introduces: ['M'] }) };
    const ws = createInferenceWorkspace(
      snap,
      context,
      [construction, graphRule(orphan, [], [X]), graphRule(valid, [division], [X]), graphRule(goalBinding, [division, X], [GOAL])],
      authority,
    );
    intern(ws, owner, []);
    intern(ws, orphan, []);
    intern(ws, valid, [division]);
    intern(ws, goalBinding, [division, X]);
    const result = drain(createExactInferenceJob(request(ws)));
    expect(result.completion.status).toBe('complete');
    expect(result.completion.accepted).toBe(1);
    expect(result.completion.rejected).toBe(1);
    const checked = result.events.find((event) => event.kind === 'checked');
    expect(checked?.kind === 'checked' && checked.proof.applications.filter((app) => app.introduces.includes('M')).length).toBe(1);
  });
  it.each([false, true])('retains concrete output representations until original materialization/replay (reject=%s)', (rejectReversed) => {
    const reversed = { ...X, segment: ['C', 'A'] } as Claim;
    const alternate: RuleBinding = { kind: 'incidence.affine', point: 'A', carrier: { kind: 'line', line: ['A', 'C'] } };
    const conclusion: RuleSpec = {
      ...graphRule(goalBinding, [X], [GOAL, Y]),
      check(_snapshot, _binding, premises) {
        if (premises.length !== 1 || factKey(premises[0]) !== factKey(X)) return null;
        const reversed = premises[0].kind === 'length-sq' && premises[0].segment[0] === 'C';
        if (rejectReversed && reversed) return null;
        return { outputs: [GOAL, { ...Y, segment: reversed ? ['D', 'A'] : ['A', 'D'] } as Claim], introduces: [] };
      },
    };
    const ws = createInferenceWorkspace(
      world(),
      context,
      [source(), graphRule(middle, [R], [reversed]), graphRule(alternate, [R], [X]), conclusion],
      authority,
    );
    intern(ws, { kind: 'source.admit', source: 'edge' }, []);
    intern(ws, alternate, [R]);
    intern(ws, middle, [R]);
    intern(ws, goalBinding, [X]);
    const result = drain(createExactInferenceJob(request(ws)));
    expect(result.completion.status).toBe('complete');
    expect(result.completion.evaluated).toBe(2);
    expect(result.completion.accepted).toBe(rejectReversed ? 1 : 2);
    expect(result.completion.rejected).toBe(rejectReversed ? 1 : 0);
    const actual = result.events.flatMap((event) => (event.kind === 'checked' ? [event.store[event.proof.root.app].outputs[1]] : []));
    expect(new Set(actual.map((claim) => (claim.kind === 'length-sq' ? claim.segment.join('') : '')))).toEqual(
      new Set(rejectReversed ? ['AD'] : ['AD', 'DA']),
    );
    expect(collectInferenceOracle(ws, ws.fact(factKey(GOAL))!).proofs).toHaveLength(2);
  });
  it('rejects conflicting owners while retaining the normalized same-owner certificate', () => {
    const snap = freezeSnapshot({
      ...world(),
      points: { ...world().points, M: { origin: 'auxiliary', definition: { kind: 'midpoint', a: 'A', b: 'B' } } },
    });
    const first: RuleBinding = { kind: 'construction.midpoint', point: 'M', a: 'A', b: 'B' };
    const second: RuleBinding = { ...first, a: 'B', b: 'A' };
    const division: Claim = { kind: 'division', point: 'M', a: 'A', b: 'B', t: q('1/2') };
    const transfer: RuleBinding = { kind: 'incidence.affine', point: 'A', carrier: { kind: 'line', line: ['A', 'C'] } };
    const construction: RuleSpec = {
      ...graphRule(first, [], [division, X]),
      check(_snapshot, binding) {
        return { outputs: [division, stableKey(binding) === stableKey(first) ? X : Y], introduces: ['M'] };
      },
    };
    const ws = createInferenceWorkspace(
      snap,
      context,
      [construction, graphRule(transfer, [Y], [X]), graphRule(goalBinding, [X, Y], [GOAL])],
      authority,
    );
    intern(ws, first, []);
    intern(ws, second, []);
    intern(ws, transfer, [Y]);
    intern(ws, goalBinding, [X, Y]);
    const result = drain(createExactInferenceJob(request(ws)));
    expect(result.completion.status).toBe('complete');
    expect(result.completion.accepted).toBe(1);
    expect(result.completion.rejected).toBe(1);
    const checked = result.events.find((event) => event.kind === 'checked');
    expect(checked?.kind === 'checked' && checked.candidate.applications.length).toBe(3);
  });
  it('does not authorize a foreign source-authority clone', () => {
    const result = drain(createExactInferenceJob({ ...request(simple()), authority: { ...authority } }));
    expect(result.completion.status).toBe('unsupported');
    expect(result.completion.evaluated).toBe(0);
  });
});
