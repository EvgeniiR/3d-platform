import { describe, expect, it, vi } from 'vitest';
import { fixtureAuthority as authority, graphRule, R, source, world, X, Y } from './core.testSupport';
import { factKey } from './identity';
import {
  bindCheckedInferenceViewObservation,
  observeCheckedInferenceViews,
  type CheckedInferenceViewLimits,
  type CheckedInferenceViewObservation,
} from './inferenceViewObservation';
import { createInferenceWorkspace, type InferenceWorkspace } from './inferenceWorkspace';
import { PILOT_PROOF_CONTEXT as context } from './policy';
import { searchLimits } from './replay';
import { createSearchJob, search, type SearchJob } from './search';
import type { Claim, RuleBinding, SearchRequest } from './types';

const binding: RuleBinding = { kind: 'metric.pythagoras', at: 'A', a: 'B', b: 'C' };
const reverseR = { ...R, segment: ['B', 'A'] } as typeof R;
const rules = () => [source(), graphRule(binding, [R], [reverseR, X, Y])];
function fixture() {
  const registry = rules();
  const workspace = createInferenceWorkspace(world(), context, registry, authority);
  workspace.intern({ kind: 'source.admit', source: 'edge' }, []);
  workspace.intern(binding, [0]);
  const goal = (claim: Claim) => factKey(claim) === factKey(Y);
  const request: SearchRequest = { snapshot: world(), context, authority, rules: [], workspace, goal, planId: 'observed-plan' };
  return { workspace, registry, request, goal };
}
function complete(job: SearchJob) {
  for (let count = 0; count < 10000; count++) {
    const value = job.resume(1);
    if (value) return value;
  }
  throw Error('Tiny test job did not finish');
}
function captured(events: CheckedInferenceViewObservation[]) {
  expect(events).toHaveLength(1);
  const event = events[0];
  if (event.status !== 'captured') throw Error(`Capture failed: ${event.reason}`);
  return event;
}
function phase(workspace: InferenceWorkspace, request: SearchRequest) {
  const events: CheckedInferenceViewObservation[] = [];
  const recorder = observeCheckedInferenceViews(
    (event) => events.push(event),
    () => bindCheckedInferenceViewObservation(true),
  )!;
  recorder.discovered(workspace, request, searchLimits(), {
    stopped: false,
    caps: new Set(),
    counters: { proposals: 0, combinations: 0, expansions: 0, goals: 0, applications: 0, facts: 0, discarded: 0 },
    available: new Set(),
    pending: new Set(workspace.edges.map((edge) => edge.id)),
    failures: new Map(),
    inheritedTemplates: workspace.edges.length,
    agenda: () => ({
      combinationWork: { queue: 0, frontier: 0, preparation: 0, leaf: 0 },
      rules: [],
      notificationProposalCharges: 0,
      unchangedVectors: 0,
      pendingRules: [{ rule: 'fixture-rule', ready: 1, deferred: 2, gated: 3 }],
      attemptedHits: 0,
      frontierAdditions: 0,
      frontierEvictions: 0,
      chargedGoals: [],
    }),
  });
  return { events, recorder };
}

describe('live checked inference view observation', () => {
  it('retains all unavailable checked facts, raw ordered cooutputs, producers and original live identities', () => {
    const { workspace, registry, request, goal } = fixture();
    const events: CheckedInferenceViewObservation[] = [];
    const result = observeCheckedInferenceViews(
      (event) => events.push(event),
      () => search(request),
    );
    expect(result.status).toBe('not-found');
    expect(result).toEqual(search(request));
    const event = captured(events);
    expect(event.workspace).not.toBe(workspace);
    expect(event.workspace.namespace).toBe(workspace.namespace);
    expect(event.edges).toEqual(workspace.edges);
    expect(event.edges[1]).toBe(workspace.edges[1]);
    expect(event.edges[1].conclusions[0]).toEqual(reverseR);
    expect(event.facts[0]).toEqual(R);
    expect(event.edges[1].outputs).toEqual([0, 1, 2]);
    expect(event.workspace.producers(0)).toEqual([
      { inference: 0, output: 0 },
      { inference: 1, output: 0 },
    ]);
    expect(event.workspace.producers(2)).toEqual([{ inference: 1, output: 2 }]);
    expect(event.source.authority).toBe(authority);
    expect(event.source.goal).toBe(goal);
    expect(event.source.planId).toBe('observed-plan');
    expect(event.workspace.registry[1].check).toBe(registry[1].check);
    expect(event.workspace.matches(world(), context, registry, authority)).toBe(true);
    expect(event.discovery.available).toEqual([]);
    expect(event.facts.flatMap((claim, id) => (event.source.goal(claim) ? [id] : []))).toEqual([2]);
    expect(event.coverage).toEqual({ archive: 'captured-complete', discovery: 'unknown', generation: 'unknown' });
  });

  it('binds at creation across scopes, delivers once after cached completion, and ignores unobserved jobs', () => {
    const { request } = fixture();
    const events: CheckedInferenceViewObservation[] = [];
    const job = observeCheckedInferenceViews(
      (event) => events.push(event),
      () => createSearchJob(request),
    );
    expect(events).toEqual([]);
    const result = complete(job);
    expect(job.resume()).toBe(result);
    expect(events).toHaveLength(1);
    const unobserved = createSearchJob(request);
    observeCheckedInferenceViews(
      () => {
        throw Error('Wrong enrollment');
      },
      () => complete(unobserved),
    );
    observeCheckedInferenceViews(
      () => {
        throw Error('Legacy view invented');
      },
      () => search({ ...request, workspace: undefined }),
    );
  });

  it('leaves the default path without an observation fork and abandoned jobs without completed events', () => {
    const { workspace, request } = fixture();
    const original = workspace.fork;
    const forks: ReturnType<typeof vi.spyOn>[] = [];
    vi.spyOn(workspace, 'fork').mockImplementation(() => {
      const owned = original();
      forks.push(vi.spyOn(owned, 'fork'));
      return owned;
    });
    search(request);
    expect(forks[0]).not.toHaveBeenCalled();
    const events: CheckedInferenceViewObservation[] = [];
    const job = observeCheckedInferenceViews(
      (event) => events.push(event),
      () => createSearchJob(request),
    );
    expect(job.resume(1)).toBeUndefined();
    expect(events).toEqual([]);
    expect(forks[1]).not.toHaveBeenCalled();
  });

  it('isolates the staged view before retainWorkspace mutates the source and keeps callback mutations local', () => {
    const { workspace, request } = fixture();
    const extra: RuleBinding = { kind: 'metric.pythagoras', at: 'B', a: 'A', b: 'C' };
    const genericSource = graphRule(binding, [], [R]);
    const owned = createInferenceWorkspace(
      world(),
      context,
      [{ ...genericSource, check: () => ({ outputs: [R], introduces: [] }) }],
      authority,
    );
    owned.intern(binding, []);
    const events: CheckedInferenceViewObservation[] = [];
    observeCheckedInferenceViews(
      (event) => events.push(event),
      () =>
        search({
          ...request,
          workspace: owned,
          retainWorkspace: (retained) => {
            retained.intern(extra, []);
          },
        }),
    );
    const event = captured(events);
    expect(event.edges).toHaveLength(1);
    event.workspace.intern(extra, []);
    expect(event.workspace.edges).toHaveLength(2);
    expect(event.edges).toHaveLength(1);
    expect(event.workspace.edges).not.toBe(event.edges);
    expect(owned.edges).toHaveLength(1);
    expect(workspace.edges).toHaveLength(2);
  });

  it('separates discovery-phase caps from later extraction and captures proved completion', () => {
    const registry = [source(), graphRule(binding, [R], [X, Y])];
    const workspace = createInferenceWorkspace(world(), context, registry, authority);
    const events: CheckedInferenceViewObservation[] = [];
    const result = observeCheckedInferenceViews(
      (event) => events.push(event),
      () =>
        search({
          snapshot: world(),
          context,
          authority,
          rules: registry,
          workspace,
          goal: (claim) => factKey(claim) === factKey(X),
          limits: { goals: 0 },
        }),
    );
    const event = captured(events);
    expect(result.stats.caps).toContain('goals');
    expect(event.discovery.caps).not.toContain('goals');
    expect(event.completed.stats).toBe(result.stats);
    const proved: CheckedInferenceViewObservation[] = [];
    const sourceRegistry = [source()];
    const success = observeCheckedInferenceViews(
      (value) => proved.push(value),
      () =>
        search({
          snapshot: world(),
          context,
          authority,
          rules: sourceRegistry,
          workspace: createInferenceWorkspace(world(), context, sourceRegistry, authority),
          goal: (claim) => factKey(claim) === factKey(R),
        }),
    );
    expect(success.status).toBe('proved');
    expect(captured(proved).completed.status).toBe('proved');
  });

  it('retains complete pending IDs beyond summary truncation and refuses changed boundary views', () => {
    const registry = [{ ...graphRule(binding, [], [R]), check: () => ({ outputs: [R], introduces: [] }) }];
    const workspace = createInferenceWorkspace(world(), context, registry, authority);
    const points = ['A', 'B', 'C', 'D'];
    for (let id = 0; id < 20; id++)
      workspace.intern(
        { kind: 'metric.pythagoras', at: points[Math.floor(id / 16)], a: points[Math.floor(id / 4) % 4], b: points[id % 4] },
        [],
      );
    const request: SearchRequest = { snapshot: world(), context, authority, rules: [], workspace, goal: () => false };
    const full = phase(workspace, request);
    full.recorder.prepare(workspace);
    const result = search(request);
    full.recorder.deliver(result);
    expect(captured(full.events).discovery.pendingTemplates.map((item) => item.inference)).toEqual(Array.from({ length: 20 }, (_, i) => i));
    expect(captured(full.events).discovery.pendingRules).toEqual([{ rule: 'fixture-rule', ready: 1, deferred: 2, gated: 3 }]);
    const changed = phase(workspace, request);
    workspace.intern({ kind: 'metric.pythagoras', at: 'D', a: 'C', b: 'B' }, []);
    changed.recorder.prepare(workspace);
    changed.recorder.deliver(result);
    expect(changed.events[0]).toMatchObject({ status: 'inconclusive', reason: 'view-changed' });
  });

  it('refuses changed source authority callbacks before granting a captured live view', () => {
    const localAuthority = { validate: authority.validate };
    const registry = [source()];
    const workspace = createInferenceWorkspace(world(), context, registry, localAuthority);
    const request: SearchRequest = { snapshot: world(), context, authority: localAuthority, rules: [], workspace, goal: () => false };
    const result = search(request);
    const { recorder, events } = phase(workspace, request);
    localAuthority.validate = () => true;
    recorder.prepare(workspace);
    recorder.deliver(result);
    expect(events[0]).toMatchObject({ status: 'inconclusive', reason: 'source-mismatch' });
    expect(events[0]).not.toHaveProperty('workspace');
  });

  it.each(['facts', 'templates', 'slots', 'rules', 'occurrences', 'depth', 'structuralBytes'] as const)(
    'refuses a tight %s capture bound without changing the source result or emitting a partial view',
    (limit) => {
      const { request } = fixture();
      const events: CheckedInferenceViewObservation[] = [];
      const result = observeCheckedInferenceViews(
        (event) => events.push(event),
        () => search(request),
        { [limit]: 0 },
      );
      expect(result.status).toBe('not-found');
      expect(events).toEqual([expect.objectContaining({ status: 'inconclusive', reason: 'capture-limit', limit })]);
      expect(events[0]).not.toHaveProperty('workspace');
    },
  );

  it('rejects nested scopes, observer reentry, promises and invalid limits, and restores registration after errors', () => {
    const { request } = fixture();
    expect(() =>
      observeCheckedInferenceViews(
        () => {},
        () =>
          observeCheckedInferenceViews(
            () => {},
            () => {},
          ),
      ),
    ).toThrow('Nested');
    const job = observeCheckedInferenceViews(
      () => {
        createSearchJob(request);
      },
      () => createSearchJob(request),
    );
    expect(() => complete(job)).toThrow('Reentrant');
    expect(job.resume()?.status).toBe('not-found');
    expect(() =>
      observeCheckedInferenceViews(
        () => {},
        () => Promise.resolve(),
      ),
    ).toThrow('synchronous');
    expect(() =>
      observeCheckedInferenceViews(
        () => {},
        () => {},
        { facts: -1 },
      ),
    ).toThrow('Invalid');
    expect(() =>
      observeCheckedInferenceViews(
        () => {},
        () => {},
        { facts: 513 },
      ),
    ).toThrow('Invalid');
    expect(() =>
      observeCheckedInferenceViews(
        () => {},
        () => {},
        { unknown: 1 } as Partial<CheckedInferenceViewLimits>,
      ),
    ).toThrow('Invalid');
    const events: CheckedInferenceViewObservation[] = [];
    observeCheckedInferenceViews(
      (event) => events.push(event),
      () => search(request),
    );
    expect(events).toHaveLength(1);
  });

  it('refuses nested delivery by precreated observed jobs without releasing the outer guard', () => {
    const { request } = fixture();
    const nestedCallback = vi.fn();
    const nested = observeCheckedInferenceViews(nestedCallback, () => createSearchJob(request));
    const outerCallback = vi.fn(() => {
      expect(() => complete(nested)).toThrow('Reentrant');
      expect(nestedCallback).not.toHaveBeenCalled();
      expect(() => createSearchJob(request)).toThrow('Reentrant');
      expect(() =>
        observeCheckedInferenceViews(
          () => {},
          () => {},
        ),
      ).toThrow('Nested');
    });
    const outer = observeCheckedInferenceViews(outerCallback, () => createSearchJob(request));
    expect(complete(outer).status).toBe('not-found');
    expect(outerCallback).toHaveBeenCalledTimes(1);
    expect(complete(nested).status).toBe('not-found');
    expect(nestedCallback).toHaveBeenCalledTimes(1);
  });

  it('refuses asynchronous observers, prototype option keys and sparse substituted raw source data', () => {
    const { request, workspace } = fixture();
    const asynchronous = observeCheckedInferenceViews(
      () => Promise.resolve(),
      () => createSearchJob(request),
    );
    expect(() => complete(asynchronous)).toThrow('synchronous');
    expect(asynchronous.resume()?.status).toBe('not-found');
    expect(() =>
      observeCheckedInferenceViews(
        () => {},
        () => {},
        JSON.parse('{"toString":1}'),
      ),
    ).toThrow('Invalid');
    const result = search(request);
    const { recorder, events } = phase(workspace, request);
    const fork = vi.spyOn(workspace, 'fork');
    Object.defineProperty(workspace, 'snapshot', { value: { ...workspace.snapshot, reservedNames: new Array(2) } });
    recorder.prepare(workspace);
    recorder.deliver(result);
    expect(events[0]).toMatchObject({ status: 'inconclusive', reason: 'invalid-data' });
    expect(events[0]).not.toHaveProperty('workspace');
    expect(fork).not.toHaveBeenCalled();
  });

  it('propagates one callback error after caching completion and emits nothing for throwing sources', () => {
    const { request } = fixture();
    const callback = vi.fn(() => {
      throw Error('Observer failed');
    });
    const job = observeCheckedInferenceViews(callback, () => createSearchJob(request));
    expect(() => complete(job)).toThrow('Observer failed');
    expect(job.resume()?.status).toBe('not-found');
    expect(callback).toHaveBeenCalledTimes(1);
    const events: CheckedInferenceViewObservation[] = [];
    const late = observeCheckedInferenceViews(
      (event) => events.push(event),
      () =>
        createSearchJob({
          ...request,
          retainWorkspace: () => {
            throw Error('Late source failure');
          },
        }),
    );
    expect(() => complete(late)).toThrow('Late source failure');
    expect(late.resume()).toBeUndefined();
    expect(events).toEqual([]);
    const bad = {
      ...source(),
      check: () => {
        throw Error('Rule failure');
      },
    };
    expect(() =>
      observeCheckedInferenceViews(
        (event) => events.push(event),
        () =>
          search({
            ...request,
            workspace: createInferenceWorkspace(world(), context, [bad], authority),
            rules: [bad],
          }),
      ),
    ).toThrow('Rule failure');
    expect(events).toEqual([]);
  });
});
