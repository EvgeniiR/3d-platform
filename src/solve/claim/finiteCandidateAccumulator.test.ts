import { describe, expect, it } from 'vitest';
import { radFromInt } from '../../math/rad';
import { v3int } from '../../math/vec3';
import { applicationId, factKey, freezeSnapshot, immutable, stableKey } from './identity';
import { retainFiniteCandidate, type FiniteCandidateRetentionState } from './finiteCandidateAccumulator';
import { PILOT_PROOF_CONTEXT } from './policy';
import { buildSchoolRenderPlan } from './render';
import type { CompetitionPlan } from './competition';
import type { Application, CompleteProofObjective, RenderPolicy, ReplayedProof, RuleRegistry } from './types';

/** This fixture exercises the caller/retention boundary, never native source or proof authority. */
function fixture() {
  const snapshot = freezeSnapshot({
    points: {
      A: { origin: 'given', name: 'A', definition: { kind: 'fixed', position: v3int(0, 0, 0) } },
      B: { origin: 'given', name: 'B', definition: { kind: 'fixed', position: v3int(2, 0, 0) } },
    },
    planes: {},
    sources: {},
    reservedNames: [],
  });
  const record = {
    snapshot: snapshot.id,
    rule: 'source.admit' as const,
    revision: 1 as const,
    binding: { kind: 'source.admit' as const, source: 'retention-fixture' },
    outputs: [{ kind: 'length-sq' as const, segment: ['A', 'B'] as const, value: radFromInt(4) }],
    premises: [],
    introduces: [],
  };
  const app: Application = immutable({ ...record, id: applicationId(record) });
  const root = { app: app.id, output: 0, fact: factKey(app.outputs[0]) };
  const proof: ReplayedProof = immutable({
    context: PILOT_PROOF_CONTEXT,
    snapshot: snapshot.id,
    root,
    applications: [app],
    points: { A: v3int(0, 0, 0), B: v3int(2, 0, 0) },
    cost: 0,
  });
  const event = { candidate: immutable({ root, applications: [app.id] }), store: immutable({ [app.id]: app }), proof };
  const registry: RuleRegistry = [
    {
      id: 'source.admit',
      revision: 1,
      family: 'definition',
      chapter: 'foundations',
      cost: 0,
      print: 'inline',
      *propose() {},
      check: () => null,
    },
  ];
  const plan: CompetitionPlan = {
    id: 'original-plan',
    snapshot,
    rules: registry,
    goal: (claim) => claim.kind === 'length-sq',
    goalPolicy: { id: 'retention-fixture', accept: () => true },
  };
  const renderPolicy: RenderPolicy = {
    id: 'retention-fixture-identity-split',
    split: (block) => [block.applications.map((app) => app.id)],
  };
  const request = { registry, renderPolicy };
  const bytes = 2 * stableKey([event.candidate, event.store]).length;
  return { snapshot, event, plan, request, registry, bytes };
}
function ledger(assertUnchanged = () => {}): FiniteCandidateRetentionState {
  return { limits: { retained: 2, encodedBytes: 1_000_000 }, retained: 0, encodedBytes: 0, assertUnchanged };
}

describe('one shared finite candidate retention step', () => {
  it('uses the unchanged default school renderer and explicit completed-goal shape', () => {
    const f = fixture(),
      state = ledger();
    const extraEvent = { ...f.event, kind: 'checked', privateProducerMetadata: { kind: 'not-a-capability' } };
    const result = retainFiniteCandidate({ ...f, event: extraEvent, objective: undefined, state });
    expect(result.status).toBe('retained');
    if (result.status !== 'retained') throw Error('Expected retained fixture');
    expect(result.completedGoal).toEqual({ ...f.event, renderPlan: buildSchoolRenderPlan(f.snapshot, f.event.proof, f.registry) });
    expect(Object.keys(result.completedGoal).sort()).toEqual(['candidate', 'proof', 'renderPlan', 'store']);
    expect(result.completedGoal.proof).toBe(f.event.proof);
    expect(result.completedGoal.store).toBe(f.event.store);
    expect(Object.isFrozen(result.completedGoal)).toBe(true);
    expect(state.retained).toBe(1);
    expect(state.encodedBytes).toBe(f.bytes);
  });

  it('preserves objective, guards and current publisher order without creating an allowance', () => {
    const f = fixture(),
      calls: string[] = [],
      state = ledger(() => {
        calls.push('guard');
      });
    const objective: CompleteProofObjective = {
      id: 'declared-test-objective',
      rank(plan, proof, registry) {
        expect(plan).toBe(f.plan);
        expect(proof).toBe(f.event.proof);
        expect(registry).toBe(f.registry);
        calls.push('objective');
        return { cost: 0, signature: 'one' };
      },
    };
    const original = buildSchoolRenderPlan(f.snapshot, f.event.proof, f.registry);
    const result = retainFiniteCandidate({
      ...f,
      objective,
      state,
      render(plan, event) {
        expect(plan).toBe(f.plan);
        expect(event).toBe(f.event);
        calls.push('publisher');
        return original;
      },
    });
    expect(calls).toEqual(['objective', 'guard', 'publisher', 'guard']);
    expect(result.status).toBe('retained');
    if (result.status === 'retained') expect(result.completedGoal.renderPlan).toBe(original);
  });

  it('retains an actual native publisher plan without a legacy-plan cast or reconstruction', () => {
    const f = fixture(),
      state = ledger();
    const nativePlan = Object.freeze({ kind: 'native-test-plan' as const, profile: 'caller-boundary-only' as const });
    const result = retainFiniteCandidate({ ...f, objective: undefined, state, render: () => nativePlan });
    expect(result.status).toBe('retained');
    if (result.status !== 'retained') throw Error('Expected native plan transport fixture');
    const actual: typeof nativePlan = result.completedGoal.renderPlan;
    expect(actual).toBe(nativePlan);
    expect('blocks' in actual).toBe(false);
  });

  it('keeps one caller ledger across producer and world offers', () => {
    const f = fixture(),
      state = ledger();
    for (let i = 0; i < 2; i++) expect(retainFiniteCandidate({ ...f, objective: undefined, state }).status).toBe('retained');
    expect(state.retained).toBe(2);
    expect(state.encodedBytes).toBe(2 * f.bytes);
    expect(retainFiniteCandidate({ ...f, objective: undefined, state })).toEqual({ status: 'stopped', reason: 'retained' });
    expect(state.retained).toBe(2);
    expect(state.encodedBytes).toBe(2 * f.bytes);
  });

  it('rates an unpriced candidate before a retention stop, preserving global-pool observations', () => {
    const f = fixture();
    let rated = 0;
    const state: FiniteCandidateRetentionState = { ...ledger(), limits: { retained: 0, encodedBytes: 0 } };
    const objective: CompleteProofObjective = {
      id: 'unpriced-fixture',
      incomplete: 'control-pool',
      rank() {
        rated++;
        return { cost: 0, signature: 'unpriced', measured: false, unknown: ['fixture-work'] };
      },
    };
    expect(retainFiniteCandidate({ ...f, objective, state })).toEqual({ status: 'stopped', reason: 'retained' });
    expect(rated).toBe(1);
    expect(state.retained).toBe(0);
    expect(state.encodedBytes).toBe(0);
  });

  it('rejects by the actual objective before rendering and leaves retention unchanged', () => {
    const f = fixture(),
      state = ledger();
    let renders = 0;
    const result = retainFiniteCandidate({
      ...f,
      state,
      objective: { id: 'rejected-fixture', rank: () => ({ rejected: 'query-membership' }) },
      render() {
        renders++;
        throw Error('Unexpected render');
      },
    });
    expect(result).toEqual({ status: 'rejected', reason: 'Complete objective eligibility rejected: query-membership' });
    expect(renders).toBe(0);
    expect(state.retained).toBe(0);
    expect(state.encodedBytes).toBe(0);
  });

  it('stops on objective callback or post-objective source mutation without presentation', () => {
    const f = fixture();
    let renders = 0;
    for (const where of ['objective', 'guard'] as const) {
      const state = ledger(() => {
        if (where === 'guard') throw Error('frame-changed');
      });
      const result = retainFiniteCandidate({
        ...f,
        state,
        objective: {
          id: 'mutable-fixture',
          rank() {
            if (where === 'objective') throw Error('rank-failed');
            return { cost: 0, signature: 'one' };
          },
        },
        render() {
          renders++;
          throw Error('Unexpected render');
        },
      });
      expect(result).toEqual({ status: 'stopped', reason: `objective: Error: ${where === 'objective' ? 'rank-failed' : 'frame-changed'}` });
      expect(state.retained).toBe(0);
      expect(state.encodedBytes).toBe(0);
    }
    expect(renders).toBe(0);
  });

  it('leaves render interruption/refusal classification with the existing collector', () => {
    const f = fixture(),
      state = ledger(),
      error = new Error('native-budget-or-render-refusal');
    expect(
      retainFiniteCandidate({
        ...f,
        state,
        objective: undefined,
        render() {
          throw error;
        },
      }),
    ).toEqual({ status: 'render-error', error });
    expect(state.retained).toBe(0);
    expect(state.encodedBytes).toBe(0);
  });

  it('checks the current frame after publication before retaining anything', () => {
    const f = fixture(),
      original = buildSchoolRenderPlan(f.snapshot, f.event.proof, f.registry);
    let checks = 0;
    const error = new Error('source-changed-in-publication');
    const state = ledger(() => {
      if (++checks === 2) throw error;
    });
    expect(retainFiniteCandidate({ ...f, state, objective: undefined, render: () => original })).toEqual({ status: 'render-error', error });
    expect(checks).toBe(2);
    expect(state.retained).toBe(0);
    expect(state.encodedBytes).toBe(0);
  });

  it('charges exact legacy UTF-16 content and handles the byte boundary atomically', () => {
    const f = fixture();
    for (const allowance of [f.bytes - 1, f.bytes]) {
      const state: FiniteCandidateRetentionState = { ...ledger(), limits: { retained: 1, encodedBytes: allowance } };
      const result = retainFiniteCandidate({ ...f, state, objective: undefined });
      expect(result.status).toBe(allowance === f.bytes ? 'retained' : 'stopped');
      expect(state.retained).toBe(allowance === f.bytes ? 1 : 0);
      expect(state.encodedBytes).toBe(allowance === f.bytes ? f.bytes : 0);
      if (result.status === 'stopped') expect(result.reason).toBe('encodedBytes');
    }
  });
});
