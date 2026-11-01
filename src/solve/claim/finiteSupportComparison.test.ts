import { describe, expect, it } from 'vitest';
import { FIGURE_AUTHORITY } from '../rules/figureSources';
import { EXPLANATION_PROFILE_RULES } from './explanationProfile';
import { explanationProfileFixture } from './explanationProfile.testSupport';
import { ordinaryRenderPlan, type CompetitionPlan } from './competition';
import { fixtureAuthority as authority, GOAL, graphRule, R, source, world, X, semanticRender, gapSteps } from './core.testSupport';
import { factKey, freezeSnapshot, stableKey } from './identity';
import type { InferenceEdge, InferenceSupportRef } from './inferenceExtraction';
import { createInferenceWorkspace } from './inferenceWorkspace';
import { finitePolicyOracle, FiniteOracleInterruption, type FiniteSupportDomain } from './inferencePolicyOracle.testSupport';
import { compareFiniteSupportPolicies, priceRawSupportOccurrences } from './finiteSupportComparison.testSupport';
import { PILOT_PROOF_CONTEXT as context } from './policy';
import { finalizePresentation, presentationGaps } from './presentationFinalize';
import { teachingObjective } from './teachingObjective';
import type { CompleteProofObjective, ReplayedProof, RuleBinding } from './types';

const a: RuleBinding = { kind: 'distance.perpendicular', point: 'D', foot: 'A', plane: 'base' };
const b: RuleBinding = { kind: 'distance.zero', point: 'D', plane: 'base' };
const u: RuleBinding = { kind: 'incidence.affine', point: 'A', carrier: { kind: 'line', line: ['A', 'C'] } };
const rootRule = (proof: ReplayedProof) => proof.applications.find((app) => app.id === proof.root.app)!.rule;
const all: FiniteSupportDomain = { id: 'all', classify: () => ({ status: 'complete', member: true }) };

/** Injected checked rules isolate policy bookkeeping; replay, teaching objective, school render and P03 are real. */
function fixture(renderRejected = false, gapped = false, rejected = false, omitB = false) {
  const snapshot = freezeSnapshot({
    ...world(),
    points: Object.fromEntries(Object.entries(world().points).map(([id, point]) => [id, { ...point, name: id }])),
  });
  const rules = [source(), graphRule(a, [R], [GOAL], 6), graphRule(b, [R], [GOAL], 2), graphRule(u, [R], [GOAL], 98)];
  const workspace = createInferenceWorkspace(snapshot, context, rules, authority);
  workspace.intern({ kind: 'source.admit', source: 'edge' }, []);
  for (const binding of [a, b, u].filter((binding) => !omitB || binding !== b)) workspace.intern(binding, [workspace.fact(factKey(R))!]);
  const plan: CompetitionPlan = {
    id: 'comparison',
    snapshot,
    rules,
    goal: (claim) => factKey(claim) === factKey(GOAL),
    goalPolicy: { id: 'accept', accept: () => true },
    renderPolicy: {
      id: 'comparison-render',
      split(block) {
        if (renderRejected && block.applications.some((app) => app.rule === u.kind)) throw Error('Unpriced render refusal');
        return [block.applications.map((app) => app.id)];
      },
    },
  };
  const current = {
    workspace,
    plan,
    authority,
    fact: workspace.fact(factKey(GOAL))!,
    finalize(current: Pick<CompetitionPlan, 'snapshot'>, proof: ReplayedProof, renderPlan: Parameters<typeof ordinaryRenderPlan>[0]) {
      const rendered = semanticRender(
        current.snapshot,
        proof,
        ordinaryRenderPlan(renderPlan),
        () => ({
          title: 'Distance',
          lines: gapped && rootRule(proof) === a.kind ? ['The distance follows.'] : ['d=1'],
          note: 'Finite policy comparison.',
          cues: [{ kind: 'point', at: proof.points.D, color: 'result' }],
          uses: ['A', 'B', 'C', 'D'],
        }),
        { A: 'A', B: 'B', C: 'C', D: 'D' },
      );
      return finalizePresentation(
        { rendered, solution: { steps: rejected && rootRule(proof) === a.kind ? [] : gapSteps(rendered.steps, gapped && rootRule(proof) === a.kind) } },
        proof,
        current.snapshot,
      );
    },
    gaps: presentationGaps,
  };
  const grammar: FiniteSupportDomain = {
    id: 'without-u',
    classify: (support) => ({ status: 'complete', member: workspace.edges[support.node.inference].rule !== u.kind }),
  };
  const weight = (edge: InferenceEdge) => (workspace.edges[edge.id].rule === 'source.admit' ? 0 : 1);
  return { current, grammar, weight };
}
function objective(measuredFirst = false, equal = false): CompleteProofObjective {
  const rated = new Map<string, boolean>();
  return {
    id: 'comparison-objective',
    incomplete: measuredFirst ? 'measured-first' : 'control-pool',
    rank: (_plan, proof) => {
      const rule = rootRule(proof),
        measured = rule !== u.kind;
      rated.set(stableKey(proof.root), measured);
      return { cost: equal ? 1 : rule === a.kind ? 1 : rule === b.kind ? 3 : measuredFirst ? 1e9 + 99 : 99, signature: rule, measured };
    },
    measurement: () => ({
      rated: rated.size,
      measured: [...rated.values()].filter(Boolean).length,
      unmeasured: [...rated.values()].filter((value) => !value).length,
      rejected: 0,
      unknown: [],
    }),
  };
}
const exactPool = <F>(result: ReturnType<typeof finitePolicyOracle<F>>) => {
  if (result.status !== 'complete') throw Error(`Expected complete policy pool: ${result.reason}`);
  return result;
};

// These compare native policies over actual workspace certificates, not an invented additive C recurrence.
describe('finite raw-tree and full/restricted current-policy comparison', () => {
  it.each([false, true])(
    'excludes the outside-grammar unpriced ledger witness only from restricted C (render rejection=%s)',
    (renderRejected) => {
      const f = fixture(renderRejected);
      let factories = 0;
      const comparison = compareFiniteSupportPolicies({
        ...f,
        domain: f.grammar,
        current: {
          ...f.current,
          objective: () => {
            factories++;
            return objective();
          },
        },
      });
      const full = exactPool(comparison.full),
        restricted = exactPool(comparison.restricted);
      expect(factories).toBe(2);
      expect(full.controlFallback).toBe(true);
      expect(rootRule(full.winner!.proof)).toBe(b.kind);
      expect(restricted.controlFallback).toBe(false);
      expect(rootRule(restricted.winner!.proof)).toBe(a.kind);
      expect(restricted.domain).toEqual({ id: 'without-u', admitted: 2, excluded: 1 });
      expect(comparison.tree).toMatchObject({ status: 'complete', minimum: 1 });
      expect(comparison.tree.rows).toHaveLength(2);
      if (renderRejected) expect(full.rejected).toMatchObject([{ stage: 'render' }]);
    },
  );

  it.each(['full-finalizer', 'restricted-classifier'] as const)(
    'rejects graph growth from a %s before returning a cross-domain optimum',
    (phase) => {
      const f = fixture(false, false, false, true);
      const workspace = f.current.workspace;
      const original = workspace.edges;
      let classifications = 0;
      const addRoute = () => workspace.intern(b, [workspace.fact(factKey(R))!]);
      expect(() =>
        compareFiniteSupportPolicies({
          ...f,
          current: {
            ...f.current,
            finalize(...args) {
              if (phase === 'full-finalizer') addRoute();
              return f.current.finalize(...args);
            },
          },
          domain: {
            ...f.grammar,
            classify(support) {
              classifications++;
              if (phase === 'restricted-classifier') addRoute();
              return f.grammar.classify(support);
            },
          },
        }),
      ).toThrow('Finite comparison workspace domain changed');
      expect(workspace.edges).not.toBe(original);
      expect(workspace.edges).toHaveLength(4);
      if (phase === 'full-finalizer') expect(classifications).toBe(0);
    },
  );

  it('uses one captured configuration when a full callback replaces the caller request and seam fields', () => {
    const f = fixture();
    const current = { ...f.current, evaluations: 64, objective: () => objective() };
    const originalFinalize = current.finalize;
    const request = {
      current,
      domain: { ...f.grammar },
      weight: (edge: InferenceEdge): number | undefined => f.weight(edge),
      treeLimits: { depth: 24 },
    };
    current.finalize = (...args) => {
      current.plan = { ...current.plan, goal: () => false };
      current.fact = current.workspace.fact(factKey(R))!;
      current.authority = { validate: () => false };
      current.objective = () => {
        throw Error('Replacement objective must not run');
      };
      current.finalize = () => {
        throw Error('Replacement formatter must not run');
      };
      current.evaluations = 0;
      request.domain.classify = () => ({ status: 'complete', member: false });
      request.weight = () => undefined;
      request.treeLimits.depth = 0;
      return originalFinalize(...args);
    };
    const comparison = compareFiniteSupportPolicies(request);
    expect(rootRule(exactPool(comparison.full).winner!.proof)).toBe(b.kind);
    expect(rootRule(exactPool(comparison.restricted).winner!.proof)).toBe(a.kind);
    expect(comparison.tree).toMatchObject({ status: 'complete', minimum: 1 });
    expect(comparison.tree.rows).toHaveLength(2);
  });

  it('captures typed inherited request and plan fields instead of dropping them through object spread', () => {
    const f = fixture();
    const plan = Object.create(f.current.plan) as typeof f.current.plan;
    const prototype = { ...f.current, plan, objective: () => objective() };
    const current = Object.create(prototype) as typeof prototype;
    class Domain {
      readonly id = 'prototype-domain';
      classify(support: InferenceSupportRef) {
        return f.grammar.classify(support);
      }
    }
    const comparison = compareFiniteSupportPolicies({ ...f, current, domain: new Domain() });
    expect(rootRule(exactPool(comparison.full).winner!.proof)).toBe(b.kind);
    expect(rootRule(exactPool(comparison.restricted).winner!.proof)).toBe(a.kind);
    expect(comparison.tree).toMatchObject({ status: 'complete', minimum: 1 });
  });

  it('retains measured-first, actual P03 gap/refusal tiering and exact signature ties', () => {
    for (const [gapped, rejected] of [
      [false, false],
      [true, false],
      [false, true],
    ]) {
      const f = fixture(false, gapped, rejected);
      const comparison = compareFiniteSupportPolicies({
        ...f,
        domain: f.grammar,
        current: { ...f.current, objective: () => objective(true) },
      });
      const full = exactPool(comparison.full),
        restricted = exactPool(comparison.restricted);
      expect(full.controlFallback).toBe(false);
      expect(rootRule(full.winner!.proof)).toBe(gapped || rejected ? b.kind : a.kind);
      expect(rootRule(restricted.winner!.proof)).toBe(gapped || rejected ? b.kind : a.kind);
      expect(comparison.tree).toMatchObject({ status: 'complete', minimum: 1 });
      if (rejected) expect(restricted.rejected).toMatchObject([{ stage: 'publication' }]);
    }
    const f = fixture();
    const tied = compareFiniteSupportPolicies({
      ...f,
      domain: f.grammar,
      current: { ...f.current, objective: () => objective(true, true) },
    });
    const restricted = exactPool(tied.restricted);
    expect(restricted.publishable.map((row) => row.signature)).toEqual([a.kind, b.kind].sort());
    expect(restricted.winner!.signature).toBe([a.kind, b.kind].sort()[0]);
  });

  it('also compares fresh actual teachingObjective instances over the same checked finite certificates', () => {
    const f = fixture();
    const current = {
      ...f.current,
      objective: () => teachingObjective({ context, registry: f.current.workspace.registry, plans: [f.current.plan] }),
    };
    const comparison = compareFiniteSupportPolicies({ ...f, current, domain: f.grammar });
    const direct = exactPool(finitePolicyOracle({ ...current, supportDomain: f.grammar }));
    expect(exactPool(comparison.restricted).winner!.proof.root).toEqual(direct.winner!.proof.root);
    expect(exactPool(comparison.restricted).winner!.score).toBe(direct.winner!.score);
    expect(exactPool(comparison.full).evaluated).toBe(3);
  });

  it('compares the native tetrahedron certificate through original rules, source authority, teaching and P03', () => {
    const native = explanationProfileFixture();
    const { snapshot } = native.request;
    const workspace = createInferenceWorkspace(snapshot, context, EXPLANATION_PROFILE_RULES, FIGURE_AUTHORITY);
    for (const app of native.apps) {
      const premises = app.premises.map((ref) => workspace.fact(ref.fact)!);
      expect(premises.every((id) => id !== undefined)).toBe(true);
      expect(workspace.intern(app.binding, premises)).not.toBeNull();
    }
    const rootClaim = native.root.outputs[native.request.candidate.root.output];
    const plan: CompetitionPlan = {
      id: 'native-tetrahedron',
      snapshot,
      rules: EXPLANATION_PROFILE_RULES,
      goal: (claim) => factKey(claim) === factKey(rootClaim),
      goalPolicy: { id: 'native-accept', accept: () => true },
      renderPolicy: { id: 'native-whole', split: (block) => [block.applications.map((app) => app.id)] },
    };
    const weights: Readonly<Record<string, number>> = {
      'source.admit': 0,
      'definition.box': 1,
      'incidence.definition': 1,
      'incidence.line-in-plane': 1,
      'perpendicular.two-directions': 1,
      'distance.perpendicular': 1,
      'metric.pythagoras': 2,
      'metric.pythagoras-converse': 3,
    };
    const current = {
      workspace,
      plan,
      authority: FIGURE_AUTHORITY,
      fact: workspace.fact(factKey(rootClaim))!,
      objective: () => teachingObjective({ context, registry: workspace.registry, plans: [plan] }),
      finalize(current: Pick<CompetitionPlan, 'snapshot'>, proof: ReplayedProof, renderPlan: Parameters<typeof ordinaryRenderPlan>[0]) {
        const rendered = semanticRender(
          current.snapshot,
          proof,
          ordinaryRenderPlan(renderPlan),
          () => ({
            title: 'Distance',
            lines: ['d=12'],
            note: 'Native primitive certificate.',
            cues: [
              { kind: 'point', at: proof.points.D, color: 'result' },
              { kind: 'point', at: proof.points.A, color: 'result' },
            ],
            uses: ['A', 'B', 'C', 'D'],
          }),
          { A: 'A', B: 'B', C: 'C', D: 'D' },
        );
        return finalizePresentation({ rendered, solution: { steps: [...rendered.steps] } }, proof, current.snapshot);
      },
      gaps: presentationGaps,
    };
    const comparison = compareFiniteSupportPolicies({ current, domain: all, weight: (edge) => weights[workspace.edges[edge.id].rule] });
    const full = exactPool(comparison.full),
      restricted = exactPool(comparison.restricted);
    expect(full.rejected).toEqual([]);
    expect(restricted.rejected).toEqual([]);
    expect(full.winner!.gaps).toEqual([]);
    expect(restricted.winner!.proof.root).toEqual(full.winner!.proof.root);
    expect(restricted.winner!.score).toBe(full.winner!.score);
    expect(restricted.winner!.finalized.derivation.coverage.checked).toBeGreaterThan(0);
    expect(comparison.tree).toMatchObject({ status: 'complete', minimum: 17 });
    const uniquePrice = restricted.winner!.proof.applications.reduce((sum, app) => sum + weights[app.rule], 0);
    expect(uniquePrice).toBe(15);
  });

  it('preserves the native box full co-output bundle and the unchanged S0 arity stop', () => {
    const native = explanationProfileFixture({ mode: 'scalar' });
    const { snapshot } = native.request;
    const workspace = createInferenceWorkspace(snapshot, context, EXPLANATION_PROFILE_RULES, FIGURE_AUTHORITY);
    for (const app of native.apps)
      expect(
        workspace.intern(
          app.binding,
          app.premises.map((ref) => workspace.fact(ref.fact)!),
        ),
      ).not.toBeNull();
    const rootClaim = native.root.outputs[native.request.candidate.root.output];
    expect(Math.max(...workspace.edges.map((edge) => edge.outputs.length))).toBe(70);
    const result = compareFiniteSupportPolicies({
      current: {
        workspace,
        authority: FIGURE_AUTHORITY,
        fact: workspace.fact(factKey(rootClaim))!,
        plan: {
          id: 'native-box',
          snapshot,
          goalPolicy: { id: 'native-accept', accept: () => true },
          goal: (claim) => factKey(claim) === factKey(rootClaim),
        },
        finalize: (_plan, proof) => proof,
        gaps: () => [],
      },
      domain: all,
      weight: () => 1,
    });
    expect(result.full).toMatchObject({ status: 'inconclusive', reason: 'enumeration', enumeration: { limit: 'arity' } });
    expect(result.restricted).toMatchObject({ status: 'inconclusive', reason: 'enumeration', enumeration: { limit: 'arity' } });
    expect(result.tree.status).toBe('inconclusive');
    expect('minimum' in result.tree).toBe(false);
  });

  it('prices repeated ordered producer roles before materialization, with zero source weight', () => {
    const snapshot = freezeSnapshot({
      ...world(),
      points: Object.fromEntries(Object.entries(world().points).map(([id, point]) => [id, { ...point, name: id }])),
    });
    const middle: RuleBinding = { kind: 'metric.pythagoras', at: 'A', a: 'B', b: 'C' };
    const rules = [source(), graphRule(middle, [R], [X]), graphRule(a, [X, X], [GOAL])];
    const workspace = createInferenceWorkspace(snapshot, context, rules, authority);
    workspace.intern({ kind: 'source.admit', source: 'edge' }, []);
    workspace.intern(middle, [workspace.fact(factKey(R))!]);
    const x = workspace.fact(factKey(X))!;
    workspace.intern(a, [x, x]);
    const plan: CompetitionPlan = {
      id: 'repeated',
      snapshot,
      rules,
      goal: (claim) => factKey(claim) === factKey(GOAL),
      goalPolicy: { id: 'accept', accept: () => true },
      renderPolicy: { id: 'whole', split: (block) => [block.applications.map((app) => app.id)] },
    };
    let atPricing: ReturnType<typeof workspace.statistics>['materialization'] | undefined;
    const comparison = compareFiniteSupportPolicies({
      current: { workspace, plan, authority, fact: workspace.fact(factKey(GOAL))!, finalize: (_plan, proof) => proof, gaps: () => [] },
      domain: all,
      weight: (edge) => {
        atPricing ??= workspace.statistics().materialization;
        expect(workspace.statistics().materialization).toEqual(atPricing);
        const rule = workspace.edges[edge.id].rule;
        return rule === 'source.admit' ? 0 : rule === middle.kind ? 2 : 1;
      },
    });
    // The full C lane materializes first; the restricted hook must not change its materialization counter.
    const checked = exactPool(comparison.restricted).winner!;
    expect(comparison.tree).toMatchObject({
      status: 'complete',
      minimum: 5,
      rows: [{ price: { status: 'exact', scalar: 5, occurrences: 5 } }],
    });
    expect(checked.proof.applications).toHaveLength(3);
    expect(
      checked.proof.applications.reduce((sum, app) => sum + (app.rule === 'source.admit' ? 0 : app.rule === middle.kind ? 2 : 1), 0),
    ).toBe(3);
    const root = checked.store[checked.proof.root.app];
    expect(root.premises[0].app).toBe(root.premises[1].app);
  });

  it('withholds a T minimum when the admitted grammar contains a support rejected by native replay', () => {
    const f = fixture();
    const comparison = compareFiniteSupportPolicies({
      ...f,
      domain: f.grammar,
      current: {
        ...f.current,
        plan: { ...f.current.plan, goalPolicy: { id: 'reject-a', accept: (_snapshot, proof) => rootRule(proof) !== a.kind } },
      },
    });
    expect(exactPool(comparison.restricted).rejected).toMatchObject([{ stage: 'replay' }]);
    expect(comparison.tree).toMatchObject({ status: 'inconclusive', reason: 'Admitted support failed native validation' });
    expect(comparison.tree.rows).toHaveLength(2);
    expect('minimum' in comparison.tree).toBe(false);
  });

  it('completes all classification and raw pricing before constructing the restricted objective', () => {
    const f = fixture();
    let classified = 0,
      priced = 0,
      created = false;
    const result = finitePolicyOracle({
      ...f.current,
      supportDomain: {
        id: 'ordered',
        classify(support) {
          expect(created).toBe(false);
          classified++;
          return f.grammar.classify(support);
        },
      },
      onAdmittedSupport() {
        expect(created).toBe(false);
        expect(classified).toBe(3);
        priced++;
      },
      objective() {
        expect(priced).toBe(2);
        created = true;
        return objective();
      },
    });
    expect(exactPool(result).evaluated).toBe(2);
  });

  it('does not turn unknown tree prices into exclusions from C or a claimed T minimum', () => {
    const f = fixture();
    const result = compareFiniteSupportPolicies({ ...f, domain: f.grammar, weight: () => undefined });
    expect(exactPool(result.restricted).evaluated).toBe(2);
    expect(result.tree.status).toBe('unpriced');
    expect('minimum' in result.tree).toBe(false);
  });

  it('classifies before objective creation, caps admitted evaluation before hooks, and preserves an empty domain', () => {
    const f = fixture();
    let objectives = 0,
      hooks = 0;
    const objectiveFactory = () => {
      objectives++;
      return objective();
    };
    const over = finitePolicyOracle({
      ...f.current,
      objective: objectiveFactory,
      supportDomain: f.grammar,
      evaluations: 1,
      onAdmittedSupport: () => {
        hooks++;
      },
    });
    expect(over).toMatchObject({ status: 'inconclusive', reason: 'evaluations' });
    expect([objectives, hooks]).toEqual([0, 0]);
    const empty = compareFiniteSupportPolicies({ ...f, domain: { id: 'empty', classify: () => ({ status: 'complete', member: false }) } });
    expect(exactPool(empty.restricted)).toMatchObject({ evaluated: 0, publishable: [] });
    expect(empty.tree).toMatchObject({ status: 'complete', rows: [], minimizers: [] });
    expect('minimum' in empty.tree).toBe(false);
  });

  it('keeps enumeration, membership, raw-price and callback interruptions inconclusive; configuration throws propagate', () => {
    const f = fixture();
    for (const domain of [
      { id: 'limited', classify: () => ({ status: 'inconclusive' as const, limit: 'recognizer visits' }) },
      {
        id: 'interrupted',
        classify: () => {
          throw new FiniteOracleInterruption('recognizer stop');
        },
      },
    ]) {
      const result = compareFiniteSupportPolicies({ ...f, domain });
      expect(result.restricted.status).toBe('inconclusive');
      expect(result.tree.status).toBe('inconclusive');
      expect('minimum' in result.tree).toBe(false);
    }
    const interruptedPrice = compareFiniteSupportPolicies({
      ...f,
      domain: f.grammar,
      weight: () => {
        throw new FiniteOracleInterruption('price stop');
      },
    });
    expect(interruptedPrice.restricted).toMatchObject({ status: 'inconclusive', reason: 'callback', detail: 'price stop' });
    expect(interruptedPrice.tree.status).toBe('inconclusive');
    const cappedPrice = compareFiniteSupportPolicies({ ...f, domain: f.grammar, treeLimits: { occurrences: 1 } });
    expect(cappedPrice.restricted.status).toBe('inconclusive');
    expect(cappedPrice.tree.status).toBe('inconclusive');
    expect(() =>
      compareFiniteSupportPolicies({
        ...f,
        domain: {
          id: 'bad',
          classify: () => {
            throw Error('Broken recognizer');
          },
        },
      }),
    ).toThrow('Broken recognizer');
    expect(() =>
      compareFiniteSupportPolicies({
        ...f,
        domain: f.grammar,
        weight: () => {
          throw Error('Broken price');
        },
      }),
    ).toThrow('Broken price');
    const alreadyFiltered = { ...f.current, supportDomain: f.grammar };
    expect(() => compareFiniteSupportPolicies({ ...f, current: alreadyFiltered, domain: f.grammar })).toThrow('must be unfiltered');
    const truncated = compareFiniteSupportPolicies({
      ...f,
      domain: f.grammar,
      current: { ...f.current, inferenceLimits: { emissions: 1 } },
    });
    expect(truncated.full).toMatchObject({ status: 'inconclusive', reason: 'enumeration' });
    expect(truncated.restricted).toMatchObject({ status: 'inconclusive', reason: 'enumeration' });
    expect(truncated.tree.status).toBe('inconclusive');
  });
});

function raw(edge: InferenceEdge, premises: readonly InferenceSupportRef[] = [], output = 0): InferenceSupportRef {
  return { node: { namespace: {}, edge, inference: edge.id, premises }, output };
}
describe('bounded ordered raw occurrence prices', () => {
  const leafEdge = { id: 0, premises: [], outputs: [0, 1], estimate: 0 };
  const leaf = raw(leafEdge);
  const root = raw({ id: 1, premises: [0, 1], outputs: [2], estimate: 0 }, [leaf, { node: leaf.node, output: 1 }]);
  it('charges the same bundle in both ordered output roles, preserving the selected slots', () => {
    expect(priceRawSupportOccurrences(root, (edge) => (edge.id ? 1 : 2))).toEqual({ status: 'exact', scalar: 5, occurrences: 3 });
    expect(root.node.premises.map((ref) => ref.output)).toEqual([0, 1]);
    const identicalRoles = raw({ id: 1, premises: [0, 0], outputs: [2], estimate: 0 }, [leaf, leaf]);
    expect(priceRawSupportOccurrences(identicalRoles, (edge) => (edge.id ? 1 : 2))).toEqual({ status: 'exact', scalar: 5, occurrences: 3 });
  });
  it.each([{ occurrences: 2 }, { depth: 0 }, { arity: 1 }, { bytes: 32 }])(
    'reports a typed limit before unlimited unfolding (%j)',
    (limits) => {
      expect(priceRawSupportOccurrences(root, () => 1, limits).status).toBe('inconclusive');
    },
  );
  it('caps a tiny doubling DAG without constructing its exponentially large occurrence tree', () => {
    let ref = leaf;
    for (let i = 1; i <= 23; i++) ref = raw({ id: i, premises: [i - 1, i - 1], outputs: [i], estimate: 0 }, [ref, ref]);
    let visits = 0;
    const result = priceRawSupportOccurrences(
      ref,
      () => {
        visits++;
        return 1;
      },
      { occurrences: 50 },
    );
    expect(result).toMatchObject({ status: 'inconclusive', limit: 'occurrences' });
    expect(visits).toBeLessThanOrEqual(50);
  });
  it('rejects unsafe weights and prevents exact integer overflow', () => {
    expect(() => priceRawSupportOccurrences(root, () => -1)).toThrow('nonnegative safe integer');
    expect(() => priceRawSupportOccurrences(root, () => Number.NaN)).toThrow('nonnegative safe integer');
    expect(priceRawSupportOccurrences(root, () => Number.MAX_SAFE_INTEGER)).toMatchObject({ status: 'inconclusive', limit: 'scalar' });
    expect(() => priceRawSupportOccurrences(root, () => 1, { occurrences: 65_537 })).toThrow('limit');
  });
});
