import { describe, expect, it } from 'vitest';
import { application, fixtureAuthority, graphRule, GOAL, R, ref, SHARED, source, world, X, Y } from './core.testSupport';
import { factShape } from './factShape';
import { factKey, stableKey } from './identity';
import { PILOT_PROOF_CONTEXT as context } from './policy';
import { buildRenderPlan } from './render';
import { replay, replayAncestorProgram } from './replay';
import { search } from './search';
import type { Application, Candidate, Claim, RuleBinding, RuleSpec } from './types';
const snapshot = world();
const goal = (claim: Claim) => factKey(claim) === factKey(GOAL);
function focused(binding: RuleBinding, premises: readonly Claim[], outputs: readonly Claim[], cost: number): RuleSpec {
  return { ...graphRule(binding, premises, outputs, cost), discovery: { kind: 'fact-shapes', shapes: premises.map(factShape) } };
}
function graph(cycle: boolean): RuleSpec[] {
  return [
    { ...source(), discovery: { kind: 'fact-shapes' as const, shapes: [] } },
    focused({ kind: 'metric.pythagoras', at: 'A', a: 'B', b: 'C' }, [R], [X], 3),
    focused({ kind: 'square.centre', square: ['A', 'B', 'C', 'D'], centre: 'A' }, [R], [SHARED], 4),
    focused({ kind: 'incidence.affine', point: 'A', carrier: { kind: 'line', line: ['A', 'C'] } }, [SHARED], [X], 0),
    focused({ kind: 'incidence.line-in-plane', line: ['A', 'B'], plane: 'base' }, [SHARED], [Y], 0),
    focused({ kind: 'distance.perpendicular', point: 'D', foot: 'A', plane: 'base' }, [X, Y], [GOAL], 0),
    ...(cycle ? [focused({ kind: 'distance.zero', point: 'A', plane: 'base' }, [X], [R], 0)] : []),
  ];
}

/** Deliberately eager finite ancestor-language oracle: no scheduling metadata or frontier delta algorithm. */
function eager(rules: readonly RuleSpec[]) {
  const store: Record<string, Application> = {},
    facts = new Map<string, Claim>(),
    frontiers = new Map<string, Candidate[]>();
  const attempted = new Set<string>();
  let changed = true,
    passes = 0;
  while (changed) {
    expect(++passes).toBeLessThan(12);
    changed = false;
    for (const rule of rules) {
      for (const proposal of rule.propose({ snapshot, facts: [...facts].map(([key, claim]) => ({ key, claim })), spend: () => true })) {
        const combinations = proposal.premises.reduce<Candidate[][]>(
          (rows, key) => rows.flatMap((row) => (frontiers.get(key) ?? []).map((entry) => [...row, entry])),
          [[]],
        );
        for (const selected of combinations) {
          const refs = selected.map((entry) => entry.root),
            stamp = stableKey([proposal.binding, refs]);
          if (attempted.has(stamp)) continue;
          attempted.add(stamp);
          const checked = rule.check(
            snapshot,
            proposal.binding,
            refs.map((entry) => store[entry.app].outputs[entry.output]),
          );
          if (!checked) continue;
          const app = application(snapshot, proposal.binding, refs, checked.outputs, checked.introduces);
          if (store[app.id]) continue;
          const candidate: Candidate = {
            root: ref(app),
            applications: [...new Set([...selected.flatMap((entry) => entry.applications), app.id])].sort(),
          };
          const result = replayAncestorProgram(snapshot, candidate, { ...store, [app.id]: app }, rules, {}, fixtureAuthority, { context });
          if (!result.ok) continue;
          store[app.id] = app;
          changed = true;
          for (const [i, claim] of app.outputs.entries()) {
            const key = factKey(claim);
            facts.set(key, claim);
            const choices = frontiers.get(key) ?? [];
            choices.push({ ...candidate, root: ref(app, i) });
            frontiers.set(key, choices);
          }
        }
      }
    }
  }
  return { store, goals: frontiers.get(factKey(GOAL)) ?? [] };
}

describe('agenda search admission and diagnostics', () => {
  it('matches an eager exhaustive oracle across monotone graph orders, including zero-cost cycles and sharing', () => {
    for (const cycle of [false, true]) {
      const rules = graph(cycle);
      const result = search({ snapshot, rules, goal, context, authority: fixtureAuthority });
      expect(result.status).toBe('proved');
      expect(result.stats.caps).toEqual([]);
      if (result.status !== 'proved') continue;
      for (const order of [rules, [...rules].reverse(), [...rules.slice(3), ...rules.slice(0, 3)]]) {
        const oracle = eager(order);
        expect(Object.keys(result.store).sort()).toEqual(Object.keys(oracle.store).sort());
        expect(result.agenda!.chargedGoals.map((entry) => stableKey(entry.root)).sort()).toEqual(
          oracle.goals.map((entry) => stableKey(entry.root)).sort(),
        );
        const ranks = oracle.goals
          .map((candidate) => {
            const checked = replay(snapshot, candidate, oracle.store, rules, {}, fixtureAuthority, { context });
            expect(checked.ok).toBe(true);
            if (!checked.ok) throw Error(checked.error);
            return [checked.proof.cost, buildRenderPlan(snapshot, checked.proof, rules).blocks.length];
          })
          .sort((a, b) => a[0] - b[0] || a[1] - b[1]);
        expect([result.proof.cost, result.renderPlan.blocks.length]).toEqual(ranks[0]);
      }
      expect(result.proof.cost).toBe(4);
      expect(result.agenda!.rules.find((entry) => entry.rule === 'source.admit')!.discoveryStarts).toBe(1);
    }
  });

  it('reports a proposal budget stop in the legacy rule lane as a cap, never as an exhausted closure', () => {
    const rules = graph(true).map(({ discovery: _discovery, ...legacy }): RuleSpec => legacy);
    const full = search({ snapshot, rules, goal, context, authority: fixtureAuthority });
    expect(full.status).toBe('proved');
    expect(full.stats.caps).toEqual([]);
    const best = full.status === 'proved' ? full.proof.cost : -1;
    for (let proposals = 1; proposals <= 400; proposals += 3) {
      const result = search({ snapshot, rules, goal, context, authority: fixtureAuthority, limits: { proposals } });
      if (result.status === 'proved') {
        // A proof found under a stop is never declared exhaustive unless it is the best one.
        if (result.search === 'exhausted') expect(result.proof.cost, `proposals ${proposals}`).toBe(best);
        continue;
      }
      expect(result.reason, `proposals ${proposals}`).toBe('budget');
      expect(result.stats.caps).toContain('proposals');
    }
  });

  it('records only successfully charged policy-evaluated goals, not the uncharged archive tail', () => {
    const rules = [focused({ kind: 'metric.pythagoras', at: 'A', a: 'B', b: 'C' }, [], [X, Y], 0)];
    for (const accepted of [false, true]) {
      const result = search({
        snapshot,
        rules,
        context,
        authority: fixtureAuthority,
        goal: () => true,
        goalPolicy: { id: 'fixture-policy', accept: () => accepted },
        limits: { goals: 1 },
      });
      expect(result.stats.goals).toBe(1);
      expect(result.stats.caps).toContain('goals');
      expect(result.agenda!.chargedGoals).toHaveLength(1);
      expect(result.agenda!.chargedGoals[0]).toMatchObject({ accepted, root: { output: 0, fact: factKey(X) } });
      expect(Object.values(result.store)[0].outputs).toEqual([X, Y]);
      expect(result.status).toBe(accepted ? 'proved' : 'not-found');
      expect(Object.isFrozen(result.agenda!.chargedGoals)).toBe(true);
    }
  });
});
