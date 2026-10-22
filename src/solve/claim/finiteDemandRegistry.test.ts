import { describe, expect, it } from 'vitest';
import { focusRules } from '../planning/focus';
import { graphRule, q, R, X, Y, world } from './core.testSupport';
import { createFactIndex } from './factIndex';
import { factShape } from './factShape';
import {
  createFiniteDemandRegistry,
  sealDemandFamily,
  type DemandFamilyInput,
  type FiniteDemandSpend,
  type FiniteDemandWork,
  type SealedDemandFamily,
} from './finiteDemandRegistry.testSupport';
import { factKey, immutable } from './identity';
import type { Claim, FactEntry, RuleSpec, RuleView } from './types';

const binding = { kind: 'metric.pythagoras', at: 'A', a: 'B', b: 'C' } as const;
const other = { ...binding, a: 'C', b: 'B' } as const;
const entry = (claim: Claim): FactEntry => ({ key: factKey(claim), claim });
function budget(cap = 100_000) {
  const phases: FiniteDemandWork[] = [];
  return {
    phases,
    spend(phase: FiniteDemandWork) {
      if (phases.length >= cap) return false;
      phases.push(phase);
      return true;
    },
  };
}
function input(id = 'family-1'): DemandFamilyInput {
  return {
    symbolicProgram: 'program-1',
    graphNamespace: 'context-1',
    revision: 3,
    id,
    version: 'family-v1',
    rule: { id: binding.kind, revision: 1 },
    alternatives: [{ binding, facts: [R, X, R], conditions: ['positive-lengths'] }],
    hints: {
      requestedBindings: [binding],
      requestedLines: [
        ['A', 'B'],
        ['C', 'D'],
      ],
      requestedLengthRatios: [{ numerator: ['A', 'B'], denominator: ['C', 'D'] }],
      requestedParallelBindings: [{ kind: 'parallel.transitive', first: ['A', 'B'], via: ['A', 'C'], second: ['C', 'D'] }],
      requestedTriangles: [['A', 'B', 'C']],
      requestedTriangleScope: true,
      requestedPolygons: [['A', 'B', 'C', 'D']],
    },
    readFamily: {
      kind: 'complete-declared',
      factoryId: 'fixture-original',
      factoryVersion: '1',
      key: 'whole-family',
      shapes: [factShape(R), factShape(X)],
    },
  };
}
const seal = (value = input()) => sealDemandFamily(value, budget().spend)!;
const registry = (index = createFactIndex(), source = capture(index)) => createFiniteDemandRegistry(input(), source);
function capture(index: ReturnType<typeof createFactIndex>) {
  return { capture: (shapes: readonly string[], spend: () => boolean) => index.capture(shapes, spend), revision: () => index.revision };
}
function register(
  ledger: ReturnType<typeof registry>,
  family: SealedDemandFamily,
  index: ReturnType<typeof createFactIndex>,
  spend: FiniteDemandSpend = budget().spend,
) {
  const staged = ledger.prepare(family, spend);
  if (staged.kind !== 'prepared') throw Error(`Expected prepared family, got ${staged.kind}`);
  const registered = ledger.commit(staged.token);
  expect(registered.factRevision).toBe(index.revision);
  return registered;
}

describe('sealed finite demand families', () => {
  it('owns every raw role, condition and consumed hint without asserting selector completeness', () => {
    const original = input();
    const family = seal(original);
    expect(family.alternatives[0].facts).toEqual([R, X, R]);
    expect(family.alternatives[0].conditions).toEqual(['positive-lengths']);
    expect(family.hints).toEqual(original.hints);
    expect(family.validation).toBe('structural-coverage-only');
    expect(family.selectorCoverage).toBe('unaudited');
    expect(family.readFamily.kind).toBe('complete-declared');
    (original.alternatives[0].facts as unknown as Claim[])[1] = Y;
    (original.hints.requestedLines as unknown as string[][])[0][0] = 'D';
    (original.hints.requestedTriangles as unknown as string[][])[0].reverse();
    expect(family.alternatives[0].facts).toEqual([R, X, R]);
    expect(family.hints.requestedLines).toEqual([
      ['A', 'B'],
      ['C', 'D'],
    ]);
    expect(family.hints.requestedTriangles).toEqual([['A', 'B', 'C']]);
    expect(Object.isFrozen(family.hints.requestedLengthRatios![0].numerator)).toBe(true);
    expect(Object.isFrozen(family.alternatives[0].facts)).toBe(true);
  });

  it('retains raw direction aliases and repeated roles rather than canonicalizing the read language', () => {
    const raw: Claim = { kind: 'length-sq', segment: ['B', 'A'], value: q('1') };
    const value = input();
    const family = seal({ ...value, alternatives: [{ binding, facts: [raw, R, raw] }] });
    expect(family.alternatives[0].facts).toEqual([raw, R, raw]);
    expect(family.alternatives[0].facts[0]).not.toBe(raw);
  });

  it('rejects missing read shapes, changed rule IDs and incomplete requested-binding hints', () => {
    const value = input();
    expect(() => seal({ ...value, readFamily: { ...value.readFamily, shapes: [factShape(R)] } })).toThrow('omits a premise read');
    expect(() => seal({ ...value, rule: { id: 'source.admit', revision: 1 } })).toThrow('rule mismatch');
    expect(() => seal({ ...value, hints: { ...value.hints, requestedBindings: [] } })).toThrow('requested bindings');
    expect(() => seal({ ...value, hints: { ...value.hints, requestedBindings: [binding, other] } })).toThrow('requested bindings');
  });

  it('pays every data occurrence before publishing a seal and stops a repeated shared-branch expansion', () => {
    const paid = budget();
    expect(sealDemandFamily(input(), paid.spend)).not.toBeNull();
    for (let cap = 0; cap < paid.phases.length; cap++) expect(sealDemandFamily(input(), budget(cap).spend)).toBeNull();
    let shared: unknown = ['A', 'B'];
    for (let depth = 0; depth < 24; depth++) shared = [shared, shared];
    const bounded = budget(200);
    const value = { ...input(), hints: { ...input().hints, requestedPolygons: shared } } as unknown as DemandFamilyInput;
    expect(sealDemandFamily(value, bounded.spend)).toBeNull();
    expect(bounded.phases).toHaveLength(200);
    const cyclic: unknown[] = [];
    cyclic.push(cyclic);
    expect(() => seal({ ...input(), hints: { requestedPolygons: cyclic } } as unknown as DemandFamilyInput)).toThrow('Cyclic');
  });

  it('registers late captures atomically and changes query generation even when no facts change', () => {
    const index = createFactIndex(),
      ledger = registry(index);
    index.append([entry(X), entry(R)], () => true);
    const revision = index.revision;
    const first = register(ledger, seal(), index);
    expect(first.queryGeneration).toBe(1);
    expect(first.facts.map((fact) => fact.key)).toEqual([factKey(R), factKey(X)].sort());
    expect(register(ledger, seal(input('family-2')), index).queryGeneration).toBe(2);
    expect(index.revision).toBe(revision);
    expect(ledger.diagnostics()).toEqual({ queryGeneration: 2, registeredFamilies: 2 });
    const fresh: Claim = { kind: 'length-sq', segment: ['A', 'B'], value: q('4') };
    index.append([entry(fresh)], () => true);
    const third = register(ledger, seal(input('family-3')), index);
    expect(third.facts).toHaveLength(3);
    expect(first.facts).toHaveLength(2);
    expect(Object.isFrozen(first.facts)).toBe(true);
  });

  it('keeps failed registration and catch-up entirely unpublished at every charging boundary', () => {
    const index = createFactIndex();
    index.append([entry(R), entry(X)], () => true);
    const family = seal(),
      paid = budget(),
      successful = registry(index);
    const staged = successful.prepare(family, paid.spend);
    expect(staged.kind).toBe('prepared');
    expect(successful.diagnostics().queryGeneration).toBe(0);
    expect(paid.phases).toContain('catch-up');
    for (let cap = 0; cap < paid.phases.length; cap++) {
      const coldIndex = createFactIndex(),
        ledger = registry(coldIndex);
      coldIndex.append([entry(R), entry(X)], () => true);
      expect(ledger.prepare(family, budget(cap).spend)).toEqual({ kind: 'capped' });
      expect(ledger.diagnostics()).toEqual({ queryGeneration: 0, registeredFamilies: 0 });
      expect(register(ledger, family, coldIndex).facts).toHaveLength(2);
    }
  });

  it('makes identical registration idempotent and rejects every kind of sealed-family widening', () => {
    const index = createFactIndex(),
      ledger = registry(index),
      first = register(ledger, seal(), index);
    expect(
      ledger.prepare(seal(), () => {
        throw Error('Idempotence does no new work');
      }),
    ).toEqual({ kind: 'already-registered', registration: first });
    const value = input();
    const changes: DemandFamilyInput[] = [
      { ...value, revision: 4 },
      { ...value, alternatives: [{ binding, facts: [X, R, R] }] },
      { ...value, hints: { ...value.hints, requestedLines: [['A', 'D']] } },
      { ...value, readFamily: { ...value.readFamily, shapes: [...value.readFamily.shapes, factShape(Y)] } },
      {
        ...value,
        alternatives: [...value.alternatives, { binding: other, facts: [X] }],
        hints: { ...value.hints, requestedBindings: [binding, other] },
      },
    ];
    for (const changed of changes) expect(() => ledger.prepare(seal(changed), budget().spend)).toThrow('family conflict');
    expect(ledger.diagnostics().queryGeneration).toBe(1);
    expect(() => ledger.prepare({ ...seal() }, budget().spend)).toThrow('Unsealed');
    expect(() => ledger.prepare(seal({ ...value, symbolicProgram: 'foreign' }), budget().spend)).toThrow('Foreign');
  });

  it('rejects foreign or stale commit tokens and malformed current-index captures', () => {
    const index = createFactIndex(),
      ledger = registry(index),
      family = seal();
    const staged = ledger.prepare(family, budget().spend);
    if (staged.kind !== 'prepared') throw Error('Missing prepared token');
    expect(() => registry().commit(staged.token)).toThrow('Stale');
    register(ledger, seal(input('other')), index);
    expect(() => ledger.commit(staged.token)).toThrow('Stale');
    for (const facts of [[entry(Y)], [entry(R), entry(R)], [{ key: factKey(X), claim: R }]]) {
      expect(() => registry(index, { ...capture(index), capture: () => immutable(facts) }).prepare(family, budget().spend)).toThrow(
        'Invalid finite family fact capture',
      );
    }
  });

  it('preserves the first raw index representative and rejects capture-to-commit revision gaps', () => {
    const index = createFactIndex(),
      ledger = registry(index);
    const raw: Claim = { kind: 'length-sq', segment: ['B', 'A'], value: q('1') };
    index.append([entry(raw), entry(R)], () => true);
    const current = index.capture(input().readFamily.shapes, () => true)!;
    const first = register(ledger, seal(), index);
    expect(first.facts[0]).toBe(current[0]);
    expect(first.facts[0].claim).toBe(current[0].claim);
    expect(first.facts[0].claim).toEqual(raw);
    expect(first.factRevision).toBe(index.revision);
    const staged = ledger.prepare(seal(input('late')), budget().spend);
    if (staged.kind !== 'prepared') throw Error('Missing prepared token');
    index.append([entry(X)], () => true);
    expect(() => ledger.commit(staged.token)).toThrow('Changed finite family fact source');
    expect(ledger.diagnostics()).toEqual({ queryGeneration: 1, registeredFamilies: 1 });
    expect(register(ledger, seal(input('late')), index).facts).toHaveLength(2);
    const mutable = Object.freeze([entry(R)]);
    expect(() => registry(index, { ...capture(index), capture: () => mutable }).prepare(seal(), budget().spend)).toThrow(
      'Invalid finite family fact capture',
    );
  });

  it('rejects a fact source that changes during capture before publishing any token', () => {
    const index = createFactIndex();
    index.append([entry(R)], () => true);
    const source = capture(index);
    const ledger = registry(index, {
      ...source,
      capture(shapes, spend) {
        const facts = source.capture(shapes, spend);
        index.append([entry(X)], () => true);
        return facts;
      },
    });
    expect(() => ledger.prepare(seal(), budget().spend)).toThrow('Changed finite family fact source');
    expect(ledger.diagnostics()).toEqual({ queryGeneration: 0, registeredFamilies: 0 });
    const changed = capture(index),
      bound = registry(index, changed);
    register(bound, seal(), index);
    changed.capture = source.capture;
    expect(() => bound.prepare(seal(), budget().spend)).toThrow('Changed finite family fact source');
  });

  it('exposes why a partial-family postfilter cannot replace the original union selector', () => {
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
    const snapshot = world();
    const view: RuleView = { snapshot, facts: immutable([entry(R), entry(X)]), spend: () => true };
    const whole = focusRules(snapshot, demands, [original], [binding.kind], { finiteOnly: true })[0];
    const onlySecond = focusRules(snapshot, [demands[1]], [original], [binding.kind], { finiteOnly: true })[0];
    expect([...whole.propose(view)].map((proposal) => proposal.binding)).toEqual([binding]);
    expect([...onlySecond.propose(view)].map((proposal) => proposal.binding)).toEqual([other]);
    expect([...original.propose(view)].filter((proposal) => proposal.binding === other)).toEqual([]);
    const family = seal({ ...input(), alternatives: demands, hints: { requestedBindings: [binding, other] } });
    expect(family.alternatives).toEqual(demands);
    expect(family.selectorCoverage).toBe('unaudited');
  });
});
