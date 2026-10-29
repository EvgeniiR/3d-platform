import { describe, expect, it } from 'vitest';
import { appLocale, setAppLocale } from '../../i18n/locale';
import { application, GOAL, graphRule, q, R, ref, X } from './core.testSupport';
import { createFiniteCompetitionSession, type FiniteCompetitionSession, type FiniteSessionOptions } from './finiteCompetitionSession';
import { finiteCatalogueData, createFinitePlanCatalogue } from './finitePlanCatalogue';
import { createInferenceWorkspace, isOwnedInferenceWorkspace } from './inferenceWorkspace';
import { factKey, immutable, stableKey } from './identity';
import { costly, sessionFixture } from './finiteCompetitionSession.testSupport';
import { replay, replayAncestorProgram, searchLimits } from './replay';
import type { Claim, CompleteProofObjective } from './types';

function drain<Value>(session: FiniteCompetitionSession<Value>, supply = 64) {
  for (let i = 0; i < 100_000 && session.progress().state === 'running'; i++) session.advance(supply);
  expect(session.progress().state).not.toBe('running');
  return session.finish();
}
const wide = { profile: 'wide-plans-experiment-v1' } as const;

function declaredObjective(): CompleteProofObjective {
  const rated = new Map<string, boolean>();
  return {
    id: 'tiny-control-pool',
    incomplete: 'control-pool',
    rank(plan, proof) {
      const measured = !proof.applications.some(({ rule }) => rule === 'incidence.affine');
      rated.set(plan.id, measured);
      return { cost: plan.id === 'plan-000' ? 1 : 3, signature: plan.id, measured };
    },
    measurement: () => ({
      rated: rated.size,
      measured: [...rated.values()].filter(Boolean).length,
      unmeasured: [...rated.values()].filter((v) => !v).length,
      rejected: 0,
      unknown: [],
    }),
  };
}

/** Full raw-output fixtures retain the independent public replay verdict as their oracle. */
function outputFixture(extra: Claim) {
  const f = sessionFixture(1),
    plan = f.plans[0];
  f.rules[f.rules.findIndex(({ id }) => id === costly.kind)] = graphRule(costly, [R, R], [extra, GOAL], 6);
  const workspace = createInferenceWorkspace(plan.snapshot, f.request.context, f.rules, f.authority);
  workspace.intern({ kind: 'source.admit', source: 'edge' }, []);
  const r = workspace.fact(factKey(R))!;
  const root = workspace.intern(costly, [r, r])!;
  f.bindings[0] = {
    id: plan.id,
    source: {
      id: plan.id,
      workspace,
      roots: [{ fact: workspace.fact(factKey(GOAL))!, producers: [{ inference: root.edge.id, output: 1 }] }],
      depth: 4,
      graph: 'declared-complete',
      generation: 'complete',
    },
  };
  const admitted = application(plan.snapshot, { kind: 'source.admit', source: 'edge' }, [], [R]);
  const goalApp = application(plan.snapshot, costly, [ref(admitted), ref(admitted)], [extra, GOAL]);
  const independentlyChecked = replay(
    plan.snapshot,
    { root: ref(goalApp, 1), applications: [admitted.id, goalApp.id] },
    { [admitted.id]: admitted, [goalApp.id]: goalApp },
    f.rules,
    searchLimits(),
    f.authority,
    { context: f.request.context, goalPolicy: plan.goalPolicy },
  );
  const ancestorMembership = replayAncestorProgram(
    plan.snapshot,
    { root: ref(goalApp, 1), applications: [admitted.id, goalApp.id] },
    { [admitted.id]: admitted, [goalApp.id]: goalApp },
    f.rules,
    searchLimits(),
    f.authority,
    { context: f.request.context, goalPolicy: plan.goalPolicy },
  );
  return { ...f, independentlyChecked, ancestorMembership };
}

describe('one finite outer competition session', () => {
  it('keeps legacy24 unchanged and reaches a later complete explanation only through the named wide profile', () => {
    const legacy = sessionFixture();
    expect(legacy.legacy().status).toBe('invalid-input');
    const conservative = sessionFixture(25, { gapsUntilLast: true });
    const limited = drain(createFiniteCompetitionSession(conservative.request, conservative.catalogue(), { profile: 'conservative-v1' }));
    expect(limited.status).toBe('proved');
    expect(limited.outerCompletion).toMatchObject({
      verdict: 'bounded-best-found',
      extraction: 'incomplete',
      publication: 'incomplete',
      progress: { inventory: 25, openings: 24, evaluated: 24, retained: 24, scheduleAllowance: 24 },
    });
    expect(limited.outerCompletion.progress.coverage.at(-1)).toMatchObject({
      id: 'plan-024',
      status: 'unopened',
      reason: 'schedule-allowance',
    });
    const expanded = sessionFixture(25, { gapsUntilLast: true });
    expect(expanded.snapshots.map((snapshot) => snapshot.constructors?.entries.length)).toEqual([0, 1]);
    const result = drain(createFiniteCompetitionSession(expanded.request, expanded.catalogue(), wide));
    expect(result.status).toBe('proved');
    if (result.status !== 'proved') throw Error(result.status);
    expect(result.planId).toBe('plan-024');
    expect(result.selection?.finalization?.incomplete).toHaveLength(24);
    expect(result.outerCompletion).toMatchObject({
      verdict: 'exact-optimum-in-declared-catalogue',
      scope: 'declared-catalogue',
      policy: { authority: 'enrolled-teaching', status: 'complete' },
      progress: { inventory: 25, openings: 25, evaluated: 25, retained: 25 },
    });
    expect(new Set(result.outerCompletion.progress.coverage.map(({ contextGroup }) => contextGroup)).size).toBe(2);
    const lastAttempt = result.attempts.at(-1)!;
    expect(result.proof).not.toBe(lastAttempt.found.status === 'proved' ? lastAttempt.found.proof : undefined);
  });

  it.each([1, 2, 7, 64])('preserves the active child and cumulative work across supplies and resident pages (supply=%i)', (supply) => {
    const f = sessionFixture(25, { gapsUntilLast: true });
    const result = drain(createFiniteCompetitionSession(f.request, f.catalogue(), { ...wide, pageSize: 1 }), supply);
    const reference = sessionFixture(25, { gapsUntilLast: true });
    const full = drain(createFiniteCompetitionSession(reference.request, reference.catalogue(), { ...wide, pageSize: 24 }));
    expect(result.status).toBe('proved');
    expect(result.outerCompletion.progress.extraction).toEqual(full.outerCompletion.progress.extraction);
    expect(result.outerCompletion.progress.evaluated).toBe(25);
    if (result.status === 'proved' && full.status === 'proved') {
      expect([result.planId, result.value, result.selection?.score]).toEqual([full.planId, full.value, full.selection?.score]);
      expect(result.proof.root).toEqual(full.proof.root);
    }
  });

  it('matches legacy finite value, ranking and actual finalization for at most24 entries', () => {
    const f = sessionFixture(8, { gapsUntilLast: true });
    const expected = f.legacy();
    const actual = drain(createFiniteCompetitionSession(f.request, f.catalogue(), wide));
    expect(actual.status).toBe(expected.status);
    if (actual.status === 'proved' && expected.status === 'proved') {
      expect([actual.planId, actual.value, actual.selection, actual.finalized, actual.proof]).toEqual([
        expected.planId,
        expected.value,
        expected.selection,
        expected.finalized,
        expected.proof,
      ]);
    }
  });

  it('preserves repeated premise roles and the complete raw output slots through the shared session publisher', () => {
    const f = outputFixture(X);
    expect(f.independentlyChecked.ok, f.independentlyChecked.ok ? undefined : f.independentlyChecked.error).toBe(true);
    const result = drain(createFiniteCompetitionSession(f.request, f.catalogue(), wide));
    expect(result.status).toBe('proved');
    if (result.status !== 'proved') throw Error(result.status);
    expect(result.proof.root.output).toBe(1);
    const app = result.proof.applications.find(({ id }) => id === result.proof.root.app)!;
    expect(app.outputs).toHaveLength(2);
    expect(app.premises).toHaveLength(2);
    expect(app.premises[0]).toEqual(app.premises[1]);
  });

  it('excludes a mathematically valid repeated cooutput from its declared finite ancestor language', () => {
    const f = outputFixture(R);
    expect(f.independentlyChecked.ok).toBe(true);
    expect(f.ancestorMembership).toMatchObject({ ok: false, error: 'Conclusion depends on itself' });
    const result = drain(createFiniteCompetitionSession(f.request, f.catalogue(), wide));
    expect(result.status).toBe('not-found');
    expect(result.outerCompletion.verdict).toBe('exhausted-no-admissible-proof-in-declared-catalogue');
    expect(result.outerCompletion.progress.evaluated).toBe(0);
  });

  it('keeps unsupported inner graph/depth and oversized outer metadata out of exact completion', () => {
    const graph = sessionFixture(1, { supportCounts: [1, 25] });
    const unsupported = drain(createFiniteCompetitionSession(graph.request, graph.catalogue(), wide));
    expect(unsupported.outerCompletion).toMatchObject({ verdict: 'inconclusive', extraction: 'unsupported', checking: 'unsupported' });
    const depth = sessionFixture(1);
    if (!('source' in depth.bindings[0])) throw Error('fixture');
    depth.bindings[0] = { id: depth.plans[0].id, source: { ...depth.bindings[0].source, depth: 25 } };
    expect(() => depth.catalogue()).toThrow('source language');
    const roots = sessionFixture(1);
    if (!('source' in roots.bindings[0])) throw Error('fixture');
    roots.bindings[0] = {
      id: roots.plans[0].id,
      source: { ...roots.bindings[0].source, roots: Array.from({ length: 4097 }, () => ({ fact: 0 })) },
    };
    expect(() => roots.catalogue()).toThrow('root envelope');
  });

  it('invalidates the global pool on a later retained value even when it would lose ranking', () => {
    const f = sessionFixture();
    const read = f.request.readValue;
    Object.assign(f.request, {
      readValue: (plan: (typeof f.plans)[number], claim: Parameters<typeof read>[1]) =>
        plan.id === 'plan-024' ? q('4') : read(plan, claim),
    });
    const result = drain(createFiniteCompetitionSession(f.request, f.catalogue(), wide));
    expect(result.status).toBe('invalid-input');
    expect('reason' in result && result.reason).toBe('inconsistent-plans');
    expect(result.outerCompletion.verdict).toBe('inconclusive');
    expect(result.outerCompletion.valueAgreement).toBe('inconsistent');
    expect(f.finalizations()).toBe(0);
  });

  it('keeps the later render-refused unpriced control-pool measurement effect', () => {
    const f = sessionFixture(25, { firstCostly: true, lastUnpriced: true, rejectLastRender: true });
    Object.assign(f.request, { teaching: undefined, completeObjective: declaredObjective() });
    const result = drain(createFiniteCompetitionSession(f.request, f.catalogue(), wide));
    expect(result.status).toBe('proved');
    if (result.status !== 'proved') throw Error(result.status);
    expect(result.planId).not.toBe('plan-000');
    expect(result.selection?.measurement).toMatchObject({ ranking: 'control-fallback', rated: 25, measured: 24, unmeasured: 1 });
    expect(result.outerCompletion.progress.retained).toBe(24);
    expect(result.outerCompletion.policy.authority).toBe('declared-callback');
  });

  it('uses global score, signature and stable plan identity across pages rather than page order', () => {
    const f = sessionFixture(25);
    const ordered = [...f.plans];
    // Equal genuine certificates: only the objective signature and then original ID decide.
    for (let i = 0; i < f.plans.length; i++) {
      const source = f.bindings[0];
      if (!('source' in source)) throw Error('fixture');
      f.plans[i] = { ...ordered[0], id: ordered[i].id, searchPriority: i };
      f.bindings[i] = { id: ordered[i].id, source: { ...source.source, id: ordered[i].id } };
    }
    Object.assign(f.request, {
      teaching: undefined,
      completeObjective: {
        id: 'signature-then-ID',
        rank: (plan: (typeof f.plans)[number]) => ({ cost: 7, signature: plan.id === 'plan-024' ? 'a' : 'z', measured: true }),
      },
    });
    const result = drain(createFiniteCompetitionSession(f.request, f.catalogue(), { ...wide, pageSize: 1 }));
    expect(result.status === 'proved' && result.planId).toBe('plan-024');
    const tied = sessionFixture(25);
    for (let i = 0; i < tied.plans.length; i++) {
      const source = tied.bindings[0];
      if (!('source' in source)) throw Error('fixture');
      const id = tied.plans[i].id;
      tied.plans[i] = { ...tied.plans[0], id, searchPriority: -i };
      tied.bindings[i] = { id, source: { ...source.source, id } };
    }
    Object.assign(tied.request, {
      teaching: undefined,
      completeObjective: { id: 'equal-score-signature', rank: () => ({ cost: 7, signature: 'same' }) },
    });
    tied.plans.reverse();
    tied.bindings.reverse();
    const tie = drain(createFiniteCompetitionSession(tied.request, tied.catalogue(), wide));
    expect(tie.status === 'proved' && tie.planId).toBe('plan-000');
  });

  it('distinguishes an empty exact finite language from a real support stopped by zero evaluations', () => {
    const empty = sessionFixture(1);
    if (!('source' in empty.bindings[0])) throw Error('fixture');
    empty.bindings[0] = { id: empty.plans[0].id, source: { ...empty.bindings[0].source, roots: [] } };
    const exhausted = drain(createFiniteCompetitionSession(empty.request, empty.catalogue(), { ...wide, limits: { evaluations: 0 } }));
    expect(exhausted.outerCompletion).toMatchObject({
      verdict: 'exhausted-no-admissible-proof-in-declared-catalogue',
      progress: { evaluated: 0 },
    });
    const nonempty = sessionFixture(1);
    const bounded = drain(createFiniteCompetitionSession(nonempty.request, nonempty.catalogue(), { ...wide, limits: { evaluations: 0 } }));
    expect(bounded.outerCompletion.verdict).toBe('inconclusive');
    expect(bounded.outerCompletion.progress.stops.some((s) => s.includes('evaluations'))).toBe(true);
  });

  it('rejects changed producer callbacks before enrolment and a foreign construction snapshot despite equal numeric values', () => {
    const callback = sessionFixture(2);
    Object.assign(callback.rules[0], { propose: function* () {} });
    expect(() => callback.catalogue()).toThrow('producer frame');
    const foreign = sessionFixture(2);
    const own = foreign.bindings[0];
    if (!('source' in own)) throw Error('fixture');
    Object.assign(foreign.plans[0], { snapshot: foreign.snapshots[1] });
    expect(() => foreign.catalogue()).toThrow('source');
    const alias = sessionFixture(2);
    Object.assign(alias.plans[0], { snapshot: immutable({ ...alias.plans[0].snapshot }) });
    expect(() => alias.catalogue()).toThrow('snapshot ownership');
  });

  it('does not refill cumulative evaluations after24 opened children', () => {
    const f = sessionFixture();
    const result = drain(createFiniteCompetitionSession(f.request, f.catalogue(), { ...wide, limits: { evaluations: 24 } }));
    expect(result.outerCompletion).toMatchObject({ verdict: 'bounded-best-found', progress: { openings: 25, evaluated: 24 } });
    expect(result.outerCompletion.progress.coverage.at(-1)?.status).toBe('inconclusive');
    expect(result.outerCompletion.progress.stops.some((s) => s.includes('evaluations'))).toBe(true);
  });

  it('charges candidate257 to the same256-evaluation ledger after24 completed children', () => {
    const f = sessionFixture(25, { supportCounts: [10, 17] });
    const result = drain(createFiniteCompetitionSession(f.request, f.catalogue(), wide));
    expect(result.outerCompletion).toMatchObject({
      verdict: 'bounded-best-found',
      progress: { openings: 25, evaluated: 256, retained: 256 },
    });
    expect(result.outerCompletion.progress.coverage.slice(0, 24).every(({ status }) => status === 'complete')).toBe(true);
    expect(result.outerCompletion.progress.coverage.at(-1)?.status).toBe('inconclusive');
    expect(result.outerCompletion.progress.extraction.emissions).toBe(257);
  });

  it('debits aggregate child extraction deltas once and keeps a resource stop sticky', () => {
    const f = sessionFixture(25);
    const session = createFiniteCompetitionSession(f.request, f.catalogue(), { ...wide, aggregateExtractionLimits: { work: 100 } });
    const result = drain(session, 1);
    expect(result.outerCompletion.progress.extraction.work).toBeLessThanOrEqual(100);
    expect(result.outerCompletion.progress.evaluated).toBeLessThan(25);
    expect(result.outerCompletion.progress.stops.some((s) => s.includes('work'))).toBe(true);
    expect(result.outerCompletion.verdict).toBe('bounded-best-found');
    expect(() => session.advance()).toThrow('closed');
  });

  it('keeps missing sources and prefix generation outside exact outer completion', () => {
    const f = sessionFixture(3);
    f.bindings[2] = { id: 'plan-002', pending: 'missing-source', reason: 'No current checked source' };
    Object.assign(f.frame, { generation: 'prefix' });
    const result = drain(createFiniteCompetitionSession(f.request, f.catalogue(), wide));
    expect(result.outerCompletion).toMatchObject({ verdict: 'bounded-best-found', source: 'incomplete', generation: 'incomplete' });
    expect(result.outerCompletion.progress.coverage.at(-1)).toMatchObject({ id: 'plan-002', status: 'missing-source' });
  });

  it.each(['callback', 'nested-rule', 'source-method', 'plan-order', 'context', 'locale'] as const)(
    'latches changed %s identity through resume',
    (change) => {
      const locale = appLocale();
      try {
        const f = sessionFixture(3, { nestedMetadata: change === 'nested-rule' });
        const session = createFiniteCompetitionSession(f.request, f.catalogue(), wide);
        session.advance(1);
        if (change === 'callback') Object.assign(f.request, { finalize: () => null });
        if (change === 'nested-rule') {
          const discovery = f.rules[0].discovery;
          if (!discovery || discovery.kind !== 'fact-shapes') throw Error('fixture');
          (discovery.shapes as string[]).push('distance-sq');
        }
        if (change === 'source-method' && 'source' in f.bindings[0])
          Object.assign(f.bindings[0].source.workspace, { fork: () => f.bindings[0] });
        if (change === 'plan-order') f.plans.reverse();
        if (change === 'context') Object.assign(f.request, { context: { ...f.request.context, method: 'volume' } });
        if (change === 'locale') setAppLocale(locale === 'en' ? 'ru' : 'en');
        expect(session.advance(1).state).toBe('interrupted');
        expect(session.finish().outerCompletion.verdict).toBe('inconclusive');
        expect(() => session.advance(1)).toThrow('closed');
      } finally {
        setAppLocale(locale);
      }
    },
  );

  it.each(['profile-getter', 'limit-getter', 'hidden-property'] as const)(
    'rejects resumed option %s without executing substituted getters',
    (change) => {
      const f = sessionFixture(2);
      const options: FiniteSessionOptions = { ...wide, limits: { evaluations: 256 } };
      const session = createFiniteCompetitionSession(f.request, f.catalogue(), options);
      session.advance(1);
      let reads = 0;
      if (change === 'profile-getter')
        Object.defineProperty(options, 'profile', {
          get: () => {
            reads++;
            return wide.profile;
          },
        });
      if (change === 'limit-getter')
        Object.defineProperty(options.limits!, 'evaluations', {
          get: () => {
            reads++;
            return 256;
          },
        });
      if (change === 'hidden-property') Object.defineProperty(options, Symbol('late'), { value: 1, enumerable: false });
      expect(session.advance(1).state).toBe('interrupted');
      expect(reads).toBe(0);
      expect(session.finish().outerCompletion.verdict).toBe('inconclusive');
    },
  );

  it('makes cancellation/finalization terminal and progress carries no public incumbent', () => {
    const f = sessionFixture(3),
      session = createFiniteCompetitionSession(f.request, f.catalogue(), wide);
    expect(session.advance(1)).not.toHaveProperty('winner');
    session.cancel();
    expect(() => session.advance()).toThrow('closed');
    const result = session.finish();
    expect(session.finish()).toBe(result);
    expect(() => session.cancel()).toThrow('finalized');
  });

  it('bounds resource options before copying and keeps the catalogue ledger private', () => {
    const f = sessionFixture(3),
      catalogue = f.catalogue();
    const data = finiteCatalogueData(catalogue, f.request);
    expect(Object.isFrozen(data)).toBe(true);
    expect(Object.isFrozen(data.bindings)).toBe(true);
    expect(Object.isFrozen(data.guardAccounting())).toBe(true);
    const before = stableKey(data.guardAccounting());
    const cyclic: { extra?: unknown } = {};
    cyclic.extra = cyclic;
    expect(() => createFiniteCompetitionSession(f.request, catalogue, { ...wide, extra: cyclic } as FiniteSessionOptions)).toThrow(
      'option shape',
    );
    const inherited = sessionFixture(25);
    Object.assign(inherited.request, { candidateBudget: 25 });
    expect(() =>
      createFiniteCompetitionSession(inherited.request, inherited.catalogue(), { profile: '__proto__' } as unknown as FiniteSessionOptions),
    ).toThrow('profile');
    expect(stableKey(data.guardAccounting())).not.toBe(before);
  });

  it.each(['iterator', 'entries', 'binding-iterator', 'root-iterator'] as const)(
    'rejects caller-owned data vector %s callbacks before iteration',
    (change) => {
      const f = sessionFixture(2);
      let calls = 0;
      const spy = () => {
        calls++;
        return [][Symbol.iterator]();
      };
      if (change === 'iterator') Object.defineProperty(f.plans, Symbol.iterator, { value: spy });
      if (change === 'entries') Object.defineProperty(f.plans, 'entries', { value: spy });
      if (change === 'binding-iterator') Object.defineProperty(f.bindings, Symbol.iterator, { value: spy });
      if (change === 'root-iterator') {
        if (!('source' in f.bindings[0])) throw Error('fixture');
        Object.defineProperty(f.bindings[0].source.roots, Symbol.iterator, { value: spy });
      }
      expect(() => f.catalogue()).toThrow('data array');
      expect(calls).toBe(0);
    },
  );

  it('rejects structural source impostors, foreign snapshots, duplicate/reordered membership and getters without execution', () => {
    const fake = sessionFixture(2);
    const binding = fake.bindings[0];
    if (!('source' in binding)) throw Error('fixture');
    const actual = binding.source.workspace;
    const impostor = { ...actual, authorized: true, matches: () => true };
    expect(isOwnedInferenceWorkspace(impostor)).toBe(false);
    fake.bindings[0] = { id: binding.id, source: { ...binding.source, workspace: impostor } };
    expect(() => fake.catalogue()).toThrow('genuine current source');
    const foreign = sessionFixture(2);
    foreign.bindings.reverse();
    expect(() => foreign.catalogue()).toThrow('ordered');
    const duplicate = sessionFixture(2);
    Object.assign(duplicate.plans[1], { id: duplicate.plans[0].id });
    expect(() => duplicate.catalogue()).toThrow('ordered');
    const getter = sessionFixture(2);
    let calls = 0;
    Object.defineProperty(getter.request, 'finalize', {
      get: () => {
        calls++;
        return undefined;
      },
    });
    expect(() => getter.catalogue()).toThrow('getters');
    expect(calls).toBe(0);
    expect(() => createFinitePlanCatalogue(sessionFixture(2).request, { id: 'foreign', frame: getter.frame, bindings: [] })).toThrow();
  });
});
