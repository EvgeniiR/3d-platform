import { describe, expect, it } from 'vitest';
import { parseExact } from '../../math/parse';
import { RAD_ONE, radNeg, radSub } from '../../math/rad';
import { v3int, vScale } from '../../math/vec3';
import { application, candidate, fixed, ref } from '../claim/core.testSupport';
import { factKey, freezeSnapshot, stableKey } from '../claim/identity';
import { applicationCost } from '../claim/policy';
import { replay } from '../claim/replay';
import { holds } from '../claim/truth';
import type { Claim, RuleBinding, RuleSpec } from '../claim/types';
import { CONCURRENCY_RULES, positionConcurrent } from './concurrency';

type Binding = Extract<RuleBinding, { kind: 'position.concurrent' }>;

/** Isolated typed hypotheses exercise the leaf, not a production source-admission shortcut. */
function fixture(share = '1/3', scale = '1', prefix = '') {
  const id = (name: string) => prefix + name,
    t = parseExact(share),
    unit = parseExact(scale),
    segments: Binding['segments'] = [
      [id('A'), id('B')],
      [id('C'), id('D')],
      [id('E'), id('F')],
    ];
  const points = Object.fromEntries(
    segments.flatMap((segment, axis) => {
      const direction = vScale(v3int(axis === 0 ? 3 : 0, axis === 1 ? 3 : 0, axis === 2 ? 3 : 0), unit);
      return segment.map((name, index) => [
        name,
        {
          origin: 'given' as const,
          name: `Teacher ${name}`,
          definition: { kind: 'fixed' as const, position: vScale(direction, index === 0 ? radNeg(t) : radSub(RAD_ONE, t)) },
        },
      ]);
    }),
  );
  const snapshot = freezeSnapshot({
    points: { ...points, [id('T')]: fixed(0, 0, 0), [id('U')]: fixed(0, 0, 0) },
    planes: {},
    sources: {},
    reservedNames: [],
  });
  const binding: Binding = { kind: 'position.concurrent', segments, point: id('T') };
  const divisions: Claim[] = segments.map(([a, b]) => ({ kind: 'division', point: binding.point, a, b, t }));
  const nonparallel: Claim = { kind: 'not-parallel-directions', first: segments[0], second: segments[1] };
  return { snapshot, binding, premises: [...divisions, nonparallel], id };
}

describe('retained strict-division concurrency leaf', () => {
  it('keeps ordered roles, reversed source divisions, names and positive exact scales', () => {
    for (const scale of ['1/3', 'sqrt(2)', '7'])
      for (const prefix of ['', 'renamed-']) {
        const f = fixture('1/3', scale, prefix),
          before = stableKey(f.snapshot);
        for (const order of [
          [0, 1, 2],
          [0, 2, 1],
          [1, 0, 2],
          [1, 2, 0],
          [2, 0, 1],
          [2, 1, 0],
        ])
          for (let mask = 0; mask < 8; mask++) {
            const segments = order.map((index, slot) =>
              mask & (1 << slot) ? [...f.binding.segments[index]].reverse() : f.binding.segments[index],
            ) as unknown as Binding['segments'];
            const binding: Binding = { ...f.binding, segments };
            // Each source is deliberately reversed relative to its requested carrier, with t -> 1-t.
            const inputs: Claim[] = segments.map(([a, b]) => ({
              kind: 'division',
              point: binding.point,
              a: b,
              b: a,
              t: parseExact(a.endsWith('A') || a.endsWith('C') || a.endsWith('E') ? '2/3' : '1/3'),
            }));
            inputs.push({ kind: 'not-parallel-directions', first: segments[1], second: segments[0] });
            expect(inputs.every((claim) => holds(f.snapshot, claim))).toBe(true);
            expect(positionConcurrent.check(f.snapshot, binding, inputs)).toEqual({
              outputs: [{ kind: 'segments-concurrent', segments, point: binding.point }],
              introduces: [],
            });
            expect([
              ...positionConcurrent.propose({
                snapshot: f.snapshot,
                facts: inputs.map((claim) => ({ key: factKey(claim), claim })),
                requestedBindings: [binding],
                spend: () => true,
              }),
            ]).toEqual([{ binding, premises: inputs.map(factKey) }]);
          }
        expect(stableKey(f.snapshot)).toBe(before);
      }
    expect(positionConcurrent.cost).toBe(0);
    expect(positionConcurrent.family).toBe('definition');
    expect(positionConcurrent.chapter).toBe('parallelism');
    expect(
      applicationCost(positionConcurrent, { introduces: [] }, { chapter: 'foundations', method: 'synthetic', allowBeyondSyllabus: false }),
    ).toBe(1);
    expect(
      applicationCost(positionConcurrent, { introduces: [] }, { chapter: 'parallelism', method: 'synthetic', allowBeyondSyllabus: false }),
    ).toBe(0);
  });

  it('requires all four ordered typed premises and the same semantic point', () => {
    const f = fixture();
    for (const segments of [f.binding.segments.slice(0, 2), [...f.binding.segments, f.binding.segments[0]]]) {
      expect(positionConcurrent.check(f.snapshot, { ...f.binding, segments } as unknown as Binding, f.premises)).toBeNull();
    }
    for (let index = 0; index < 4; index++)
      expect(
        positionConcurrent.check(
          f.snapshot,
          f.binding,
          f.premises.filter((_, i) => i !== index),
        ),
      ).toBeNull();
    expect(positionConcurrent.check(f.snapshot, f.binding, [f.premises[1], f.premises[0], ...f.premises.slice(2)])).toBeNull();
    const alias = f.premises.map((claim, index) => (index === 2 && claim.kind === 'division' ? { ...claim, point: 'U' } : claim));
    expect(alias.every((claim) => holds(f.snapshot, claim))).toBe(true);
    expect(positionConcurrent.check(f.snapshot, f.binding, alias)).toBeNull();
  });

  it('accepts different proved interior shares on the three carriers', () => {
    const f = fixture(),
      { id: _, ...data } = f.snapshot;
    const snapshot = freezeSnapshot({
      ...data,
      points: { ...data.points, C: fixed(0, -1, 0), D: fixed(0, 1, 0), E: fixed(0, 0, -2), F: fixed(0, 0, 3) },
    });
    const inputs: Claim[] = [
      f.premises[0],
      { kind: 'division', point: 'T', a: 'C', b: 'D', t: parseExact('1/2') },
      { kind: 'division', point: 'T', a: 'F', b: 'E', t: parseExact('3/5') },
      f.premises[3],
    ];
    expect(inputs.every((claim) => holds(snapshot, claim))).toBe(true);
    expect(positionConcurrent.check(snapshot, f.binding, inputs)).not.toBeNull();
  });

  it('rejects actual endpoint and extension meetings in either orientation', () => {
    for (const share of ['0', '1', '-1/2', '3/2']) {
      const f = fixture(share);
      expect(f.premises.every((claim) => holds(f.snapshot, claim))).toBe(true);
      for (const reverse of [false, true]) {
        const inputs = f.premises.map((claim) =>
          reverse && claim.kind === 'division' ? { ...claim, a: claim.b, b: claim.a, t: radSub(RAD_ONE, claim.t) } : claim,
        );
        expect(positionConcurrent.check(f.snapshot, f.binding, inputs)).toBeNull();
      }
    }
  });

  it('allows a coincident third carrier but rejects coincident first two and zero carriers', () => {
    const f = fixture();
    for (const slot of [0, 1]) {
      const binding: Binding = { ...f.binding, segments: [f.binding.segments[0], f.binding.segments[1], f.binding.segments[slot]] };
      expect(positionConcurrent.check(f.snapshot, binding, [f.premises[0], f.premises[1], f.premises[slot], f.premises[3]])).not.toBeNull();
    }
    const same: Binding = { ...f.binding, segments: [f.binding.segments[0], f.binding.segments[0], f.binding.segments[2]] };
    expect(
      positionConcurrent.check(f.snapshot, same, [
        f.premises[0],
        f.premises[0],
        f.premises[2],
        { kind: 'not-parallel-directions', first: same.segments[0], second: same.segments[1] },
      ]),
    ).toBeNull();
    const zero: Binding = { ...f.binding, segments: [['T', 'U'], f.binding.segments[1], f.binding.segments[2]] };
    expect(
      positionConcurrent.check(f.snapshot, zero, [
        { kind: 'division', point: 'T', a: 'T', b: 'U', t: parseExact('1/2') },
        ...f.premises.slice(1),
      ]),
    ).toBeNull();
  });

  it('proposes only explicit finite demands, charges scans and stops at exhaustion', () => {
    const f = fixture(),
      facts = f.premises.map((claim) => ({ key: factKey(claim), claim }));
    let calls = 0;
    expect([
      ...positionConcurrent.propose({
        snapshot: f.snapshot,
        facts,
        spend: () => {
          calls++;
          return true;
        },
      }),
    ]).toEqual([]);
    expect(calls).toBe(0);
    expect([
      ...positionConcurrent.propose({
        snapshot: f.snapshot,
        facts,
        requestedBindings: [{ kind: 'source.admit', source: 'unrelated' }],
        spend: () => true,
      }),
    ]).toEqual([]);
    const requestedBindings = [f.binding, f.binding];
    expect([
      ...positionConcurrent.propose({
        snapshot: f.snapshot,
        facts,
        requestedBindings,
        spend: () => {
          calls++;
          return true;
        },
      }),
    ]).toHaveLength(1);
    const full = calls;
    for (let budget = 0; budget < full; budget++) {
      let spent = 0;
      [...positionConcurrent.propose({ snapshot: f.snapshot, facts, requestedBindings, spend: () => ++spent <= budget })];
      expect(spent).toBeLessThanOrEqual(budget + 1);
    }
    expect([
      ...positionConcurrent.propose({ snapshot: f.snapshot, facts: facts.slice(0, 3), requestedBindings, spend: () => true }),
    ]).toEqual([]);
  });

  it('replays exact retained references, including a repeated third slot, and rejects parent deletion', () => {
    const f = fixture();
    for (const repeated of [false, true]) {
      const binding: Binding = repeated
        ? { ...f.binding, segments: [f.binding.segments[0], f.binding.segments[1], f.binding.segments[0]] }
        : f.binding;
      const inputs = repeated ? [f.premises[0], f.premises[1], f.premises[0], f.premises[3]] : f.premises;
      const { id: _, ...data } = f.snapshot;
      const snapshot = freezeSnapshot({
        ...data,
        sources: Object.fromEntries(
          f.premises.map((claim, i) => [
            String(i),
            { claim, origin: { kind: 'template' as const, clause: 'isolated-typed-concurrency-hypothesis' } },
          ]),
        ),
      });
      const sourceRule: RuleSpec = {
        id: 'source.admit',
        revision: 1,
        family: 'definition',
        chapter: 'foundations',
        cost: 0,
        print: 'inline',
        *propose() {},
        check(actual, b, premises) {
          if (actual !== snapshot || b.kind !== 'source.admit' || premises.length) return null;
          const source = actual.sources[b.source];
          return source && holds(actual, source.claim) ? { outputs: [source.claim], introduces: [] } : null;
        },
      };
      const parents = f.premises.map((claim, i) => application(snapshot, { kind: 'source.admit', source: String(i) }, [], [claim]));
      const refs = inputs.map((claim) => ref(parents.find((parent) => factKey(parent.outputs[0]) === factKey(claim))!));
      const checked = positionConcurrent.check(snapshot, binding, inputs)!;
      const root = application(snapshot, binding, refs, checked.outputs),
        used = parents.filter((parent) => refs.some((r) => r.app === parent.id));
      const graph = candidate([...used, root]);
      const run = (store = graph.store) =>
        replay(
          snapshot,
          graph.candidate,
          store,
          [sourceRule, ...CONCURRENCY_RULES],
          undefined,
          { validate: (actual) => actual === snapshot },
          { context: { chapter: 'polyhedra', method: 'synthetic', allowBeyondSyllabus: false } },
        );
      const checkedProof = run();
      expect(checkedProof.ok).toBe(true);
      if (!checkedProof.ok) throw Error(checkedProof.error);
      expect(checkedProof.proof.applications.find((app) => app.id === root.id)!.premises).toEqual(refs);
      for (const parent of used) {
        const broken = { ...graph.store };
        delete broken[parent.id];
        expect(run(broken).ok).toBe(false);
      }
    }
  });
});
