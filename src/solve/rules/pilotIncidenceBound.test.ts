import { describe, expect, it } from 'vitest';
import { fixed, q, R, world, X, Y } from '../claim/core.testSupport';
import { factKey, immutable } from '../claim/identity';
import type { BoundRuleView, Claim, ProofSnapshot, ProposalWorkPhase, RuleBinding, RuleSpec } from '../claim/types';
import {
  boundExistence,
  boundPremises,
  makeRule,
  result,
  incidenceDefinition,
  incidenceAffine,
  incidenceLineInPlane,
  incidencePointOnContainedLine,
  perpendicularPlaneDirection,
  perpendicularTwoDirections,
} from './pilotIncidence';

const binding = { kind: 'metric.pythagoras', at: 'A', a: 'B', b: 'C' } as const;
function fixture(select: (view: BoundRuleView) => Iterable<readonly Claim[]>, domain = (view: BoundRuleView) => view.spend()) {
  let checks = 0;
  const rule = makeRule({
    id: binding.kind,
    family: 'planimetry',
    chapter: 'planimetry',
    cost: 1,
    *bindings() {
      yield binding;
    },
    hypotheses: () => [R, X],
    conclude() {
      checks++;
      return result(Y);
    },
    bound: { domain, select },
  });
  return { rule, checks: () => checks };
}
function collect(rule: RuleSpec, claims: readonly Claim[], cap = 1000, actual: RuleBinding = binding, snapshot: ProofSnapshot = world()) {
  const phases: ProposalWorkPhase[] = [];
  let stopped = false;
  const proposals = [
    ...rule.boundDiscovery!.propose(
      {
        snapshot,
        facts: immutable(claims.map((claim) => ({ key: factKey(claim), claim }))),
        spend(phase = 'legacy') {
          if (stopped || phases.length >= cap) {
            stopped = true;
            return false;
          }
          phases.push(phase);
          return true;
        },
      },
      actual,
    ),
  ];
  return { proposals, phases, stopped };
}

describe('certified finite-binding factory contract', () => {
  it('requires explicit certification and keeps ordinary proposer and checker behavior', () => {
    const f = fixture(function* (view) {
      const p = boundPremises(view, [R, X]);
      if (p) yield p;
    });
    const found = collect(f.rule, [R, X]);
    expect(found.proposals).toEqual([{ binding, premises: [factKey(R), factKey(X)] }]);
    expect(f.checks()).toBe(0);
    expect(f.rule.check(world(), binding, [R, X])).toEqual(result(Y));
    expect(f.checks()).toBe(1);
    expect(found.phases).toContain('selection');
    expect(found.phases).toContain('domain');
    expect(found.phases).toContain('selector');
    const raw = makeRule({
      id: binding.kind,
      family: 'planimetry',
      chapter: 'planimetry',
      cost: 1,
      *bindings() {
        yield binding;
      },
      hypotheses: () => [R, X],
      conclude: () => result(Y),
    });
    expect(raw.boundDiscovery).toBeUndefined();
    expect([
      ...raw.propose({ snapshot: world(), facts: [R, X].map((claim) => ({ key: factKey(claim), claim })), spend: () => true }),
    ]).toEqual(found.proposals);
  });

  it('checks domain, binding kind, actual membership and literal ordered premise lists', () => {
    const f = fixture(function* () {
      yield [R, X];
      yield [X, R];
      yield [Y];
    });
    expect(collect(f.rule, [R, X]).proposals.map((p) => p.premises)).toEqual([
      [factKey(R), factKey(X)],
      [factKey(X), factKey(R)],
    ]);
    expect(collect(f.rule, [R]).proposals).toEqual([]);
    expect(collect(f.rule, [R, X], 1000, { kind: 'source.admit', source: 'edge' }).proposals).toEqual([]);
    expect(
      collect(
        fixture(
          function* () {
            yield [];
          },
          () => false,
        ).rule,
        [],
      ).proposals,
    ).toEqual([]);
  });

  it('meters every local fact scan, including rejected entries, and preserves multiple witnesses', () => {
    const f = fixture(function* (view) {
      for (const claim of view.matching('length-sq', (claim) => claim.segment.includes('A'))) yield [claim];
    });
    const found = collect(f.rule, [R, X, Y, { kind: 'in-plane', point: 'A', plane: 'base' }]);
    expect(found.proposals.map((p) => p.premises)).toEqual([R, X, Y].map((claim) => [factKey(claim)]));
    expect(found.phases.filter((phase) => phase === 'selection')).toHaveLength(4);
    // Four paid visits, three list/membership/yield triples, and one selector-entry charge.
    expect(found.phases.filter((phase) => phase === 'selector')).toHaveLength(14);
  });

  it('does not promote exact numeric truth or suppress independent checking', () => {
    const wrong: Claim = { kind: 'length-sq', segment: ['A', 'B'], value: q('7') };
    const f = fixture(function* (view) {
      for (const claim of view.matching('length-sq')) yield [claim];
    });
    expect(collect(f.rule, []).proposals).toEqual([]);
    expect(collect(f.rule, [wrong]).proposals).toHaveLength(1);
    expect(f.rule.check(world(), binding, [wrong])).toBeNull();
    expect(f.checks()).toBe(0);
  });

  it('never emits after a failed spend, even if a selector ignores the failure', () => {
    const f = fixture(function* (view) {
      while (view.spend()) {
        /* Deliberate paid tail. */
      }
      yield [];
    });
    for (let cap = 0; cap < 20; cap++) {
      const found = collect(f.rule, [R, X], cap);
      expect(found.proposals).toEqual([]);
      expect(found.phases).toHaveLength(cap);
      expect(found.stopped).toBe(true);
    }
  });

  it('enumerates paid existence witnesses while preserving given points and definition ownership', () => {
    const snapshot: ProofSnapshot = {
      ...world(),
      points: { ...world().points, M: { origin: 'auxiliary', definition: { kind: 'midpoint', a: 'A', b: 'B' } } },
    };
    const first: Claim = { kind: 'division', point: 'M', a: 'A', b: 'B', t: q('1/2') };
    const second: Claim = { kind: 'division', point: 'M', a: 'B', b: 'C', t: q('1/3') };
    const f = fixture((view) => boundExistence(view, ['A', 'M', 'M']));
    expect(collect(f.rule, [first, second], 1000, binding, snapshot).proposals.map((p) => p.premises)).toEqual([
      [factKey(first)],
      [factKey(second)],
    ]);
    expect(collect(f.rule, [], 1000, binding, snapshot).proposals).toEqual([]);
    expect(collect(fixture((view) => boundExistence(view, ['A'])).rule, []).proposals).toEqual([{ binding, premises: [] }]);
    expect(collect(fixture((view) => boundExistence(view, ['unknown'])).rule, []).proposals).toEqual([]);
  });
});

describe('certified incidence schemas', () => {
  const member = (point: string): Claim => ({ kind: 'in-plane', point, plane: 'base' });
  const on = (point: string, line: readonly [string, string]): Claim => ({ kind: 'on-line', point, line });
  const contained = (line: readonly [string, string]): Claim => ({ kind: 'line-in-plane', line, plane: 'base' });
  const normal: Claim = { kind: 'line-perp-plane', line: ['A', 'D'], plane: 'base' };
  const right = (line: readonly [string, string]): Claim => ({ kind: 'orthogonal-directions', first: ['A', 'D'], second: line });
  const cases: readonly [RuleSpec, RuleBinding, readonly Claim[]][] = [
    [incidenceDefinition, { kind: 'incidence.definition', point: 'A', carrier: { kind: 'plane', plane: 'base' } }, []],
    [incidenceLineInPlane, { kind: 'incidence.line-in-plane', line: ['A', 'B'], plane: 'base' }, [member('A'), member('B')]],
    [
      incidencePointOnContainedLine,
      { kind: 'incidence.point-on-contained-line', point: 'A', line: ['A', 'B'], plane: 'base' },
      [on('A', ['A', 'B']), contained(['A', 'B'])],
    ],
    [
      perpendicularPlaneDirection,
      { kind: 'perpendicular.plane-direction', normal: ['A', 'D'], line: ['A', 'B'], plane: 'base' },
      [normal, contained(['A', 'B'])],
    ],
    [
      perpendicularTwoDirections,
      { kind: 'perpendicular.two-directions', line: ['A', 'D'], first: ['A', 'B'], second: ['A', 'C'], plane: 'base', intersection: 'A' },
      [right(['A', 'B']), right(['A', 'C']), contained(['A', 'B']), contained(['A', 'C']), on('A', ['A', 'B']), on('A', ['A', 'C'])],
    ],
  ];
  it.each(cases)('preserves old checked ordered premises for %j', (rule, actual, facts) => {
    const view = {
      snapshot: world(),
      facts: facts.map((claim) => ({ key: factKey(claim), claim })),
      requestedLines: [
        ['A', 'B'],
        ['A', 'C'],
      ] as const,
      spend: () => true,
    };
    const old = [...rule.propose(view)].filter((p) => JSON.stringify(p.binding) === JSON.stringify(actual));
    expect(old.length).toBeGreaterThan(0);
    const found = collect(rule, facts, 1000, actual).proposals;
    expect(found).toContainEqual({ binding: actual, premises: facts.map(factKey) });
    for (const proposal of old) expect(found).toContainEqual(proposal);
    expect(rule.check(world(), actual, facts)).not.toBeNull();
    for (let i = 0; i < facts.length; i++)
      expect(
        collect(
          rule,
          facts.filter((_, j) => i !== j),
          1000,
          actual,
        ).proposals,
      ).toEqual([]);
  });

  it('retains seeded-source suppression, auxiliary existence and invalid carrier guards', () => {
    const actual: RuleBinding = { kind: 'incidence.definition', point: 'A', carrier: { kind: 'plane', plane: 'base' } };
    const seeded = {
      ...world(),
      sources: { plane: { claim: member('A'), origin: { kind: 'template' as const, clause: 'stated-plane' } } },
    };
    expect(collect(incidenceDefinition, [], 1000, actual, seeded).proposals).toEqual([]);
    const snapshot: ProofSnapshot = {
      ...world(),
      points: { ...world().points, M: { origin: 'auxiliary', definition: { kind: 'midpoint', a: 'A', b: 'B' } } },
    };
    const aux: RuleBinding = { kind: 'incidence.definition', point: 'M', carrier: { kind: 'line', line: ['M', 'C'] } };
    expect(collect(incidenceDefinition, [], 1000, aux, snapshot).proposals).toEqual([]);
    const witness: Claim = { kind: 'division', point: 'M', a: 'A', b: 'B', t: q('1/2') };
    expect(collect(incidenceDefinition, [witness], 1000, aux, snapshot).proposals).toHaveLength(1);
    expect(incidenceDefinition.check(snapshot, aux, [witness])).not.toBeNull();
    expect(
      collect(incidenceLineInPlane, [member('A')], 1000, { kind: 'incidence.line-in-plane', line: ['A', 'A'], plane: 'base' }).proposals,
    ).toEqual([]);
    expect(collect(incidenceDefinition, [], 1000, { ...actual, point: 'D' }).proposals).toEqual([]);
  });

  it('retains a legacy witness when another division exposes its target carrier', () => {
    const snapshot: ProofSnapshot = {
      ...world(),
      points: {
        A: fixed(0, 0, 0),
        B: fixed(2, 0, 0),
        C: fixed(-1, 0, 0),
        D: fixed(3, 0, 0),
        P: { origin: 'auxiliary', definition: { kind: 'midpoint', a: 'A', b: 'B' } },
      },
      planes: {},
      sources: {},
    };
    const actual: RuleBinding = { kind: 'incidence.affine', point: 'P', carrier: { kind: 'line', line: ['C', 'D'] } };
    const selected: Claim = { kind: 'division', point: 'P', a: 'A', b: 'B', t: q('1/2') };
    const exposing: Claim = { kind: 'division', point: 'P', a: 'C', b: 'D', t: q('1/2') };
    const local = [selected, on('A', ['C', 'D']), on('B', ['C', 'D'])];
    const old = [
      ...incidenceAffine.propose({
        snapshot,
        facts: [selected, exposing, ...local.slice(1)].map((claim) => ({ key: factKey(claim), claim })),
        spend: () => true,
      }),
    ].filter((proposal) => JSON.stringify(proposal.binding) === JSON.stringify(actual));
    expect(old).toEqual([{ binding: actual, premises: local.map(factKey) }]);
    expect(collect(incidenceAffine, local, 1000, actual, snapshot).proposals).toEqual(old);
    expect(incidenceAffine.check(snapshot, actual, local)).not.toBeNull();
    for (let missing = 0; missing < local.length; missing++) {
      const incomplete = local.filter((_, index) => index !== missing);
      expect(collect(incidenceAffine, incomplete, 1000, actual, snapshot).proposals).toEqual([]);
      expect(incidenceAffine.check(snapshot, actual, incomplete)).toBeNull();
    }
  });

  it('enumerates compatible affine witnesses and endpoint lists without deriving them from coordinates', () => {
    const snapshot: ProofSnapshot = {
      ...world(),
      points: { ...world().points, E: fixed(2, 0, 0), M: { origin: 'auxiliary', definition: { kind: 'midpoint', a: 'A', b: 'B' } } },
    };
    const actual: RuleBinding = { kind: 'incidence.affine', point: 'M', carrier: { kind: 'plane', plane: 'base' } };
    const divisions: Claim[] = [
      { kind: 'division', point: 'M', a: 'A', b: 'B', t: q('1/2') },
      { kind: 'division', point: 'M', a: 'A', b: 'E', t: q('1/4') },
    ];
    const facts = [...divisions, member('A'), member('B'), member('E')];
    const found = collect(incidenceAffine, facts, 1000, actual, snapshot);
    expect(found.proposals).toHaveLength(2);
    for (const proposal of found.proposals) {
      const premises = proposal.premises.map((key) => facts.find((f) => factKey(f) === key)!);
      expect(incidenceAffine.check(snapshot, actual, premises)).not.toBeNull();
    }
    expect(collect(incidenceAffine, facts.slice(0, 2), 1000, actual, snapshot).proposals).toEqual([]);
    const endpoint: Claim = { kind: 'division', point: 'A', a: 'A', b: 'B', t: q('0') };
    const endpointBinding: RuleBinding = { ...actual, point: 'A' };
    const endpointFacts = [endpoint, member('A'), member('B')];
    const endpointProposals = collect(incidenceAffine, endpointFacts, 1000, endpointBinding).proposals;
    expect(endpointProposals.map((p) => p.premises.length)).toEqual([3, 2]);
    for (const p of endpointProposals)
      expect(
        incidenceAffine.check(
          world(),
          endpointBinding,
          p.premises.map((key) => endpointFacts.find((f) => factKey(f) === key)!),
        ),
      ).not.toBeNull();
    for (let cap = 0; cap < found.phases.length; cap++) {
      const partial = collect(incidenceAffine, facts, cap, actual, snapshot);
      expect(partial.phases.length).toBeLessThanOrEqual(cap);
      expect(partial.proposals).toEqual(found.proposals.slice(0, partial.proposals.length));
    }
  });
});
