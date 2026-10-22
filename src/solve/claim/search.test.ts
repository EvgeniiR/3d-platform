import { describe, expect, expectTypeOf, it, vi } from 'vitest';
import { applicationShape, auxiliaryId, factKey, freezeSnapshot, stableKey } from './identity';
import { proofSemanticSignature } from './proofQuality';
import { replay } from './replay';
import * as replayModule from './replay';
import { buildSchoolRenderPlan } from './render';
import { isSchoolContinuationPlan, schoolPlanRootBlock } from './schoolRenderPlan';
import type { SchoolContinuationPolicy, SchoolRenderPlan } from './schoolRenderPlanTypes';
import { pointPlaneMethodPolicy } from '../pointPlane/pointPlaneMethodPolicy';
import { search as searchWithContext } from './search';
import { PILOT_PROOF_CONTEXT } from './policy';
import { GOAL, application, candidate, fixtureAuthority, graphRule, q, R, ref, SHARED, source, world, X, Y } from './core.testSupport';
import type { Claim, RuleBinding, RuleSpec, SearchLimits, SearchRequest, SearchResult, RenderPolicy } from './types';
const search = (request: Omit<SearchRequest, 'context'>) => searchWithContext({ ...request, context: PILOT_PROOF_CONTEXT });
const xBinding: RuleBinding = { kind: 'metric.pythagoras', at: 'A', a: 'B', b: 'C' };
const yBinding: RuleBinding = { kind: 'metric.right-triangle-altitude', at: 'A', a: 'B', b: 'D', foot: 'A' };
const sharedBinding: RuleBinding = { kind: 'square.centre', square: ['A', 'B', 'C', 'D'], centre: 'A' };
const fromSharedX: RuleBinding = { kind: 'incidence.affine', point: 'A', carrier: { kind: 'line', line: ['A', 'C'] } };
const fromSharedY: RuleBinding = { kind: 'incidence.line-in-plane', line: ['A', 'B'], plane: 'base' };
const goalBinding: RuleBinding = { kind: 'distance.perpendicular', point: 'D', foot: 'A', plane: 'base' };
const goal = (claim: Claim) => factKey(claim) === factKey(GOAL);
function competition(): RuleSpec[] {
  return [
    source(),
    graphRule(xBinding, [R], [X], 3),
    graphRule(yBinding, [R], [Y], 3),
    graphRule(sharedBinding, [R], [SHARED], 4, 'step'),
    graphRule(fromSharedX, [SHARED], [X], 0, 'step'),
    graphRule(fromSharedY, [SHARED], [Y], 0, 'step'),
    graphRule(goalBinding, [X, Y], [GOAL], 0, 'step'),
  ];
}
describe('bounded alternative proof search', () => {
  it('preserves mathematical ranking through opt-in continuation expansion and the legacy overload', () => {
    const snapshot = world();
    const direct = graphRule(xBinding, [R], [GOAL], 1);
    const rules = [source(), direct, graphRule(yBinding, [R], [Y], 1, 'step'), graphRule(goalBinding, [Y], [GOAL], 0, 'step')];
    const request = { snapshot, authority: fixtureAuthority, rules, goal, context: PILOT_PROOF_CONTEXT };
    const legacy = searchWithContext(request);
    expectTypeOf(legacy).toEqualTypeOf<SearchResult>();
    expect(legacy.status).toBe('proved');
    if (legacy.status !== 'proved') return;
    expect(legacy.store[legacy.candidate.root.app].rule).toBe(xBinding.kind);
    const schoolPresentation: SchoolContinuationPolicy = {
      id: 'expand-direct-calculation',
      select: (_snapshot, proof) =>
        proof.applications.find((app) => app.id === proof.root.app)!.rule === xBinding.kind
          ? { mode: 'canonical', expandOwners: [proof.root.app] }
          : null,
    };
    const expanded = searchWithContext({ ...request, rules: [source(), direct], schoolPresentation });
    expectTypeOf(expanded).toEqualTypeOf<SearchResult<SchoolRenderPlan>>();
    expect(expanded.status).toBe('proved');
    if (expanded.status !== 'proved') return;
    expect(isSchoolContinuationPlan(expanded.renderPlan)).toBe(true);
    expect(expanded.renderPlan.cost).toBe(expanded.proof.cost);
    expect(expanded.renderPlan.blocks.length).toBeGreaterThan(legacy.renderPlan.blocks.length);
    expect(schoolPlanRootBlock(expanded.renderPlan, expanded.candidate.root).id).toBe(expanded.renderPlan.blocks.at(-1)!.id);
    const ranked = searchWithContext({ ...request, schoolPresentation });
    expect(ranked.status).toBe('proved');
    if (ranked.status !== 'proved') return;
    expect(ranked.candidate).toEqual(legacy.candidate);
    expect(ranked.proof.cost).toBe(legacy.proof.cost);
    expect(stableKey(ranked.renderPlan)).toBe(stableKey(buildSchoolRenderPlan(snapshot, ranked.proof, rules, { schoolPresentation })));
    expect(replay(snapshot, ranked.candidate, ranked.store, rules, {}, fixtureAuthority, { context: PILOT_PROOF_CONTEXT }).ok).toBe(true);
  });

  it('keeps the section winner when a longer argument is grouped into fewer blocks', () => {
    const snapshot = freezeSnapshot({ ...world(), section: { kind: 'section', plane: 'base', goalCorners: [] } });
    const rules = [
      source(),
      graphRule(xBinding, [R], [X], 1, 'step'),
      graphRule(goalBinding, [X], [GOAL], 1, 'step'),
      graphRule(yBinding, [R], [Y], 1, 'step'),
      graphRule(sharedBinding, [Y], [SHARED], 1, 'step'),
      graphRule(fromSharedX, [SHARED], [GOAL], 0, 'step'),
    ];
    const request = { snapshot, rules, goal, authority: fixtureAuthority, goalPolicy: { id: 'fixture-ranking-only', accept: () => true } };
    const ordinary = search(request);
    expect(ordinary.status).toBe('proved');
    if (ordinary.status !== 'proved') return;
    expect(ordinary.store[ordinary.candidate.root.app].rule).toBe(goalBinding.kind);
    const policy: RenderPolicy = {
      id: 'fixture-group-longer-argument',
      group: (blocks, proof) =>
        proof.applications.some((app) => app.rule === fromSharedX.kind)
          ? [blocks.flatMap((block) => block.applications.map((app) => app.id))]
          : blocks.map((block) => block.applications.map((app) => app.id)),
      split: (block) => [block.applications.map((app) => app.id)],
    };
    const grouped = search({ ...request, renderPolicy: policy });
    expect(grouped.status).toBe('proved');
    if (grouped.status !== 'proved') return;
    expect(grouped.candidate).toEqual(ordinary.candidate);
    expect(grouped.proof.quality).toEqual(ordinary.proof.quality);
    expect(grouped.proof.cost).toBe(ordinary.proof.cost);
    expect(grouped.renderPlan.blocks.length).toBeGreaterThan(1);
  });

  it('keeps equal-quality proof selection independent of the semantic screen partition', () => {
    const rules = [source(), graphRule(xBinding, [R], [X], 1), graphRule(goalBinding, [X], [GOAL]), graphRule(yBinding, [R], [GOAL], 1)];
    const normal = search({ snapshot: world(), authority: fixtureAuthority, rules, goal });
    expect(normal.status).toBe('proved');
    if (normal.status !== 'proved') return;
    const previous = normal.store[normal.candidate.root.app].rule;
    const policy: RenderPolicy = {
      id: 'separate-selected-derivation',
      split(block, proof) {
        const root = proof.applications.find((app) => app.id === proof.root.app)!;
        return root.rule === previous ? block.applications.map((app) => [app.id]) : [block.applications.map((app) => app.id)];
      },
    };
    const next = search({ snapshot: world(), authority: fixtureAuthority, rules, goal, renderPolicy: policy });
    expect(next.status).toBe('proved');
    if (next.status !== 'proved') return;
    expect(next.store[next.candidate.root.app].rule).toBe(previous);
    expect(next.candidate).toEqual(normal.candidate);
    expect(next.proof.quality).toEqual(normal.proof.quality);
    expect(next.proof.cost).toBe(normal.proof.cost);
    expect(next.renderPlan.blocks.length).toBeGreaterThan(normal.renderPlan.blocks.length);
    expect(next.renderPlan.blocks.flatMap((block) => block.applications)).toEqual(next.proof.applications);
  });

  it('keeps partial multi-output root presentations separate in the plan cache', () => {
    const roots = new Set<number>();
    const policy: RenderPolicy = {
      id: 'consumed-output-shape',
      split(block, proof) {
        roots.add(proof.root.output);
        return proof.root.output === 0 ? block.applications.map((app) => [app.id]) : [block.applications.map((app) => app.id)];
      },
    };
    const result = search({
      snapshot: world(),
      authority: fixtureAuthority,
      rules: [source(), graphRule(xBinding, [R], [X, Y])],
      goal: (claim) => [factKey(X), factKey(Y)].includes(factKey(claim)),
      renderPolicy: policy,
    });
    expect(result.status).toBe('proved');
    if (result.status !== 'proved') return;
    expect(result.candidate.root.output).toBe(0);
    expect(result.candidate.root.fact).toBe(factKey(X));
    expect(result.renderPlan.blocks).toHaveLength(2);
    expect(roots).toEqual(new Set([0, 1]));
  });

  it('breaks equal-cost equal-length ties by premise wiring rather than proposal admission order', () => {
    const run = (reverse: boolean) => {
      const orders = [
        [X, Y],
        [Y, X],
      ];
      if (reverse) orders.reverse();
      const root: RuleSpec = {
        ...graphRule(goalBinding, [X, Y], [GOAL], 0, 'step'),
        *propose(view) {
          for (const premises of orders) {
            if (!view.spend()) return;
            const keys = premises.map(factKey);
            if (keys.every((key) => view.facts.some((fact) => fact.key === key))) yield { binding: goalBinding, premises: keys };
          }
        },
        check(_snapshot, binding, premises) {
          return stableKey(binding) === stableKey(goalBinding) &&
            stableKey(premises.map(factKey).sort()) === stableKey([X, Y].map(factKey).sort())
            ? { outputs: [GOAL], introduces: [] }
            : null;
        },
      };
      return search({
        authority: fixtureAuthority,
        snapshot: world(),
        rules: [source(), graphRule(xBinding, [R], [X]), graphRule(yBinding, [R], [Y]), root],
        goal,
      });
    };
    const first = run(false),
      second = run(true);
    expect(first.status).toBe('proved');
    expect(second.status).toBe('proved');
    if (first.status !== 'proved' || second.status !== 'proved') return;
    const roots = Object.values(first.store).filter((app) => app.rule === goalBinding.kind);
    expect(roots).toHaveLength(2);
    expect(applicationShape(roots[0])).toBe(applicationShape(roots[1]));
    expect(roots[0].premises).not.toEqual(roots[1].premises);
    expect(first.candidate.root).toEqual(second.candidate.root);
  });

  it('combines independent duplicate cooutputs and charges every unique application without a fact-key discount', () => {
    const snapshot = world();
    const rules = [
      graphRule(xBinding, [], [X, Y], 3),
      graphRule(yBinding, [], [Y, SHARED], 5),
      graphRule(goalBinding, [X, SHARED], [GOAL], 1),
    ];
    const result = search({ authority: fixtureAuthority, snapshot, rules, goal });
    expect(result).toMatchObject({ status: 'proved', search: 'exhausted', stats: { pruned: [], applications: 3 } });
    if (result.status !== 'proved') return;
    expect(result.proof.cost).toBe(9);
    expect(result.proof.applications).toHaveLength(3);
    const first = result.proof.applications.find((app) => app.rule === xBinding.kind)!;
    const second = result.proof.applications.find((app) => app.rule === yBinding.kind)!;
    const root = result.store[result.candidate.root.app];
    expect(root.premises).toEqual([ref(first), ref(second, 1)]);
    expect(first.outputs).toEqual([X, Y]);
    expect(second.outputs).toEqual([Y, SHARED]);
    const reverse = search({ authority: fixtureAuthority, snapshot, rules: [...rules].reverse(), goal });
    expect(reverse).toEqual(result);
    expect(replay(snapshot, result.candidate, result.store, rules, {}, fixtureAuthority, { context: PILOT_PROOF_CONTEXT })).toMatchObject({
      ok: true,
      proof: { cost: 9 },
    });
  });

  it('keeps both consumed sibling copies and their output slots in immutable evidence', () => {
    const snapshot = world();
    const rules = [
      graphRule(xBinding, [], [X, Y], 3),
      graphRule(yBinding, [], [Y, SHARED], 5),
      graphRule(goalBinding, [X, Y, Y, SHARED], [GOAL], 1),
    ];
    const result = search({ authority: fixtureAuthority, snapshot, rules, goal });
    expect(result.status).toBe('proved');
    if (result.status !== 'proved') return;
    const first = Object.values(result.store).find((app) => app.rule === xBinding.kind)!;
    const second = Object.values(result.store).find((app) => app.rule === yBinding.kind)!;
    const root = Object.values(result.store).find(
      (app) => app.rule === goalBinding.kind && app.premises[1].app === first.id && app.premises[2].app === second.id,
    )!;
    expect(root).toBeDefined();
    const graph = candidate([first, second, root]);
    const cheaper = application(snapshot, sharedBinding, [], [Y]);
    const store = { ...graph.store, [cheaper.id]: cheaper };
    const checked = replay(snapshot, graph.candidate, store, [...rules, graphRule(sharedBinding, [], [Y])], {}, fixtureAuthority, {
      context: PILOT_PROOF_CONTEXT,
    });
    expect(checked).toMatchObject({ ok: true, proof: { cost: 9 } });
    expect(root.premises).toEqual([ref(first), ref(first, 1), ref(second), ref(second, 1)]);
    expect(Object.isFrozen(root.premises)).toBe(true);
    expect(result.proof.cost).toBe(9);

    for (const corrupt of [
      { ...root, premises: [ref(first), { ...ref(first, 1), output: 99 }, ref(second), ref(second, 1)] },
      { ...root, premises: [ref(first), { ...ref(first, 1), fact: factKey(X) }, ref(second), ref(second, 1)] },
      { ...root, premises: [ref(first), ref(second), ref(second), ref(second, 1)] },
      { ...root, premises: [ref(root), ref(first, 1), ref(second), ref(second, 1)] },
    ]) {
      const bad = candidate([first, second, corrupt]);
      expect(replay(snapshot, bad.candidate, bad.store, rules, {}, fixtureAuthority, { context: PILOT_PROOF_CONTEXT }).ok).toBe(false);
    }
    expect(
      replay(
        snapshot,
        { ...graph.candidate, applications: [...graph.candidate.applications, cheaper.id] },
        store,
        rules,
        {},
        fixtureAuthority,
        { context: PILOT_PROOF_CONTEXT },
      ),
    ).toMatchObject({ ok: false, error: 'Unreachable candidate applications' });
    expect(
      replay(snapshot, { ...graph.candidate, root: { ...graph.candidate.root, output: 99 } }, store, rules, {}, fixtureAuthority, {
        context: PILOT_PROOF_CONTEXT,
      }).ok,
    ).toBe(false);
  });

  it('retains ancestor cooutput normalization and reports its pruning even when only the new output is sought', () => {
    const result = search({
      authority: fixtureAuthority,
      snapshot: world(),
      rules: [graphRule(xBinding, [], [X, Y]), graphRule(goalBinding, [X], [Y, GOAL])],
      goal,
    });
    expect(result).toMatchObject({ status: 'not-found', reason: 'pruned', stats: { pruned: ['incompatible-producers'], applications: 1 } });
    expect(Object.values(result.store).some((app) => app.outputs.some(goal))).toBe(false);
  });

  it('checks false unused cooutputs and source authority instead of merging alternative metric values', () => {
    const falseValue: Claim = { kind: 'length-sq', segment: ['A', 'D'], value: q('2') };
    expect(factKey(falseValue)).not.toBe(factKey(Y));
    for (const rules of [
      [graphRule(xBinding, [], [X, Y]), graphRule(yBinding, [], [SHARED, falseValue]), graphRule(goalBinding, [X, SHARED], [GOAL])],
      [graphRule({ kind: 'source.admit', source: 'edge' }, [], [X]), graphRule(goalBinding, [X], [GOAL])],
    ]) {
      const result = search({ authority: fixtureAuthority, snapshot: world(), rules, goal });
      expect(result.status).toBe('not-found');
      expect(Object.values(result.store).some((app) => app.outputs.some((claim) => factKey(claim) === factKey(falseValue)))).toBe(false);
    }
    const result = search({
      authority: { validate: () => false },
      snapshot: world(),
      rules: [graphRule(xBinding, [], [X, Y]), graphRule(goalBinding, [X], [GOAL])],
      goal,
    });
    expect(result).toMatchObject({ status: 'not-found', stats: { applications: 0 } });
  });

  it('rejects two independent owners of one auxiliary despite valid individual constructions', () => {
    const snapshot = freezeSnapshot({
      ...world(),
      points: { ...world().points, M: { origin: 'auxiliary', definition: { kind: 'midpoint', a: 'A', b: 'B' } } },
    });
    const first: RuleBinding = { kind: 'construction.midpoint', point: 'M', a: 'A', b: 'B' };
    const second: RuleBinding = { kind: 'construction.midpoint', point: 'M', a: 'B', b: 'A' };
    const midpoint: Claim = { kind: 'division', point: 'M', a: 'A', b: 'B', t: q('1/2') };
    const construction: RuleSpec = {
      ...graphRule(first, [], [midpoint, X]),
      *propose(view) {
        for (const binding of [first, second]) {
          if (!view.spend()) return;
          yield { binding, premises: [] };
        }
      },
      check(_s, binding, premises) {
        if (premises.length) return null;
        return stableKey(binding) === stableKey(first)
          ? { outputs: [midpoint, X], introduces: ['M'] }
          : stableKey(binding) === stableKey(second)
            ? { outputs: [midpoint, Y], introduces: ['M'] }
            : null;
      },
    };
    const result = search({ authority: fixtureAuthority, snapshot, rules: [construction, graphRule(goalBinding, [X, Y], [GOAL])], goal });
    expect(result).toMatchObject({ status: 'not-found', reason: 'pruned', stats: { applications: 2, pruned: ['incompatible-producers'] } });
  });

  it('audits the actually consumed volume producer even when an independent same-key sibling is reachable', () => {
    const snapshot = freezeSnapshot({ ...world(), planes: { ...world().planes, lateral: { triple: ['A', 'C', 'D'] } } });
    const volume: Claim = { kind: 'tetra-volume-sq', tetra: ['A', 'B', 'C', 'D'], value: q('1/36') };
    const independent: RuleBinding = {
      kind: 'volume.base-height',
      tetra: ['A', 'B', 'C', 'D'],
      apex: 'B',
      base: ['A', 'C', 'D'],
      basePlane: 'lateral',
      foot: 'A',
    };
    const dependent: RuleBinding = { ...independent, apex: 'D', base: ['A', 'B', 'C'], basePlane: 'base' };
    const area: Claim = { kind: 'triangle-area-sq', triangle: ['A', 'B', 'C'], value: q('1/4') };
    // Injected rules isolate the real method policy's provenance audit, not volume theorem hypotheses.
    const volumes: RuleSpec = {
      ...graphRule(independent, [], [volume, R, area], 2),
      *propose(view) {
        for (const binding of [independent, dependent]) {
          if (!view.spend()) return;
          yield { binding, premises: [] };
        }
      },
      check(_s, binding, premises) {
        if (premises.length) return null;
        return stableKey(binding) === stableKey(independent)
          ? { outputs: [volume, R, area], introduces: [] }
          : stableKey(binding) === stableKey(dependent)
            ? { outputs: [volume, X], introduces: [] }
            : null;
      },
    };
    const rootBinding: RuleBinding = { kind: 'distance.from-volume', point: 'D', plane: 'base', base: ['A', 'B', 'C'] };
    const rules = [volumes, graphRule(rootBinding, [volume, R, X, area], [GOAL], 1)];
    const context = { ...PILOT_PROOF_CONTEXT, method: 'volume' as const };
    const goalPolicy = pointPlaneMethodPolicy(snapshot, { point: 'D', plane: 'base' }, 'volume');
    const result = searchWithContext({ snapshot, rules, authority: fixtureAuthority, goal, context, goalPolicy });
    expect(result.status).toBe('proved');
    if (result.status !== 'proved') return;
    expect(result.proof.cost).toBe(5);
    const roots = Object.values(result.store).filter((app) => app.rule === rootBinding.kind);
    expect(roots).toHaveLength(2);
    for (const root of roots) {
      const producer = result.store[root.premises[0].app];
      const accepted = stableKey(producer.binding) === stableKey(independent);
      const graph = candidate([...result.proof.applications.filter((app) => app.rule !== rootBinding.kind), root]);
      expect(replay(snapshot, graph.candidate, graph.store, rules, {}, fixtureAuthority, { context, goalPolicy }).ok).toBe(accepted);
    }
    expect(result.store[result.store[result.candidate.root.app].premises[0].app].binding).toEqual(independent);
  });

  it('retains the globally useful shared proof despite both locally cheaper alternatives', () => {
    const result = search({ authority: fixtureAuthority, snapshot: world(), rules: competition(), goal });
    expect(result.status).toBe('proved');
    if (result.status !== 'proved') return;
    expect(result.proof.cost).toBe(4);
    expect(result.proof.applications.filter((app) => app.rule === 'square.centre')).toHaveLength(1);
    expect(result.proof.applications.some((app) => app.rule === 'metric.pythagoras')).toBe(false);
    expect(result.proof.applications.some((app) => app.rule === 'metric.right-triangle-altitude')).toBe(false);
    expect(Object.isFrozen(result.store)).toBe(true);
  });
  it('skips a candidate whose presentation throws, records it, and answers with the next one', () => {
    const failing = (rule: string): RenderPolicy => ({
      id: 'failing',
      split(block) {
        if (block.applications.some((app) => app.rule === rule)) throw new Error('injected');
        return [block.applications.map((app) => app.id)];
      },
    });
    const clean = search({ authority: fixtureAuthority, snapshot: world(), rules: competition(), goal });
    expect(clean.status === 'proved' && clean.proof.cost).toBe(4);
    // The cheaper proof goes through the shared lemma, which this presenter cannot print.
    const result = search({
      authority: fixtureAuthority,
      snapshot: world(),
      rules: competition(),
      goal,
      renderPolicy: failing('square.centre'),
    });
    expect(result.status).toBe('proved');
    if (result.status !== 'proved') return;
    expect(result.proof.cost).toBe(6);
    expect(result.proof.applications.some((app) => app.rule === 'square.centre')).toBe(false);
    expect(result.agenda!.renderRejectedCount).toBeGreaterThan(0);
    expect(result.agenda!.renderRejected![0].error).toContain('injected');
    expect(result.agenda!.renderRejected![0].rule).toBe('distance.perpendicular');
    expect(result.stats.discarded).toBeGreaterThan(0);
  });

  it('answers not-found with the reason presentation, and throws nothing, when no goal can be printed', () => {
    const policy: RenderPolicy = {
      id: 'failing-everywhere',
      split(block) {
        if (block.applications.some((app) => app.rule === 'distance.perpendicular')) throw new Error('injected');
        return [block.applications.map((app) => app.id)];
      },
    };
    const result = search({
      authority: fixtureAuthority,
      snapshot: world(),
      rules: [source(), graphRule(xBinding, [R], [X], 1), graphRule(goalBinding, [X], [GOAL])],
      goal,
      renderPolicy: policy,
    });
    expect(result.status).toBe('not-found');
    if (result.status !== 'not-found') return;
    expect(result.stats.caps).toEqual([]);
    expect(result.reason).toBe('presentation');
    expect(result.agenda!.renderRejectedCount).toBeGreaterThan(0);
    expect(result.agenda!.renderRejected!.length).toBeLessThanOrEqual(16);
  });

  it('includes actual helper geometry after theorem cost and ignores printed length', () => {
    const rules = competition();
    const first = search({ authority: fixtureAuthority, snapshot: world(), rules, goal });
    expect(first.status).toBe('proved');
    if (first.status === 'proved') expect(first.proof.cost).toBe(4);
    // At equal theorem cost the direct facts avoid the additional shared helper BC.
    const equal = rules.map((rule) => (rule.id === 'square.centre' ? { ...rule, cost: 6 } : rule));
    const second = search({ authority: fixtureAuthority, snapshot: world(), rules: equal, goal });
    expect(second.status).toBe('proved');
    if (second.status === 'proved') {
      expect(second.proof.cost).toBe(6);
      expect(second.proof.applications.some((app) => app.rule === 'square.centre')).toBe(false);
    }
  });
  it('minimizes the independently calculated objective over direct and shared-proof cost grids', () => {
    // The finite graph has exactly two useful proof families: two independent facts or one
    // common lemma. Their costs are known without reading the solver's selected proof.
    for (let direct = 0; direct <= 3; direct++)
      for (let shared = 0; shared <= 6; shared++) {
        const rules = competition().map((rule) => ({
          ...rule,
          cost: rule.id === xBinding.kind || rule.id === yBinding.kind ? direct : rule.id === sharedBinding.kind ? shared : 0,
        }));
        for (const ordered of [rules, [...rules].reverse()]) {
          const found = search({
            authority: fixtureAuthority,
            snapshot: world(),
            rules: ordered,
            goal,
            producers: 'first-then-all',
            limits: { alternatives: 8 },
          });
          expect(found.status, `${direct}, ${shared}`).toBe('proved');
          if (found.status !== 'proved') continue;
          // Both proofs use AC and AD; the common lemma also requires BC.
          expect(found.proof.quality?.cost).toBe(Math.min(2 * direct + 2, shared + 3));
          expect(found.search).toBe('exhausted');
          expect(replay(world(), found.candidate, found.store, rules, {}, fixtureAuthority, { context: PILOT_PROOF_CONTEXT }).ok).toBe(
            true,
          );
        }
      }
  });
  it('is deterministic under registry and snapshot record ordering', () => {
    const snapshot = world();
    const { id: _id, ...data } = snapshot;
    const reordered = freezeSnapshot({
      ...data,
      points: Object.fromEntries(Object.entries(snapshot.points).reverse()),
      planes: Object.fromEntries(Object.entries(snapshot.planes).reverse()),
    });
    const normal = search({ authority: fixtureAuthority, snapshot, rules: competition(), goal });
    const reversed = search({ authority: fixtureAuthority, snapshot: reordered, rules: competition().reverse(), goal });
    expect(stableKey(normal)).toBe(stableKey(reversed));
  });
  it('selects the same semantic equal-quality proof when unused definitions change opaque snapshot and application IDs', () => {
    const base = world(),
      { id: _id, ...data } = base;
    const rules = [source(), graphRule(xBinding, [R], [GOAL], 1), graphRule(yBinding, [R], [GOAL], 1)];
    const normal = search({ authority: fixtureAuthority, snapshot: base, rules, goal });
    if (normal.status !== 'proved') throw Error(normal.status);
    for (const [index, ends] of [
      ['A', 'B'],
      ['A', 'C'],
      ['B', 'D'],
      ['C', 'D'],
    ].entries()) {
      const definition = { kind: 'midpoint' as const, a: ends[0], b: ends[1] };
      const snapshot = freezeSnapshot({
        ...data,
        points: {
          ...Object.fromEntries(Object.entries(base.points).reverse()),
          [auxiliaryId(definition)]: { origin: 'auxiliary', definition },
        },
        reservedNames: [`unused-name-${index}`],
      });
      const changed = search({ authority: fixtureAuthority, snapshot, rules: [...rules].reverse(), goal });
      if (changed.status !== 'proved') throw Error(changed.status);
      expect(changed.proof.snapshot).not.toBe(normal.proof.snapshot);
      expect(changed.proof.root.app).not.toBe(normal.proof.root.app);
      expect(changed.proof.quality).toEqual(normal.proof.quality);
      expect(proofSemanticSignature(changed.proof)).toBe(proofSemanticSignature(normal.proof));
    }
  });

  it('marks loss of alternatives explicitly rather than claiming a global optimum', () => {
    const result = search({ authority: fixtureAuthority, snapshot: world(), rules: competition(), goal, limits: { alternatives: 1 } });
    expect(result.stats.discarded).toBeGreaterThan(0);
    expect(result.stats.caps).toContain('alternatives');
    expect(result.status).toBe('proved');
    if (result.status === 'proved') {
      expect(result.proof.cost).toBe(6);
      expect(result.search).toBe('bounded');
    }
  });
  it('widens deferred producers in place: the shared proof needs them, and a skipped widening is reported as bounded', () => {
    const request = { authority: fixtureAuthority, snapshot: world(), rules: competition(), goal };
    const all = search(request);
    const first = search({ ...request, producers: 'first' });
    const widened = search({ ...request, producers: 'first-then-all' });
    expect(all.status === 'proved' && all.proof.cost).toBe(4);
    // One producer per fact finds the locally cheaper but dearer proof and does not look further.
    expect(first.status === 'proved' && first.proof.cost).toBe(6);
    expect(first.stats.caps).toContain('alternatives');
    expect(first.status === 'proved' && first.search).toBe('bounded');
    // Widening afterwards recovers the globally cheaper proof from the same archive.
    expect(widened.status === 'proved' && widened.proof.cost).toBe(4);
    if (all.status === 'proved' && widened.status === 'proved') expect(widened.candidate).toEqual(all.candidate);
    // Without a proof, the first pass widens in on its own.
    const unproved = search({ ...request, producers: 'first', goalPolicy: { id: 'cheap', accept: (_s, proof) => proof.cost <= 4 } });
    expect(unproved.status === 'proved' && unproved.proof.cost).toBe(4);
  });
  it('terminates zero-cost cycles and preserves a rooted valid derivation', () => {
    const cycle = graphRule({ kind: 'distance.zero', point: 'A', plane: 'base' }, [X], [R]);
    const result = search({
      authority: fixtureAuthority,
      snapshot: world(),
      rules: [source(), graphRule(xBinding, [R], [X]), cycle],
      goal: (claim) => factKey(claim) === factKey(X),
    });
    expect(result.status).toBe('proved');
    if (result.status === 'proved') expect(result.proof.cost).toBe(0);
    expect(result.stats.applications).toBe(2);
    expect(result.stats.expansions).toBeLessThan(30);
    const unrooted = search({ authority: fixtureAuthority, snapshot: world(), rules: [graphRule(xBinding, [R], [X]), cycle], goal });
    expect(unrooted).toMatchObject({ status: 'not-found', reason: 'closure-exhausted' });
  });
  it.each(['facts', 'applications', 'proposals', 'combinations', 'expansions', 'goals'] as const)('honors the global %s cap', (cap) => {
    const rules = [source(), graphRule(xBinding, [R], [X], 1)];
    const limits: Partial<SearchLimits> = { [cap]: cap === 'goals' ? 0 : 1 };
    const result = search({
      authority: fixtureAuthority,
      snapshot: world(),
      rules,
      goal: (claim) => factKey(claim) === factKey(X),
      limits,
    });
    expect(result.stats.caps).toContain(cap);
    expect(result.stats[cap]).toBeLessThanOrEqual(limits[cap]!);
    expect(result).toMatchObject({ status: 'not-found', reason: 'budget' });
  });
  it('charges rejected enumeration and keeps an already proved goal on exhaustion', () => {
    const original = source();
    const repeated: RuleSpec = {
      ...original,
      *propose(view) {
        while (view.spend()) yield { binding: { kind: 'source.admit', source: 'edge' }, premises: [] };
      },
    };
    const result = search({
      authority: fixtureAuthority,
      snapshot: world(),
      rules: [repeated],
      goal: (claim) => factKey(claim) === factKey(R),
      limits: { proposals: 9 },
    });
    expect(result).toMatchObject({ status: 'proved', search: 'bounded' });
    expect(result.stats.proposals).toBe(9);
    expect(result.stats.applications).toBe(1);
    const rejected: RuleSpec = {
      ...original,
      *propose(view) {
        while (view.spend()) {
          /* A rejected binding still consumes enumeration work. */
        }
      },
    };
    const none = search({ authority: fixtureAuthority, snapshot: world(), rules: [rejected], goal, limits: { proposals: 7 } });
    expect(none).toMatchObject({ status: 'not-found', reason: 'budget', stats: { proposals: 7 } });
  });
  it('bounds depth and replay work separately from fact retention', () => {
    for (const limits of [{ depth: 1 }, { replayOperations: 1 }]) {
      const result = search({
        authority: fixtureAuthority,
        snapshot: world(),
        rules: [source(), graphRule(xBinding, [R], [X])],
        goal: (claim) => factKey(claim) === factKey(X),
        limits,
      });
      expect(result).toMatchObject({ status: 'not-found', reason: 'budget' });
    }
  });
  it('cannot promote exact truth to a source without a rule application', () => {
    const result = search({ authority: fixtureAuthority, snapshot: world(), rules: [], goal });
    expect(result).toMatchObject({ status: 'not-found', reason: 'closure-exhausted', stats: { applications: 0, facts: 0 } });
    expect(() => search({ authority: fixtureAuthority, snapshot: world(), rules: [], goal, limits: { applications: Infinity } })).toThrow(
      'Invalid proof budget',
    );
  });
});


it('verifies each exact dependency closure without copying unrelated accepted archive records', () => {
  const snapshot = world();
  const rules = [source(), graphRule(yBinding, [], [Y]), graphRule(goalBinding, [R], [GOAL])];
  const original = replayModule.createReplaySession;
  let verifications = 0;
  const session = vi.spyOn(replayModule, 'createReplaySession').mockImplementation((...args) => {
    const verify = original(...args);
    return (proofCandidate, store) => {
      verifications++;
      expect(Object.getPrototypeOf(store)).toBeNull();
      expect(Object.keys(store).sort()).toEqual([...proofCandidate.applications].sort());
      for (const id of proofCandidate.applications) expect(Object.hasOwn(store, id)).toBe(true);
      const checked = verify(proofCandidate, store);
      const ancestor = proofCandidate.applications.find((id) => id !== proofCandidate.root.app);
      if (ancestor) {
        const missing = { ...store };
        delete missing[ancestor];
        expect(verify(proofCandidate, missing).ok).toBe(false);
        expect(verify({ ...proofCandidate, applications: [...proofCandidate.applications, 'unknown-application'] }, store).ok).toBe(false);
      }
      return checked;
    };
  });
  try {
    const result = search({ snapshot, rules, authority: fixtureAuthority, goal });
    expect(result.status).toBe('proved');
    if (result.status !== 'proved') throw Error(result.status);
    expect(verifications).toBeGreaterThan(1);
    // Unrelated accepted evidence stays in the public archive, with no provisional lookup leaking.
    expect(Object.keys(result.store).length).toBeGreaterThan(result.candidate.applications.length);
    for (const id of result.candidate.applications) expect(Object.hasOwn(result.store, id)).toBe(true);
    const checked = replay(snapshot, result.candidate, result.store, rules, undefined, fixtureAuthority, { context: PILOT_PROOF_CONTEXT });
    expect(checked.ok).toBe(true);
    if (checked.ok) expect(checked.proof).toEqual(result.proof);
  } finally {
    session.mockRestore();
  }
});
