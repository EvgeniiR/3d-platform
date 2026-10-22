import { describe, expect, it, vi } from 'vitest';
import { createCheckedInferenceArenaConsumer, type CheckedArenaBridgePin } from './checkedInferenceArena';
import { fixtureAuthority as authority, graphRule, R, source, world, X, Y } from '../claim/core.testSupport';
import { factKey, immutable } from '../claim/identity';
import { createInferenceWorkspace } from '../claim/inferenceWorkspace';
import { observeCheckedInferenceViews, type CheckedInferenceViewObservation } from '../claim/inferenceViewObservation';
import { finiteSupportArenaView } from '../claim/finiteSupportArena';
import { PILOT_PROOF_CONTEXT as context } from '../claim/policy';
import { search } from '../claim/search';
import { SECTION_RULES } from '../sections/registry';
import type { Claim, RuleBinding, RuleSpec, RuleRegistry, SearchRequest } from '../claim/types';

const first: RuleBinding = { kind: 'metric.pythagoras', at: 'A', a: 'B', b: 'C' };
const second: RuleBinding = { kind: 'incidence.affine', point: 'A', carrier: { kind: 'line', line: ['A', 'C'] } };
function fixture(depth = 8, configure?: (rules: RuleSpec[]) => void) {
  const reversedX = { ...X, segment: ['C', 'A'] } as Claim;
  const registry = [source(), graphRule(first, [R], [X, Y]), graphRule(second, [R], [reversedX])];
  configure?.(registry);
  const workspace = createInferenceWorkspace(world(), context, registry, authority);
  workspace.intern({ kind: 'source.admit', source: 'edge' }, []);
  workspace.intern(first, [0]);
  workspace.intern(second, [0]);
  const goal = vi.fn((claim: Claim) => factKey(claim) === factKey(X) || factKey(claim) === factKey(Y));
  const goalPolicy = { id: 'tiny-original', accept: () => true };
  const request: SearchRequest = {
    snapshot: workspace.snapshot,
    context: workspace.context,
    workspace,
    authority,
    rules: [],
    goal,
    goalPolicy,
    planId: 'tiny-observed',
    limits: { depth },
  };
  return { workspace, registry, goal, goalPolicy, request };
}
function observed(request: SearchRequest) {
  const events: CheckedInferenceViewObservation[] = [];
  observeCheckedInferenceViews(
    (event) => events.push(event),
    () => search(request),
  );
  expect(events).toHaveLength(1);
  const event = events[0];
  if (event.status !== 'captured') throw Error(JSON.stringify(event));
  return event;
}
function pinned(pin: CheckedArenaBridgePin) {
  if (pin.status !== 'pinned') throw Error(JSON.stringify(pin));
  return pin;
}

describe('live checked-view arena engineering consumer', () => {
  it('consumes the actual observed source after completion, preserving raw cooutputs, producers and unavailable roots', () => {
    const { request, goal, workspace } = fixture();
    const consumer = pinned(createCheckedInferenceArenaConsumer(request));
    const event = observed(request);
    goal.mockClear();
    const result = consumer.consume(event);
    expect(result.status).toBe('compiled');
    if (result.status !== 'compiled') throw Error(JSON.stringify(result));
    expect(goal).toHaveBeenCalledTimes(event.facts.length);
    expect(result.observation).toBe(event);
    expect(event.workspace).not.toBe(workspace);
    const view = finiteSupportArenaView(result.arena);
    expect(view.facts).toBe(event.facts);
    expect(view.sourceEdges).toBe(event.edges);
    expect(view.sourceEdges[1].outputs).toHaveLength(2);
    expect(view.sourceEdges[2].conclusions[0]).not.toEqual(view.facts[1]);
    expect(view.demands.find((row) => row.fact === 1)?.producers).toEqual([
      { inference: 1, output: 0 },
      { inference: 2, output: 0 },
    ]);
    expect(result.rootFacts).toEqual([1, 2]);
    expect(result.available).toEqual([false, false, false]);
    expect(result.stats).toMatchObject({
      facts: 3,
      templates: 3,
      outputOccurrences: 4,
      premiseReferences: 2,
      maxFullOutputs: 2,
      availableFacts: 0,
      unavailableFacts: 3,
      roots: 2,
      availableRoots: 0,
      unavailableRoots: 2,
    });
    expect(result.stats.advances).toBeGreaterThan(0);
    expect(view.coverage).toEqual(event.coverage);
    expect(view.coverage.discovery).toBe('unknown');
    expect(view.coverage.generation).toBe('unknown');
    expect(Object.isFrozen(result.available)).toBe(true);
    expect(consumer.consume(event).status).toBe('unsupported');
  });
  it('keeps unavailable depth-limited roots rather than inferring proof existence', () => {
    const { request } = fixture(1);
    const consumer = pinned(createCheckedInferenceArenaConsumer(request));
    const result = consumer.consume(observed(request));
    expect(result.status).toBe('compiled');
    if (result.status !== 'compiled') throw Error(JSON.stringify(result));
    const view = finiteSupportArenaView(result.arena);
    expect(view.depth).toBe(1);
    expect(result.rootFacts).toEqual([1, 2]);
    expect(view.families.some((family) => family.remainingDepth === 0 && family.productions.length === 0)).toBe(true);
  });
  it('keeps phase availability masks separate from actual goal root selection', () => {
    const { request } = fixture();
    const consumer = pinned(createCheckedInferenceArenaConsumer(request));
    const event = observed(request);
    const result = consumer.consume({ ...event, discovery: immutable({ ...event.discovery, available: [0, 2] }) });
    expect(result.status).toBe('compiled');
    if (result.status === 'compiled') {
      expect(result.rootFacts).toEqual([1, 2]);
      expect(result.available).toEqual([true, false, true]);
      expect(result.stats).toMatchObject({ availableFacts: 2, unavailableFacts: 1, availableRoots: 1, unavailableRoots: 1 });
    }
  });
  it.each(['goal', 'authority', 'policy', 'plan', 'limits', 'context', 'namespace', 'boundary', 'focused'])(
    'rejects a changed %s source/goal/limits pin',
    (field) => {
      const { request } = fixture();
      const consumer = pinned(createCheckedInferenceArenaConsumer(request));
      const event = observed(request);
      const changed = { ...event, source: { ...event.source } };
      if (field === 'goal') changed.source.goal = () => true;
      if (field === 'authority') changed.source.authority = { ...authority };
      if (field === 'policy') changed.source.goalPolicy = { ...request.goalPolicy! };
      if (field === 'plan') changed.source.planId = 'other';
      if (field === 'limits') changed.source.limits = { ...event.source.limits, depth: 7 };
      if (field === 'context') changed.workspace = { ...event.workspace, context: immutable({ ...context, chapter: 'polyhedra' }) };
      if (field === 'namespace') changed.workspace = { ...event.workspace, namespace: immutable({}) };
      if (field === 'boundary') changed.facts = Object.freeze([...event.facts]);
      if (field === 'focused') changed.source.discoveryRules = [source()];
      const result = consumer.consume(changed);
      expect(result.status).toBe('unsupported');
      if (result.status === 'unsupported') expect(result.origin).toBe('source-pin');
    },
  );
  it('rejects full theorem or goal-policy mutation after pin construction', () => {
    for (const field of ['check', 'policy'] as const) {
      const { request, registry, goalPolicy } = fixture();
      const consumer = pinned(createCheckedInferenceArenaConsumer(request));
      const event = observed(request);
      if (field === 'check')
        (request.workspace as { registry: RuleRegistry }).registry = Object.freeze(
          registry.map((rule) => ({ ...rule, check: () => null })),
        );
      else goalPolicy.accept = () => false;
      expect(consumer.consume(event).status).toBe('unsupported');
    }
  });
  it.each(['propose', 'deferred', 'backward', 'discovery', 'bound', 'nested-data'])(
    'owns and checks %s callback/metadata before source execution',
    (field) => {
      const nested = { kind: 'fact-shapes' as const, shapes: ['length-sq'], *propose() {} };
      const bound = { version: 1 as const, *propose() {} };
      const { request, registry } = fixture(8, (rules) => {
        rules[0] = { ...rules[0], discovery: nested, boundDiscovery: bound };
      });
      const focused = registry[0];
      (request as { rules: RuleRegistry }).rules = [focused];
      const consumer = pinned(createCheckedInferenceArenaConsumer(request));
      if (field === 'propose') registry[0].propose = function* () {};
      if (field === 'deferred') registry[0].deferredDiscovery = function* () {};
      if (field === 'backward') registry[0].backward = function* () {};
      if (field === 'discovery') nested.propose = function* () {};
      if (field === 'bound') bound.propose = function* () {};
      if (field === 'nested-data') nested.shapes.push('other');
      const event = observed(request);
      expect(consumer.consume(event).status).toBe('unsupported');
    },
  );
  it('detects pin mutation made inside the original goal during compilation', () => {
    const nested = { kind: 'fact-shapes' as const, shapes: ['length-sq'], *propose() {} };
    const { request } = fixture(8, (rules) => {
      rules[0] = { ...rules[0], discovery: nested };
    });
    let change = false;
    const goal = (claim: Claim) => {
      if (change) nested.propose = function* () {};
      return request.goal(claim);
    };
    const original = { ...request, goal };
    const consumer = pinned(createCheckedInferenceArenaConsumer(original));
    const event = observed(original);
    change = true;
    expect(consumer.consume(event).status).toBe('unsupported');
  });
  it.each([[0, 0], [3, 0], [1, 1], [99]])('rejects invalid discovery available IDs %j', (...ids) => {
    const { request } = fixture();
    const consumer = pinned(createCheckedInferenceArenaConsumer(request));
    const event = observed(request);
    const result = consumer.consume({ ...event, discovery: immutable({ ...event.discovery, available: ids }) });
    expect(result.status).toBe('unsupported');
  });
  it('retains capture and arena cap origins without returning a partial arena', () => {
    const { request } = fixture();
    const event = observed(request);
    const capture = pinned(createCheckedInferenceArenaConsumer(request)).consume({
      status: 'inconclusive',
      reason: 'capture-limit',
      limit: 'templates',
      completed: event.completed,
    });
    expect(capture).toMatchObject({ status: 'inconclusive', origin: 'capture', reason: 'capture-limit:templates' });
    const arena = pinned(createCheckedInferenceArenaConsumer(request, { arenaLimits: { work: 0 } })).consume(event);
    expect(arena).toMatchObject({ status: 'inconclusive', origin: 'arena', reason: 'work' });
    expect('arena' in arena).toBe(false);
  });
  it.each(['work', 'bytes'] as const)('enforces zero and positive bridge %s caps', (kind) => {
    const { request } = fixture();
    expect(createCheckedInferenceArenaConsumer(request, { limits: { [kind]: 0 } })).toMatchObject({
      status: 'inconclusive',
      origin: 'bridge',
    });
    const event = observed(request);
    const baseline = pinned(createCheckedInferenceArenaConsumer(request)).consume(event);
    expect(baseline.status).toBe('compiled');
    const pin = createCheckedInferenceArenaConsumer(request, { limits: { [kind]: baseline.stats[kind] - 1 } });
    const result = pin.status === 'pinned' ? pin.consume(event) : pin;
    expect(result).toMatchObject({ status: 'inconclusive', origin: 'bridge', reason: kind });
    expect('arena' in result).toBe(false);
  });
  it('rejects an unsupported original depth instead of silently narrowing its language', () => {
    expect(createCheckedInferenceArenaConsumer(fixture(33).request).status).toBe('unsupported');
  });
  it('does not retain mutable caller arena limit overrides', () => {
    const { request } = fixture();
    const limits = { work: 0 };
    const consumer = pinned(createCheckedInferenceArenaConsumer(request, { arenaLimits: limits }));
    limits.work = 2_000_000;
    expect(consumer.consume(observed(request))).toMatchObject({ status: 'inconclusive', origin: 'arena', reason: 'work' });
  });
  it('fits the full current SECTION_RULES metadata without original task or rule execution', () => {
    const workspace = createInferenceWorkspace(world(), context, SECTION_RULES, authority);
    const request: SearchRequest = {
      snapshot: workspace.snapshot,
      context: workspace.context,
      workspace,
      authority,
      rules: [],
      goal: () => false,
      planId: 'empty-section-registry-ledger',
      limits: { depth: 8 },
    };
    const consumer = pinned(createCheckedInferenceArenaConsumer(request));
    const result = consumer.consume(observed(request));
    expect(result.status).toBe('compiled');
    expect(result.stats.facts).toBe(0);
    expect(result.stats.work).toBeLessThan(70000);
    expect(result.stats.bytes).toBeLessThan(1024 * 1024);
  });
  it.each(['authorized', 'matches', 'fork', 'archive'])('rejects changed original workspace %s before source consumption', (field) => {
    const { request, workspace } = fixture();
    const consumer = pinned(createCheckedInferenceArenaConsumer(request));
    const event = observed(request);
    if (field === 'authorized') (workspace as { authorized: boolean }).authorized = false;
    if (field === 'matches') workspace.matches = () => true;
    if (field === 'fork') workspace.fork = () => event.workspace;
    if (field === 'archive') Object.defineProperty(workspace, 'facts', { value: Object.freeze([...workspace.facts]) });
    expect(consumer.consume(event).status).toBe('unsupported');
  });
  it('rejects a metadata accessor before invoking it', () => {
    let calls = 0;
    const { request } = fixture(8, (rules) => {
      rules[0] = {
        ...rules[0],
        discovery: {
          kind: 'fact-shapes',
          get shapes() {
            calls++;
            return [];
          },
        },
      };
    });
    expect(createCheckedInferenceArenaConsumer(request).status).toBe('unsupported');
    expect(calls).toBe(0);
  });
  it.each(['hidden', 'sparse', 'huge'])('rejects post-pin %s nested metadata without serializing it', (field) => {
    const shapes = ['length-sq'];
    const { request } = fixture(8, (rules) => {
      rules[0] = { ...rules[0], discovery: { kind: 'fact-shapes', shapes } };
    });
    const consumer = pinned(createCheckedInferenceArenaConsumer(request));
    const event = observed(request);
    if (field === 'hidden') Object.defineProperty(shapes, 'extra', { value: 1 });
    if (field === 'sparse') delete shapes[0];
    if (field === 'huge') shapes.length = 1000000;
    expect(consumer.consume(event).status).toBe('unsupported');
  });
});
