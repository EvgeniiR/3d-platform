import { describe, expect, it } from 'vitest';
import { q, world, graphRule } from '../claim/core.testSupport';
import { factKey, freezeSnapshot, stableKey } from '../claim/identity';
import type { BackwardObligation, Claim, ClaimPattern, RuleBinding, RuleRegistry } from '../claim/types';
import { sourceAdmit } from '../rules/pilotSources';
import { compileGoalGraph } from './goalGraph';
import type { FactoryStep, GoalFactory } from './goalGraphCursor';
import { createGoalGraphSession, type GoalGraphSessionRequest } from './goalGraphSession';
import { drainGoalGraphSession, normalizedGoalGraphKey } from './goalGraphSession.testSupport';

const length = (a: string, b: string): ClaimPattern => ({ kind: 'length-sq', segment: [a, b] });
const goals = [length('A', 'B'), length('A', 'C'), length('A', 'D'), length('B', 'C'), length('B', 'D'), length('C', 'D')];
const binding: RuleBinding = { kind: 'metric.equal-segment', first: ['A', 'B'], second: ['A', 'C'] };
const rule = graphRule(binding, [], []);
type Table = Readonly<Record<string, readonly FactoryStep[]>>;
const row = (premises: readonly ClaimPattern[], conditions: BackwardObligation['conditions'] = []): FactoryStep => ({
  kind: 'obligation',
  value: { binding, premises, conditions },
});
function openTable(view: Parameters<GoalFactory['open']>[0], configuration: unknown) {
  const steps = (configuration as Table)[stableKey(view.goal)] ?? [];
  let at = 0;
  return { step: (): FactoryStep => steps[at++] ?? { kind: 'done' } };
}
const factory = (table: Table): GoalFactory => ({
  id: 'fixture-topology',
  version: '1',
  source: { kind: 'topology' },
  configuration: table,
  open: openTable,
});
function request(table: Table = {}, registry: RuleRegistry = [rule]): GoalGraphSessionRequest {
  return {
    snapshot: world(),
    context: { method: 'synthetic', chapter: 'perpendicularity', allowBeyondSyllabus: false },
    publisher: { id: 'test-owner', goalPolicy: 'test-goal', presentation: 'test-presentation', requiredChapters: [] },
    registry,
    domain: { id: 'session-fixture', points: ['A', 'B', 'C', 'D'], ruleIds: registry.map((r) => r.id), expansionDepth: 4 },
    roots: [goals[0]],
    factories: [factory(table)],
    limits: { work: 10000, goals: 128, alternatives: 256 },
  };
}
function nextEvent(session: ReturnType<typeof createGoalGraphSession>) {
  for (let i = 0; i < 1000; i++) {
    const next = session.advance();
    if (next.kind !== 'advanced' || next.event) return next;
  }
  throw Error('Missing fixture event');
}

describe('resumable goal grounding', () => {
  it('retains literal aliases, repeated roles, guards and every duplicate seed event', () => {
    const reversed = length('B', 'A');
    const base = request({ [stableKey(goals[0])]: [row([goals[1], goals[1], reversed], ['positive-lengths', 'equal-lengths'])] });
    const demand = { binding, facts: [goals[1], goals[1]] };
    const session = createGoalGraphSession({ ...base, roots: [goals[0], goals[0]], seeds: [demand, demand] });
    const { compiled, events } = drainGoalGraphSession(session);
    expect(compiled.graph.enumeration).toBe('complete');
    expect(compiled.graph.roots).toHaveLength(1);
    expect(compiled.graph.seeds).toEqual([demand, demand]);
    expect(events.filter((event) => event.kind === 'seed')).toHaveLength(2);
    expect(compiled.graph.nodes).toHaveLength(3);
    const alternative = compiled.graph.alternatives[0];
    expect(alternative.premises[0]).toBe(alternative.premises[1]);
    expect(alternative.conditions).toEqual(['positive-lengths', 'equal-lengths']);
    expect(Object.isFrozen(alternative.premises)).toBe(true);
    expect(events.filter((event) => event.kind === 'row')).toHaveLength(1);
  });

  it('owns bounded declarations and fails closed before publishing an incomplete capture', () => {
    for (const work of [0, 1, 2, 3]) {
      const base = request();
      const session = createGoalGraphSession({
        ...base,
        roots: [goals[0], goals[1]],
        seeds: [{ binding, facts: [goals[2]] }],
        limits: { ...base.limits, work },
      });
      expect(session.diagnostics().declarationComplete).toBe(false);
      expect(session.advance().kind).toBe('grounding-capped');
      const graph = session.freeze('grounding-terminal').graph;
      expect(graph.enumeration).toBe('bounded');
      expect(graph.nodes).toEqual([]);
      expect(graph.seeds).toEqual([]);
      expect(session.diagnostics().termination).toBe('incomplete-declaration');
      expect(session.diagnostics().examined).toBeLessThanOrEqual(work);
    }
  });

  it('owns roots, seeds, factory configuration, context and nested registry metadata between turns', () => {
    const table = { [stableKey(goals[0])]: [row([goals[1]])] };
    const mutableRoots = [structuredClone(goals[0])];
    const mutableSeeds = [{ binding: structuredClone(binding), facts: [structuredClone(goals[2])] }];
    const config = structuredClone(table);
    const backwardKinds: ClaimPattern['kind'][] = ['length-sq'];
    const backward = function* () {};
    const registered = { ...rule, backwardKinds, backward };
    const base = request({}, [registered]);
    const backwardFactory: GoalFactory = {
      id: 'fixture-backward',
      version: '1',
      source: { kind: 'backward', rule: rule.id, callback: backward },
      kinds: backwardKinds,
      open: () => ({ step: () => ({ kind: 'done' }) }),
    };
    const session = createGoalGraphSession({
      ...base,
      roots: mutableRoots,
      seeds: mutableSeeds,
      factories: [{ ...factory(config) }, backwardFactory],
    });
    mutableRoots[0] = goals[5];
    mutableSeeds[0].facts[0] = goals[4];
    config[stableKey(goals[0])] = [];
    backwardKinds.splice(0);
    const graph = drainGoalGraphSession(session).compiled;
    expect(graph.graph.nodes.some((node) => stableKey(node.goal) === stableKey(goals[1]))).toBe(true);
    expect(graph.graph.nodes.some((node) => stableKey(node.goal) === stableKey(goals[4]))).toBe(false);
    expect(graph.registry[0].backwardKinds).toEqual(['length-sq']);
    expect(Object.isFrozen(graph.registry[0].backwardKinds)).toBe(true);
  });

  it('reserves work and capacities before committing a whole row and children', () => {
    for (const work of [2, 3, 4, 5, 6, 7])
      for (const capacity of [1, 2, 3]) {
        const base = request({ [stableKey(goals[0])]: [row([goals[1], goals[2]])] });
        const { compiled, events, diagnostics } = drainGoalGraphSession(
          createGoalGraphSession({ ...base, limits: { work, goals: capacity, alternatives: 1 } }),
        );
        expect(diagnostics.examined).toBeLessThanOrEqual(work);
        expect(compiled.graph.nodes.length).toBeLessThanOrEqual(capacity);
        expect(compiled.graph.alternatives).toEqual([]);
        expect(events.filter((event) => event.kind === 'row')).toEqual([]);
        // Either the root fits or nothing does; partial children never escape.
        expect(compiled.graph.nodes.length).toBeLessThanOrEqual(1);
      }
    const base = request({ [stableKey(goals[0])]: [row([goals[1]])] });
    const graph = drainGoalGraphSession(createGoalGraphSession({ ...base, limits: { ...base.limits, alternatives: 0 } })).compiled.graph;
    expect(graph.nodes).toHaveLength(1);
    expect(graph.caps).toContain('alternatives');
  });

  it('matches every source at the radius boundary in original source order', () => {
    const old = world();
    const snapshot = freezeSnapshot({ ...old, sources: { zebra: old.sources.edge, beta: old.sources.edge } });
    const base = { ...request({}, [sourceAdmit]), snapshot, factories: [] };
    const session = createGoalGraphSession({ ...base, domain: { ...base.domain, expansionDepth: 0 } });
    const { compiled, events } = drainGoalGraphSession(session);
    expect(compiled.graph.enumeration).toBe('complete');
    expect(
      events
        .filter((event) => event.kind === 'row')
        .map((event) => event.kind === 'row' && event.alternative.binding.kind === 'source.admit' && event.alternative.binding.source),
    ).toEqual(['zebra', 'beta']);
    const oldGraph = compileGoalGraph({ ...base, domain: { ...base.domain, expansionDepth: 0 } });
    expect(normalizedGoalGraphKey(compiled.graph)).toBe(normalizedGoalGraphKey(oldGraph.graph));
  });

  it('reopens a frontier node reached later by a shallower path and propagates improvements', () => {
    const delay: FactoryStep[] = Array.from({ length: 40 }, () => ({ kind: 'inspected' }));
    const table: Table = {
      [stableKey(goals[0])]: [row([goals[1]]), ...delay, row([goals[2]])],
      [stableKey(goals[1])]: [row([goals[2]])],
      [stableKey(goals[2])]: [row([goals[3]])],
      [stableKey(goals[3])]: [row([goals[4]])],
      [stableKey(goals[4])]: [row([goals[5]])],
    };
    for (const radius of [2, 4]) {
      const base = request(table);
      const { compiled, events } = drainGoalGraphSession(
        createGoalGraphSession({ ...base, domain: { ...base.domain, expansionDepth: radius } }),
      );
      const depths = new Map(compiled.graph.nodes.map((node) => [stableKey(node.goal), node.depth]));
      expect([...depths.values()].every((depth) => depth <= radius)).toBe(true);
      expect(depths.get(stableKey(goals[2]))).toBe(1);
      expect(depths.get(stableKey(goals[3]))).toBe(2);
      if (radius === 4) {
        expect(depths.get(stableKey(goals[4]))).toBe(3);
        expect(depths.get(stableKey(goals[5]))).toBe(4);
      }
      expect(events.some((event) => event.kind === 'depth')).toBe(true);
      const old = compileGoalGraph({
        ...base,
        domain: { ...base.domain, expansionDepth: radius },
        *expand(view) {
          for (const step of table[stableKey(view.goal)] ?? []) if (step.kind === 'obligation') yield step.value;
        },
      });
      expect(normalizedGoalGraphKey(compiled.graph)).toBe(normalizedGoalGraphKey(old.graph));
    }
  });

  it('tables cycles without claiming proof or deleting unsupported requests', () => {
    const base = request({ [stableKey(goals[0])]: [row([goals[1]])], [stableKey(goals[1])]: [row([goals[0]])] });
    for (const seeds of [[], [{ binding, facts: [goals[1]] }]]) {
      const graph = drainGoalGraphSession(createGoalGraphSession({ ...base, seeds })).compiled.graph;
      expect(graph.enumeration).toBe('complete');
      expect(graph.nodes).toHaveLength(2);
      expect(graph.alternatives).toHaveLength(2);
      expect(graph.seeds).toEqual(seeds);
    }
  });

  it('retains supplied producers fairly and treats fact supply as advisory', () => {
    const base = request({ [stableKey(goals[0])]: [{ kind: 'inspected' }, row([goals[1]]), row([goals[2]])] });
    const plain = drainGoalGraphSession(createGoalGraphSession(base));
    const session = createGoalGraphSession(base);
    expect(session.advance().kind).toBe('advanced');
    const claim: Claim = { kind: 'length-sq', segment: ['A', 'B'], value: q('999') };
    const delta = {
      symbolicProgram: session.symbolicProgram,
      graphNamespace: session.diagnostics().namespace,
      epoch: 0,
      entries: [{ key: factKey(claim), claim }],
    };
    expect(session.observeSupply(delta)).toBe('accepted');
    expect(() => session.observeSupply(delta)).toThrow('supply');
    const suppliedResult = drainGoalGraphSession(session);
    expect(suppliedResult.compiled.graph.alternatives).toHaveLength(2);
    expect(normalizedGoalGraphKey(suppliedResult.compiled.graph)).toBe(normalizedGoalGraphKey(plain.compiled.graph));
    expect(suppliedResult.compiled.graph.program).toBe(plain.compiled.graph.program);
    expect(suppliedResult.diagnostics.suppliedFacts).toBe(1);
  });

  it('pays the same exact-entry deliveries for preexisting and late raw goal subscriptions', () => {
    const base = request({ [stableKey(goals[0])]: [row([goals[1]])] });
    const outcomes = [];
    for (const afterRoot of [false, true]) {
      const session = createGoalGraphSession(base);
      if (afterRoot) session.advance();
      const claims: Claim[] = [q('1'), q('2')].map((value) => ({ kind: 'length-sq', segment: ['A', 'B'], value }));
      session.observeSupply({
        symbolicProgram: session.symbolicProgram,
        graphNamespace: session.diagnostics().namespace,
        epoch: 0,
        entries: claims.map((claim) => ({ key: factKey(claim), claim })),
      });
      const completed = drainGoalGraphSession(session);
      expect(completed.diagnostics.phases.subscriber + completed.diagnostics.phases['catch-up']).toBe(2);
      expect(completed.diagnostics.suppliedFacts).toBe(2);
      outcomes.push(completed);
    }
    expect(normalizedGoalGraphKey(outcomes[0].compiled.graph)).toBe(normalizedGoalGraphKey(outcomes[1].compiled.graph));
    expect(outcomes[0].diagnostics.phases['catch-up']).toBe(2);
    expect(outcomes[1].diagnostics.phases.subscriber).toBe(2);
  });

  it('gives a supplied producer every second turn while a long normal cursor is pending', () => {
    const base = request({
      [stableKey(goals[0])]: [row([goals[2]])],
      [stableKey(goals[1])]: [...Array.from({ length: 100 }, (): FactoryStep => ({ kind: 'inspected' })), row([goals[3]])],
    });
    const session = createGoalGraphSession({ ...base, roots: [goals[0], goals[1]] });
    session.advance();
    session.advance();
    const claim: Claim = { kind: 'length-sq', segment: ['A', 'B'], value: q('1') };
    session.observeSupply({
      symbolicProgram: session.symbolicProgram,
      graphNamespace: session.diagnostics().namespace,
      epoch: 0,
      entries: [{ key: factKey(claim), claim }],
    });
    const turns = Array.from({ length: 6 }, () => session.advance());
    const emitted = turns.flatMap((turn) => (turn.kind === 'advanced' && turn.event?.kind === 'row' ? [turn.event] : []));
    expect(emitted).toHaveLength(1);
    expect(stableKey(emitted[0].target)).toBe(stableKey(goals[0]));
    expect(session.diagnostics().pending.normal).toBeGreaterThan(0);
  });

  it('allows one immediate prerequisite turn before returning to an existing FIFO producer', () => {
    const base = request({
      [stableKey(goals[0])]: [row([goals[2]])],
      [stableKey(goals[1])]: [row([goals[3]])],
      [stableKey(goals[2])]: [row([goals[4]])],
    });
    const result = drainGoalGraphSession(createGoalGraphSession({ ...base, roots: [goals[0], goals[1]] }));
    const targets = result.events.flatMap((event) => (event.kind === 'row' ? [stableKey(event.target)] : []));
    expect(targets.indexOf(stableKey(goals[0]))).toBeLessThan(targets.indexOf(stableKey(goals[1])));
    expect(targets.indexOf(stableKey(goals[1]))).toBeLessThan(targets.indexOf(stableKey(goals[2])));
  });

  it('versions an actual depth relaxation and keeps the complete canonical identity across split draining', () => {
    const base = request({
      [stableKey(goals[0])]: [row([goals[1]]), ...Array.from({ length: 40 }, (): FactoryStep => ({ kind: 'inspected' })), row([goals[2]])],
      [stableKey(goals[1])]: [row([goals[2]])],
      [stableKey(goals[2])]: [row([goals[3]])],
    });
    const uninterrupted = drainGoalGraphSession(createGoalGraphSession(base));
    const session = createGoalGraphSession(base);
    let relaxed = false;
    for (let turn = 0; turn < 1000; turn++) {
      const before = session.diagnostics().prefixRevision;
      const next = session.advance();
      if (next.kind !== 'advanced') throw Error('Expected a pending depth relaxation');
      if (next.event?.kind === 'depth') {
        expect(session.diagnostics().prefixRevision).not.toBe(before);
        relaxed = true;
        break;
      }
    }
    expect(relaxed).toBe(true);
    const split = drainGoalGraphSession(session);
    expect(normalizedGoalGraphKey(split.compiled.graph)).toBe(normalizedGoalGraphKey(uninterrupted.compiled.graph));
    expect(split.compiled.graph.program).toBe(uninterrupted.compiled.graph.program);
  });

  it('owns supply and catches an interleaved future epoch up without fake support deltas', () => {
    const session = createGoalGraphSession(request());
    const first = { kind: 'length-sq' as const, segment: ['A', 'B'] as [string, string], value: q('1') };
    const second: Claim = { kind: 'length-sq', segment: ['A', 'B'], value: q('2') };
    const send = (epoch: number, claims: readonly Claim[]) =>
      session.observeSupply({
        symbolicProgram: session.symbolicProgram,
        graphNamespace: session.diagnostics().namespace,
        epoch,
        entries: claims.map((claim) => ({ key: factKey(claim), claim })),
      });
    send(0, [first, second]);
    first.segment[0] = 'D';
    session.advance(); // Register root after both facts.
    session.advance(); // Deliver precisely one of its late entries.
    expect(session.diagnostics().phases['catch-up']).toBe(1);
    send(1, [{ kind: 'length-sq', segment: ['A', 'B'], value: q('3') }]);
    expect(session.diagnostics().phases['catch-up']).toBe(2);
    expect(session.diagnostics().phases.subscriber).toBe(1);
    send(2, [second]); // Another support for the same FactKey is not another fact.
    const done = drainGoalGraphSession(session);
    expect(done.diagnostics.suppliedFacts).toBe(3);
    expect(done.diagnostics.phases['catch-up'] + done.diagnostics.phases.subscriber).toBe(3);
  });

  it('keeps a cap during late delivery bounded without producing a half-registered proof row', () => {
    const base = request({ [stableKey(goals[0])]: [row([goals[1]])] });
    const session = createGoalGraphSession({ ...base, limits: { ...base.limits, work: 5 } });
    const claims: Claim[] = [q('1'), q('2')].map((value) => ({ kind: 'length-sq', segment: ['A', 'B'], value }));
    session.observeSupply({
      symbolicProgram: session.symbolicProgram,
      graphNamespace: session.diagnostics().namespace,
      epoch: 0,
      entries: claims.map((claim) => ({ key: factKey(claim), claim })),
    });
    const result = drainGoalGraphSession(session);
    expect(result.compiled.graph.enumeration).toBe('bounded');
    expect(result.compiled.graph.alternatives).toEqual([]);
    expect(result.diagnostics.phases['catch-up']).toBe(1);
    expect(result.diagnostics.examined).toBe(5);
  });

  it('rejects foreign compatibility tokens and changed or duplicated callbacks', () => {
    const base = request();
    const first = createGoalGraphSession(base),
      second = createGoalGraphSession(base);
    expect(first.symbolicProgram).not.toBe(second.symbolicProgram);
    expect(() =>
      first.observeSupply({
        symbolicProgram: second.symbolicProgram,
        graphNamespace: first.diagnostics().namespace,
        epoch: 0,
        entries: [],
      }),
    ).toThrow('supply');
    const backward = function* () {};
    const registered = { ...rule, backward };
    const callbackFactory: GoalFactory = {
      id: 'b',
      version: '1',
      source: { kind: 'backward', rule: rule.id, callback: backward },
      open: () => ({ step: () => ({ kind: 'done' }) }),
    };
    const actual = request({}, [registered]);
    expect(() => createGoalGraphSession(actual)).toThrow('Missing');
    expect(() => createGoalGraphSession({ ...actual, factories: [callbackFactory, callbackFactory] })).toThrow('Duplicate');
    expect(() =>
      createGoalGraphSession({
        ...actual,
        factories: [{ ...callbackFactory, source: { kind: 'backward', rule: rule.id, callback: function* () {} } }],
      }),
    ).toThrow('callback');
  });

  it('delivers committed events once and freezes incomplete prefixes with an external reason', () => {
    const base = request({ [stableKey(goals[0])]: [row([goals[1]])] });
    const session = createGoalGraphSession(base);
    const event = nextEvent(session);
    expect(event.kind).toBe('advanced');
    if (event.kind !== 'advanced' || event.event?.kind !== 'row') throw Error('Expected row event');
    const before = session.diagnostics().revision;
    const graph = session.freeze('search-stop').graph;
    expect(graph.enumeration).toBe('bounded');
    expect(graph.caps).toEqual([]);
    expect(graph.alternatives).toHaveLength(1);
    expect(session.diagnostics().termination).toBe('search-stop');
    expect(session.diagnostics().revision).toBe(before);
    expect(() => session.advance()).toThrow('frozen');
    expect(() =>
      session.observeSupply({ symbolicProgram: session.symbolicProgram, graphNamespace: graph.namespace, epoch: 0, entries: [] }),
    ).toThrow('running');
    const pending = createGoalGraphSession(base);
    expect(() => pending.freeze('grounding-terminal')).toThrow('pending');
  });
});
