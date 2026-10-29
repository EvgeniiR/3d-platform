import { describe, expect, it } from 'vitest';
import { application, candidate, fixtureAuthority, graphRule, GOAL, q, R, ref, source, world, X, Y } from '../claim/core.testSupport';
import { factShape } from '../claim/factShape';
import { createFactIndex } from '../claim/factIndex';
import { factKey, immutable, stableKey } from '../claim/identity';
import { PILOT_PROOF_CONTEXT } from '../claim/policy';
import { replay } from '../claim/replay';
import { search } from '../claim/search';
import type { Claim, FactEntry, FactRevision, RuleBinding, RuleSpec, RuleView } from '../claim/types';
import { boundPremises, makeRule, matchingShape } from '../rules/pilotIncidence';
import { metricPythagoras } from '../rules/pilotMetric';
import { continueFocusedRules, focusRules as inferRules } from './focus';
const focusRules: typeof inferRules = (snapshot, demands, registry, ruleIds, options) =>
  inferRules(snapshot, demands, registry, ruleIds, { finiteOnly: true, ...options });

const binding: RuleBinding = { kind: 'metric.pythagoras', at: 'A', a: 'B', b: 'C' };
const entries = (claims: readonly Claim[]): readonly FactEntry[] => immutable(claims.map((claim) => ({ key: factKey(claim), claim })));
function version(added: readonly FactEntry[], previous?: FactRevision): FactRevision {
  return immutable({ previous, added });
}
function collect(rule: RuleSpec, facts: readonly FactEntry[], factRevision?: FactRevision, limit = 1000) {
  let charges = 0;
  const proposals = [...rule.propose({ snapshot, facts, factRevision, spend: () => charges < limit && ++charges > 0 })];
  return { proposals, charges };
}
const snapshot = world();
function observedRule() {
  let calls = 0;
  const rule: RuleSpec = {
    ...graphRule(binding, [R], [X]),
    *propose(view) {
      calls++;
      for (const claim of [R, X]) {
        if (!view.spend()) return;
        if (view.facts.some((entry) => entry.key === factKey(claim))) yield { binding, premises: [factKey(claim)] };
      }
    },
  };
  const [focused] = focusRules(snapshot, [{ binding, facts: [R, X] }], [rule]);
  return { focused, rule, calls: () => calls };
}

describe('finite focused proposal enumeration', () => {
  it('keeps whole-union selection distinct from postfiltering a partial family', () => {
    const other: RuleBinding = { kind: 'metric.pythagoras', at: 'A', a: 'C', b: 'B' };
    const demands = [
      { binding, facts: [R] },
      { binding: other, facts: [X] },
    ];
    const original: RuleSpec = {
      ...graphRule(binding, [], [Y]),
      *propose(view) {
        const first = view.facts.find((fact) => fact.key === factKey(R)) ?? view.facts.find((fact) => fact.key === factKey(X));
        if (!view.spend('selector') || !first) return;
        yield { binding: first.key === factKey(R) ? binding : other, premises: [first.key] };
      },
    };
    const view: RuleView = { snapshot, facts: entries([R, X]), spend: () => true };
    const whole = focusRules(snapshot, demands, [original], [binding.kind])[0];
    const onlySecond = focusRules(snapshot, [demands[1]], [original], [binding.kind])[0];
    expect([...whole.propose(view)].map((proposal) => proposal.binding)).toEqual([binding]);
    expect([...onlySecond.propose(view)].map((proposal) => proposal.binding)).toEqual([other]);
    expect([...original.propose(view)].filter((proposal) => proposal.binding === other)).toEqual([]);
  });

  it('keeps ordered triangle hints and independently checked metadata when sharing polygon inference', () => {
    const seen: RuleView[] = [];
    const original: RuleSpec = {
      ...metricPythagoras,
      *propose(view) {
        seen.push(view);
      },
    };
    const polygon = ['A', 'B', 'C', 'D'];
    const focused = focusRules(snapshot, [], [original], [], { infer: [original.id], inferPolygons: [polygon] });
    collect(focused[0], []);
    expect(seen[0].requestedTriangles).toEqual([
      ['C', 'A', 'B'],
      ['C', 'D', 'A'],
      ['D', 'B', 'C'],
      ['D', 'A', 'B'],
    ]);
    expect(Object.isFrozen(seen[0].requestedTriangles)).toBe(true);
    expect(seen[0].requestedTriangleScope).toBe(true);
    expect(focused[0].check).toBe(original.check);
    expect(focused[0].revision).toBe(original.revision);
  });

  it('rejects missing, disabled and conflicting theorem declarations before search', () => {
    const demand = { binding, facts: [R] };
    expect(() => focusRules(snapshot, [demand], [])).toThrow('unregistered rule: metric.pythagoras');
    expect(() => focusRules(snapshot, [demand], [metricPythagoras], [])).toThrow('disables a requested rule');
    expect(() => focusRules(snapshot, [], [metricPythagoras], [], { infer: ['source.admit'] })).toThrow('unregistered rule');
    expect(() => focusRules(snapshot, [], [metricPythagoras, metricPythagoras])).toThrow('Duplicate rule registration');
  });

  it('discovers undeclared theorem applications while keeping checked source admission focused', () => {
    const sourceDemand = { binding: { kind: 'source.admit' as const, source: 'edge' }, facts: [] };
    const inferred = graphRule(binding, [R], [X], 1);
    const rules = [source(), inferred];
    const focused = focusRules(snapshot, [sourceDemand], rules, undefined, { infer: [binding.kind] });
    expect(focused[1]).toBe(inferred);
    const found = search({
      snapshot,
      rules: focused,
      authority: fixtureAuthority,
      context: PILOT_PROOF_CONTEXT,
      goal: (claim) => factKey(claim) === factKey(X),
    });
    expect(found.status).toBe('proved');
    if (found.status !== 'proved') return;
    expect(found.proof.applications.map((app) => app.rule)).toContain(binding.kind);
    expect(replay(snapshot, found.candidate, found.store, rules, {}, fixtureAuthority, { context: PILOT_PROOF_CONTEXT }).ok).toBe(true);
    const omitted = search({
      snapshot,
      rules: focusRules(snapshot, [sourceDemand], rules),
      authority: fixtureAuthority,
      context: PILOT_PROOF_CONTEXT,
      goal: (claim) => factKey(claim) === factKey(X),
    });
    expect(omitted.status).toBe('not-found');
  });

  it('keeps ready finite requests when the same theorem also has explicit independent inference', () => {
    const requested = { binding, facts: [R] };
    const original = graphRule(binding, [R], [X]);
    const [focused] = focusRules(snapshot, [requested], [original], undefined, { infer: [binding.kind], gated: true });
    expect(focused.discovery).toMatchObject({ kind: 'fact-shapes', shapes: [factShape(R)] });
    expect(focused.deferredDiscovery).toBeTypeOf('function');
    expect(focused.check).toBe(original.check);
    expect(focused.cost).toBe(original.cost);
    const view: RuleView = { snapshot, facts: entries([R]), spend: () => true };
    expect([...focused.deferredDiscovery!(view)]).toEqual([...original.propose(view)]);
    expect([...focused.propose(view)]).toEqual([...original.propose(view)]);
  });

  it('passes exact immutable ordered bindings and the complete per-rule fact union', () => {
    const reverse: RuleBinding = { kind: 'metric.pythagoras', at: 'A', a: 'C', b: 'B' };
    let seen: RuleView | undefined;
    // A rule with a bound discovery is enumerated per demand; the union view is the one of a rule without it.
    const original: RuleSpec = {
      ...metricPythagoras,
      boundDiscovery: undefined,
      *propose(view) {
        seen = view;
        yield* metricPythagoras.propose(view);
      },
    };
    const [focused] = focusRules(
      snapshot,
      [
        { binding: reverse, facts: [X] },
        { binding, facts: [R] },
        { binding, facts: [R] },
      ],
      [original],
    );
    collect(focused, entries([Y, X, R]));
    expect(seen!.requestedBindings).toEqual([binding, reverse].sort((a, b) => stableKey(a).localeCompare(stableKey(b))));
    expect(Object.isFrozen(seen!.requestedBindings)).toBe(true);
    expect(seen!.facts.map((f) => f.key)).toEqual([factKey(R), factKey(X)].sort());
    expect(focused.discovery).toMatchObject({ kind: 'fact-shapes', shapes: [factShape(R), factShape(X)].sort() });
    if (focused.discovery?.kind !== 'fact-shapes') throw new Error('Expected conservative descriptor');
    expect(Object.isFrozen(focused.discovery.shapes)).toBe(true);
    expect(focused.discovery.propose).toBeTypeOf('function');
    expect(focused.check).toBe(original.check);
    expect(focused.revision).toBe(original.revision);
  });

  it('standalone captured views never retain future or foreign evidence', () => {
    const { focused, rule } = observedRule();
    const first = entries([R]),
      rev1 = version(first);
    const original = collect(focused, first, rev1);
    expect(original.proposals).toEqual([{ binding, premises: [factKey(R)] }]);
    expect(focused.check).toBe(rule.check);
    const full = entries([R, X, Y]),
      rev2 = version(entries([X, Y]), rev1);
    expect(collect(focused, full, rev2).proposals).toEqual([
      { binding, premises: [factKey(R)] },
      { binding, premises: [factKey(X)] },
    ]);
    const differentValue: Claim = { kind: 'length-sq', segment: ['A', 'B'], value: q('2') };
    collect(focused, entries([R, X, Y, differentValue]), version(entries([differentValue]), rev2));
    expect(collect(focused, first, rev1)).toEqual(original);
    expect(collect(focused, entries([]), version(entries([]))).proposals).toEqual([]);
  });

  it('charges interrupted standalone captures and enumeration without publishing a partial cache', () => {
    const { focused } = observedRule();
    const facts = entries([R, X]);
    const full = collect(focused, facts);
    expect(full.proposals).toHaveLength(2);
    for (let cap = 0; cap <= full.charges; cap++) {
      const partial = collect(focused, facts, undefined, cap);
      expect(partial.charges).toBeLessThanOrEqual(cap);
      expect(partial.proposals).toEqual(full.proposals.slice(0, partial.proposals.length));
    }
    expect(collect(focused, facts)).toEqual(full);
    expect(collect(focused, entries([R])).proposals).toHaveLength(1);
  });

  it('preserves generator order and duplicate declarations rather than suppressing bindings', () => {
    const base = graphRule(binding, [R], [X]);
    const rule: RuleSpec = {
      ...base,
      *propose(view) {
        for (const premises of [
          [factKey(X), factKey(R)],
          [factKey(R), factKey(X)],
          [factKey(X), factKey(R)],
        ]) {
          if (!view.spend()) return;
          yield { binding, premises };
        }
      },
    };
    const [focused] = focusRules(snapshot, [{ binding, facts: [R, X] }], [rule]);
    const facts = entries([R, X]);
    const first = collect(focused, facts),
      again = collect(focused, facts);
    expect(again.proposals).toEqual(first.proposals);
    expect(again.proposals).toHaveLength(3);
    expect(again.charges).toBe(first.charges);
  });

  it('runs certified demands on their complete local union, unmasking a valid binding without bypassing its check', () => {
    const second: RuleBinding = { kind: 'metric.pythagoras', at: 'A', a: 'C', b: 'B' };
    const rule = makeRule({
      id: 'metric.pythagoras',
      family: 'definition',
      chapter: 'foundations',
      cost: 1,
      *bindings() {
        yield binding as Extract<RuleBinding, { kind: 'metric.pythagoras' }>;
        yield second;
      },
      bound: {
        domain: () => true,
        *select(view, actual) {
          const premises = boundPremises(view, [actual.a === 'B' ? R : X]);
          if (premises) yield premises;
        },
      },
      hypotheses(_snapshot, actual, facts) {
        const first = facts.find((claim) => claim.kind === 'length-sq');
        return first && factKey(first) === factKey(actual.a === 'B' ? R : X) ? [first] : null;
      },
      conclude: (_snapshot, actual) => ({ outputs: [actual.a === 'B' ? Y : GOAL], introduces: [] }),
    });
    const [focused] = focusRules(
      snapshot,
      [
        { binding, facts: [R] },
        { binding, facts: [Y] },
        { binding: second, facts: [X] },
      ],
      [rule],
    );
    expect(focused.discovery?.kind).toBe('finite-demands');
    if (focused.discovery?.kind !== 'finite-demands') return;
    expect(focused.discovery.demands).toHaveLength(2);
    expect(focused.discovery.demands.find((d) => stableKey(d.binding) === stableKey(binding))!.shapes).toEqual(
      [factShape(R), factShape(Y)].sort(),
    );
    const full = entries([R, X]);
    const old = [...rule.propose({ snapshot, facts: full, spend: () => true })];
    expect(old).toHaveLength(1);
    const local = collect(focused, full).proposals;
    expect(local).toContainEqual(old[0]);
    expect(local).toContainEqual({ binding: second, premises: [factKey(X)] });
    for (const proposal of local)
      expect(
        rule.check(
          snapshot,
          proposal.binding,
          proposal.premises.map((key) => full.find((f) => f.key === key)!.claim),
        ),
      ).not.toBeNull();
    const wrong: Claim = { kind: 'length-sq', segment: ['A', 'C'], value: q('7') };
    expect(collect(focused, entries([wrong])).proposals).toEqual([]);
    const seedXBinding: RuleBinding = { kind: 'incidence.definition', point: 'C', carrier: { kind: 'line', line: ['A', 'C'] } };
    const rules = [source(), graphRule(seedXBinding, [], [X]), rule];
    const demands = [
      { binding: { kind: 'source.admit', source: 'edge' } as RuleBinding, facts: [] },
      { binding: seedXBinding, facts: [] },
      { binding, facts: [R, Y] },
      { binding: second, facts: [X] },
    ];
    const found = search({
      snapshot,
      rules: focusRules(snapshot, demands, rules),
      authority: fixtureAuthority,
      context: PILOT_PROOF_CONTEXT,
      goal: (claim) => factKey(claim) === factKey(GOAL),
    });
    expect(found.status).toBe('proved');
    expect(Object.values(found.agenda!.proposalWork!).reduce((a, b) => a + b, 0)).toBe(found.stats.proposals);
    expect(Object.values(found.agenda!.combinationWork).reduce((a, b) => a + b, 0)).toBe(found.stats.combinations);
    if (found.status === 'proved')
      expect(replay(snapshot, found.candidate, found.store, rules, {}, fixtureAuthority, { context: PILOT_PROOF_CONTEXT }).ok).toBe(true);
  });

  it('retains new producer alternatives for unchanged facts, chooses cheaper pedagogy and independently replays', () => {
    const goalBinding: RuleBinding = { kind: 'distance.perpendicular', point: 'D', foot: 'A', plane: 'base' };
    const directBinding: RuleBinding = { kind: 'incidence.definition', point: 'A', carrier: { kind: 'line', line: ['A', 'C'] } };
    const laterBinding: RuleBinding = { kind: 'square.centre', square: ['A', 'B', 'C', 'D'], centre: 'A' };
    const specifications = [
      { binding: { kind: 'source.admit', source: 'edge' } as RuleBinding, facts: [] as Claim[], outputs: [R], cost: 0 },
      { binding: directBinding, facts: [], outputs: [X], cost: 5 },
      { binding, facts: [R], outputs: [Y], cost: 0 },
      { binding: laterBinding, facts: [Y], outputs: [X], cost: 1 },
      { binding: goalBinding, facts: [X], outputs: [GOAL], cost: 0 },
    ];
    const rules = specifications.map(({ binding, facts, outputs, cost }) =>
      binding.kind === 'metric.pythagoras'
        ? makeRule({
            id: 'metric.pythagoras',
            family: 'definition',
            chapter: 'foundations',
            cost,
            *bindings(view) {
              if (view.spend()) yield binding;
            },
            hypotheses: () => facts,
            conclude: () => ({ outputs, introduces: [] }),
          })
        : graphRule(binding, facts, outputs, cost),
    );
    const plain = search({
      snapshot,
      rules,
      authority: fixtureAuthority,
      context: PILOT_PROOF_CONTEXT,
      goal: (claim) => factKey(claim) === factKey(GOAL),
    });
    const focused = focusRules(snapshot, specifications, rules);
    const result = search({
      snapshot,
      rules: focused,
      authority: fixtureAuthority,
      context: PILOT_PROOF_CONTEXT,
      goal: (claim) => factKey(claim) === factKey(GOAL),
    });
    expect(result.status).toBe('proved');
    expect(plain.status).toBe('proved');
    if (result.status !== 'proved' || plain.status !== 'proved') return;
    expect(result.proof.cost).toBe(1);
    expect(result.candidate).toEqual(plain.candidate);
    expect(Object.values(result.store).filter((app) => app.rule === goalBinding.kind)).toHaveLength(2);
    expect(replay(snapshot, result.candidate, result.store, rules, {}, fixtureAuthority, { context: PILOT_PROOF_CONTEXT })).toMatchObject({
      ok: true,
    });
    expect(focused.map((rule) => rule.check)).toEqual(rules.map((rule) => rule.check));
  });

  it('cannot make a checked proposal establish an omitted logical premise', () => {
    const [focused] = focusRules(snapshot, [{ binding, facts: [R] }], [graphRule(binding, [R], [X])]);
    collect(focused, entries([R]));
    const bad = application(snapshot, binding, [], [X]),
      graph = candidate([bad]);
    expect(replay(snapshot, graph.candidate, graph.store, [focused], {}, fixtureAuthority, { context: PILOT_PROOF_CONTEXT }).ok).toBe(
      false,
    );
    const seed = application(snapshot, { kind: 'source.admit', source: 'edge' }, [], [R]);
    const root = application(snapshot, binding, [ref(seed)], [X]),
      good = candidate([seed, root]);
    expect(
      replay(snapshot, good.candidate, good.store, [source(), focused], {}, fixtureAuthority, { context: PILOT_PROOF_CONTEXT }).ok,
    ).toBe(true);
  });

  it('rebuilds lookup hints and discards shape and revision hints when independent inference narrows a view', () => {
    const foreign: Claim = { kind: 'length-sq', segment: ['A', 'D'], value: q('1') };
    const index = createFactIndex();
    index.append(entries([R, X, foreign]), () => true);
    const facts = index.capture(undefined, () => true)!;
    let seen: RuleView | undefined;
    const probe: RuleSpec = {
      ...metricPythagoras,
      *propose(view) {
        seen = view;
        expect([...matchingShape<'length-sq'>(view, { kind: 'length-sq', segment: ['A', 'D'] })]).toEqual([]);
      },
    };
    const [focused] = inferRules(snapshot, [], [probe], undefined, { goals: [{ kind: 'length-sq', segment: ['B', 'C'] }] });
    [
      ...focused.propose({
        snapshot,
        facts,
        byKey: index.keyed(facts),
        byShape: index.shaped(facts),
        factRevision: index.revision,
        spend: () => true,
      }),
    ];
    expect(seen).toBeDefined();
    expect(seen!.facts.map((entry) => entry.key)).not.toContain(factKey(foreign));
    expect([...seen!.byKey!.keys()]).toEqual(seen!.facts.map((entry) => entry.key));
    expect(seen!.byShape).toBeUndefined();
    expect(seen!.factRevision).toBeUndefined();
  });

  it('uses checked continuation ports as compiler inventory without turning them into facts or broadening finite scripts', () => {
    const known = { kind: 'length-sq' as const, segment: ['A', 'D'] as const };
    const foreign: Claim = { ...known, value: q('1') };
    let seen: readonly FactEntry[] = [];
    const probe: RuleSpec = {
      ...metricPythagoras,
      *propose(view) {
        seen = view.facts;
      },
    };
    const focused = inferRules(snapshot, [], [probe], undefined, { goals: [{ kind: 'length-sq', segment: ['B', 'C'] }] });
    const continued = continueFocusedRules(snapshot, focused, [known]);
    collect(focused[0], entries([R, X, foreign]));
    expect(seen.map((entry) => entry.key)).not.toContain(factKey(foreign));
    collect(continued[0], entries([R, X, foreign]));
    expect(seen.map((entry) => entry.key)).toContain(factKey(foreign));
    collect(continued[0], []);
    expect(seen).toEqual([]);
    expect(continued[0].check).toBe(probe.check);
    const finite = focusRules(snapshot, [{ binding, facts: [R] }], [probe]);
    expect(continueFocusedRules(snapshot, finite, [known])[0].deferredDiscovery).toBeUndefined();
  });
});
