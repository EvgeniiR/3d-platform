import { describe, expect, it } from 'vitest';
import { application, candidate, fixtureAuthority, fixed, graphRule, q, ref, R, source, world, X, Y } from './core.testSupport';
import { factKey, freezeSnapshot, immutable, stableKey } from './identity';
import { PILOT_PROOF_CONTEXT } from './policy';
import { createReplaySession, replayAncestorProgram, replay as independentReplay } from './replay';
const replay = (snapshot: ProofSnapshot, graph: Candidate, store: ApplicationStore, rules: RuleRegistry, limits?: Partial<SearchLimits>) =>
  independentReplay(snapshot, graph, store, rules, limits, fixtureAuthority, { context: PILOT_PROOF_CONTEXT });
import type { Claim, RuleBinding, RuleSpec, ProofSnapshot, Candidate, ApplicationStore, RuleRegistry, SearchLimits } from './types';

const xBinding: RuleBinding = { kind: 'metric.pythagoras', at: 'A', a: 'B', b: 'C' };
describe('independent immutable application replay', () => {
  it('reuses only immutable checked applications locally and independently replays the final proof', () => {
    const snapshot = world();
    let validations = 0;
    const original = source();
    const rules = [
      {
        ...original,
        check(...args: Parameters<typeof original.check>) {
          validations++;
          return original.check(...args);
        },
      },
    ];
    const app = immutable(application(snapshot, { kind: 'source.admit', source: 'edge' }, [], [R]));
    const graph = candidate([app]);
    const session = createReplaySession(snapshot, rules, {}, fixtureAuthority, PILOT_PROOF_CONTEXT);
    expect(session(graph.candidate, graph.store).ok).toBe(true);
    expect(session(graph.candidate, graph.store).ok).toBe(true);
    expect(validations).toBe(1);
    expect(replay(snapshot, graph.candidate, graph.store, rules).ok).toBe(true);
    expect(validations).toBe(2);
    const tampered = immutable({ ...app, outputs: [X] });
    expect(session(graph.candidate, { [app.id]: tampered }).ok).toBe(false);
    // Cached and independent runs charge identical work, including cached pure checks.
    for (let budget = 0; budget < 30; budget++) {
      const limited = createReplaySession(snapshot, rules, { replayOperations: budget }, fixtureAuthority, PILOT_PROOF_CONTEXT);
      const expected = replay(snapshot, graph.candidate, graph.store, rules, { replayOperations: budget });
      expect(limited(graph.candidate, graph.store).ok).toBe(expected.ok);
      expect(limited(graph.candidate, graph.store).ok).toBe(expected.ok);
    }
  });

  it('rejects re-frozen auxiliary-to-given laundering before source-free replay', () => {
    const original = world();
    const { id: _id, ...data } = original;
    const snapshot = freezeSnapshot({
      ...data,
      points: { ...data.points, M: { origin: 'given', definition: { kind: 'midpoint', a: 'A', b: 'B' } } },
      planes: { ...data.planes, diagonal: { triple: ['A', 'M', 'C'] } },
    });
    const binding: RuleBinding = { kind: 'incidence.definition', point: 'M', carrier: { kind: 'plane', plane: 'diagonal' } };
    const claim: Claim = { kind: 'in-plane', point: 'M', plane: 'diagonal' };
    const app = application(snapshot, binding, [], [claim]);
    const graph = candidate([app]);
    expect(replay(snapshot, graph.candidate, graph.store, [graphRule(binding, [], [claim])])).toMatchObject({
      ok: false,
      error: 'Unverified given authority',
    });
    expect(
      independentReplay(original, graph.candidate, graph.store, [], undefined, undefined, { context: PILOT_PROOF_CONTEXT }),
    ).toMatchObject({ ok: false, error: 'Unverified given authority' });
  });

  it('rechecks hypotheses as well as exact conclusions', () => {
    const snapshot = world(),
      first = application(snapshot, { kind: 'source.admit', source: 'edge' }, [], [R]);
    const rule = graphRule(xBinding, [R], [X], 1);
    const good = application(snapshot, xBinding, [ref(first)], [X]);
    const valid = candidate([good, first], good);
    const result = replay(snapshot, valid.candidate, valid.store, [source(), rule]);
    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.proof.cost).toBe(1);
      expect(result.proof.applications.map((app) => app.id)).toEqual([first.id, good.id]);
      expect(Object.isFrozen(result.proof.applications[1].premises)).toBe(true);
    }
    const unjustified = application(snapshot, xBinding, [], [X]);
    const invalid = candidate([unjustified]);
    expect(replay(snapshot, invalid.candidate, invalid.store, [rule])).toMatchObject({
      ok: false,
      error: 'Rule hypotheses or outputs do not replay',
    });
  });
  it('rejects false certified outputs, missing rules, forged slots and stale snapshots', () => {
    const snapshot = world(),
      first = application(snapshot, { kind: 'source.admit', source: 'edge' }, [], [R]);
    const falseClaim: Claim = { kind: 'length-sq', segment: ['A', 'C'], value: q('9') };
    const bad = application(snapshot, xBinding, [ref(first)], [falseClaim]);
    const graph = candidate([first, bad]);
    expect(replay(snapshot, graph.candidate, graph.store, [source(), graphRule(xBinding, [R], [falseClaim])])).toMatchObject({
      ok: false,
      error: 'False or undefined conclusion',
    });
    expect(replay(snapshot, graph.candidate, graph.store, [source()]).ok).toBe(false);
    expect(replay(snapshot, { ...graph.candidate, root: { ...graph.candidate.root, output: 3 } }, graph.store, [source()]).ok).toBe(false);
    expect(replay({ ...snapshot, id: 'other' }, graph.candidate, graph.store, [source()]).ok).toBe(false);
    expect(replay(snapshot, { ...graph.candidate, root: { ...graph.candidate.root, fact: factKey(Y) } }, graph.store, [source()]).ok).toBe(
      false,
    );
  });
  it('rejects self and mutual cycles before trusting costs or insertion order', () => {
    const snapshot = world();
    const a = { ...application(snapshot, xBinding, [], [X]), id: 'a' };
    const b = { ...application(snapshot, { kind: 'distance.zero', point: 'A', plane: 'base' }, [], [Y]), id: 'b' };
    for (const apps of [
      [{ ...a, premises: [ref(a)] }],
      [
        { ...a, premises: [ref(b)] },
        { ...b, premises: [ref(a)] },
      ],
    ]) {
      const graph = candidate(apps);
      expect(replay(snapshot, graph.candidate, graph.store, []).ok).toBe(false);
      expect(replay(snapshot, graph.candidate, graph.store, [])).toMatchObject({ error: 'Circular application evidence' });
    }
  });
  it('accepts a zero-cost acyclic derivation while explicit ancestor membership excludes it', () => {
    const snapshot = world(),
      first = application(snapshot, { kind: 'source.admit', source: 'edge' }, [], [R]);
    const middle = application(snapshot, xBinding, [ref(first)], [X]);
    const backBinding: RuleBinding = { kind: 'distance.zero', point: 'A', plane: 'base' };
    const back = application(snapshot, backBinding, [ref(middle)], [R]);
    const graph = candidate([first, middle, back]);
    const rules = [source(), graphRule(xBinding, [R], [X]), graphRule(backBinding, [X], [R])];
    expect(replay(snapshot, graph.candidate, graph.store, rules).ok).toBe(true);
    expect(
      replayAncestorProgram(snapshot, graph.candidate, graph.store, rules, {}, fixtureAuthority, { context: PILOT_PROOF_CONTEXT }),
    ).toMatchObject({ ok: false, error: 'Conclusion depends on itself' });
  });
  it('fixes the exact premise producer even if an alternative is added to the archive', () => {
    const snapshot = world(),
      first = application(snapshot, { kind: 'source.admit', source: 'edge' }, [], [R]);
    const second = application(snapshot, xBinding, [ref(first)], [X]);
    const graph = candidate([first, second]);
    const alternative = application(snapshot, { kind: 'distance.zero', point: 'A', plane: 'base' }, [], [R]);
    const stored = { ...graph.store, [alternative.id]: alternative };
    const result = replay(snapshot, graph.candidate, stored, [source(), graphRule(xBinding, [R], [X], 2)]);
    expect(result.ok).toBe(true);
    if (result.ok) expect(result.proof.applications[1].premises).toEqual([ref(first)]);
    expect(stableKey(graph.store[second.id])).toBe(stableKey(second));
  });
  it('requires auxiliary construction ownership in the consumer ancestry', () => {
    const original = world();
    const { id: _id, ...data } = original;
    const snapshot = freezeSnapshot({
      ...data,
      points: { ...data.points, M: { origin: 'auxiliary', definition: { kind: 'midpoint', a: 'A', b: 'B' } } },
    });
    const division: Claim = { kind: 'division', point: 'M', a: 'A', b: 'B', t: q('1/2') };
    const binding: RuleBinding = { kind: 'construction.midpoint', point: 'M', a: 'A', b: 'B' };
    const construction: RuleSpec = {
      ...graphRule(binding, [], [division], 0, 'step'),
      check: () => ({ outputs: [division], introduces: ['M'] }),
    };
    const built = application(snapshot, binding, [], [division], ['M']);
    const output: Claim = { kind: 'on-line', point: 'M', line: ['A', 'B'] };
    const consumerBinding: RuleBinding = { kind: 'incidence.affine', point: 'M', carrier: { kind: 'line', line: ['A', 'B'] } };
    const used = application(snapshot, consumerBinding, [ref(built)], [output]);
    const graph = candidate([built, used]);
    expect(replay(snapshot, graph.candidate, graph.store, [construction, graphRule(consumerBinding, [division], [output])])).toMatchObject({
      ok: true,
      proof: { cost: 2 },
    });
    const stolen = application(snapshot, consumerBinding, [], [output]);
    const bad = candidate([stolen]);
    expect(replay(snapshot, bad.candidate, { ...bad.store, [built.id]: built }, [graphRule(consumerBinding, [], [output])])).toMatchObject({
      ok: false,
      error: 'Point absent from premise ancestry',
    });
    const mismatch = freezeSnapshot({ ...data, points: { ...data.points, M: fixed(0, 0, 0) } });
    const forged = application(mismatch, binding, [], [division], ['M']);
    const forgedGraph = candidate([forged]);
    expect(replay(mismatch, forgedGraph.candidate, forgedGraph.store, [construction]).ok).toBe(false);
  });
  it('charges shared multi-output ancestry once per needed query instead of copying its closure per reference', () => {
    const snapshot = world();
    const outputs: Claim[] = [
      R,
      X,
      Y,
      { kind: 'length-sq', segment: ['B', 'C'], value: q('2') },
      ...(['B', 'C', 'D'] as const).flatMap((end): Claim[] => [
        { kind: 'on-line', point: 'A', line: ['A', end] },
        { kind: 'on-line', point: end, line: ['A', end] },
      ]),
      ...(['A', 'B', 'C'] as const).map((point): Claim => ({ kind: 'in-plane', point, plane: 'base' })),
      { kind: 'orthogonal-directions', first: ['A', 'B'], second: ['A', 'C'] },
      { kind: 'orthogonal-directions', first: ['A', 'B'], second: ['A', 'D'] },
      { kind: 'orthogonal-directions', first: ['A', 'C'], second: ['A', 'D'] },
      { kind: 'distance-sq', point: 'D', plane: 'base', value: q('1') },
    ];
    const seed = application(snapshot, xBinding, [], outputs);
    const binding: RuleBinding = { kind: 'distance.zero', point: 'A', plane: 'base' };
    const output: Claim = { kind: 'length-sq', segment: ['C', 'D'], value: q('2') };
    const root = application(
      snapshot,
      binding,
      outputs.map((_, i) => ref(seed, i)),
      [output],
    );
    const graph = immutable(candidate([seed, root]));
    const rules = [graphRule(xBinding, [], outputs), graphRule(binding, outputs, [output])];
    const limits = { replayOperations: 250 };
    expect(replay(snapshot, graph.candidate, graph.store, rules, limits).ok).toBe(true);
    const partial = createReplaySession(snapshot, rules, limits, fixtureAuthority, PILOT_PROOF_CONTEXT);
    expect(partial(graph.candidate, graph.store).ok).toBe(true);
    expect(partial(graph.candidate, graph.store).ok).toBe(true);
    expect(replay(snapshot, graph.candidate, graph.store, rules, { replayOperations: 1 })).toMatchObject({
      ok: false,
      error: 'Replay operation budget',
    });
  });

  it('checks complete cooutputs while accepting repeated facts from acyclic ancestor and sibling producers', () => {
    const snapshot = world();
    const secondBinding: RuleBinding = { kind: 'distance.zero', point: 'A', plane: 'base' };
    const rootBinding: RuleBinding = { kind: 'distance.perpendicular', point: 'D', foot: 'A', plane: 'base' };
    const first = application(snapshot, xBinding, [], [R, X]);
    const repeated = application(snapshot, secondBinding, [ref(first, 0)], [X]);
    const bad = candidate([first, repeated]);
    const repeatedRules = [graphRule(xBinding, [], [R, X]), graphRule(secondBinding, [R], [X])];
    expect(replay(snapshot, bad.candidate, bad.store, repeatedRules).ok).toBe(true);
    expect(
      replayAncestorProgram(snapshot, bad.candidate, bad.store, repeatedRules, {}, fixtureAuthority, { context: PILOT_PROOF_CONTEXT }),
    ).toMatchObject({ ok: false, error: 'Conclusion depends on itself' });

    const sibling = application(snapshot, secondBinding, [], [R]);
    const root = application(snapshot, rootBinding, [ref(first, 1), ref(first, 0), ref(sibling)], [Y]);
    const good = immutable(candidate([first, sibling, root]));
    const rules = [graphRule(xBinding, [], [R, X]), graphRule(secondBinding, [], [R]), graphRule(rootBinding, [X, R, R], [Y])];
    const full = replay(snapshot, good.candidate, good.store, rules);
    expect(full.ok).toBe(true);
    const partial = createReplaySession(snapshot, rules, {}, fixtureAuthority, PILOT_PROOF_CONTEXT);
    expect(partial(good.candidate, good.store)).toEqual(full);
    expect(partial(good.candidate, good.store)).toEqual(full);
    expect(replay(snapshot, { ...good.candidate, applications: [...good.candidate.applications].reverse() }, good.store, rules)).toEqual(
      full,
    );
    // Each reference is still checked even when another output uses the same producer.
    const corrupt = { ...root, premises: [{ ...ref(first), output: 99 }, ref(first), ref(sibling)] };
    const corrupted = candidate([first, sibling, corrupt]);
    expect(replay(snapshot, corrupted.candidate, corrupted.store, rules)).toMatchObject({ ok: false, error: 'Missing evidence output' });
  });

  it('does not borrow introduced points or construction parents from a reachable sibling branch', () => {
    const base = world();
    const snapshot = freezeSnapshot({
      ...base,
      points: {
        ...base.points,
        M: { origin: 'auxiliary', definition: { kind: 'midpoint', a: 'A', b: 'B' } },
        N: { origin: 'auxiliary', definition: { kind: 'midpoint', a: 'M', b: 'C' } },
      },
    });
    const m: Claim = { kind: 'division', point: 'M', a: 'A', b: 'B', t: q('1/2') };
    const n: Claim = { kind: 'division', point: 'N', a: 'M', b: 'C', t: q('1/2') };
    const mBinding: RuleBinding = { kind: 'construction.midpoint', point: 'M', a: 'A', b: 'B' };
    const nBinding: RuleBinding = { kind: 'construction.midpoint', point: 'N', a: 'M', b: 'C' };
    const construction: RuleSpec = {
      ...graphRule(mBinding, [], [m]),
      check: (_s, b, premises) => {
        if (b.kind !== 'construction.midpoint') return null;
        return b.point === 'M' && !premises.length
          ? { outputs: [m], introduces: ['M'] }
          : b.point === 'N' && premises.length === 1 && factKey(premises[0]) === factKey(m)
            ? { outputs: [n], introduces: ['N'] }
            : null;
      },
    };
    const built = application(snapshot, mBinding, [], [m], ['M']);
    const consumerBinding: RuleBinding = { kind: 'incidence.affine', point: 'M', carrier: { kind: 'line', line: ['A', 'B'] } };
    const member: Claim = { kind: 'on-line', point: 'M', line: ['A', 'B'] };
    const rootBinding: RuleBinding = { kind: 'distance.zero', point: 'A', plane: 'base' };
    for (const permitted of [false, true]) {
      const consumer = application(snapshot, consumerBinding, permitted ? [ref(built)] : [], [member]);
      const root = application(snapshot, rootBinding, [ref(built), ref(consumer)], [R]);
      const graph = candidate([built, consumer, root]);
      const result = replay(snapshot, graph.candidate, graph.store, [
        construction,
        graphRule(consumerBinding, permitted ? [m] : [], [member]),
        graphRule(rootBinding, [m, member], [R]),
      ]);
      expect(result).toMatchObject(permitted ? { ok: true } : { ok: false, error: 'Point absent from premise ancestry' });
    }
    const stolen = application(snapshot, nBinding, [], [n], ['N']);
    const root = application(snapshot, rootBinding, [ref(built), ref(stolen)], [R]);
    const graph = candidate([built, stolen, root]);
    expect(replay(snapshot, graph.candidate, graph.store, [construction, graphRule(rootBinding, [m, n], [R])])).toMatchObject({
      ok: false,
      error: 'Construction before its parents',
    });
  });

  it('bounds replay operations, graph depth, and undefined carriers', () => {
    const snapshot = world(),
      first = application(snapshot, { kind: 'source.admit', source: 'edge' }, [], [R]);
    const next = application(snapshot, xBinding, [ref(first)], [X]);
    const graph = candidate([first, next]);
    for (const limits of [{ replayOperations: 1 }, { depth: 1 }, { applications: 1 }])
      expect(replay(snapshot, graph.candidate, graph.store, [source(), graphRule(xBinding, [R], [X])], limits).ok).toBe(false);
    const planeBinding: RuleBinding = { kind: 'distance.zero', point: 'A', plane: 'missing' };
    const missing = application(snapshot, planeBinding, [], [{ kind: 'in-plane', point: 'A', plane: 'missing' }]);
    const bad = candidate([missing]);
    expect(replay(snapshot, bad.candidate, bad.store, [graphRule(planeBinding, [], missing.outputs)])).toMatchObject({
      ok: false,
      error: 'Unknown plane definition',
    });
  });
});
