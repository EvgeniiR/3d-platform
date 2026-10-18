import { describe, expect, it } from 'vitest';
import { parseExact as q } from '../../math/parse';
import { v3, vScale } from '../../math/vec3';
import { templateScene } from '../../test/scenes';
import { application, candidate, fixed, ref } from '../claim/core.testSupport';
import { factKey, freezeSnapshot } from '../claim/identity';
import { applicationCost } from '../claim/policy';
import { replay } from '../claim/replay';
import { holds } from '../claim/truth';
import type { Claim, RuleBinding, RuleSpec } from '../claim/types';
import { definitionRegularBase } from './definitionRegular';
import { createFigureSnapshot, FIGURE_AUTHORITY } from './figureSources';
import { PARALLEL_PROPERTY_RULES, parallelTransitive, regularParallelChords } from './parallelProperties';

function polygon(n: number, scale = '2') {
  const scene = templateScene('prism', { n: String(n), a: scale, h: '3', origin: 'vertex' });
  const snapshot = createFigureSnapshot(scene, [], {}, {})!;
  if (snapshot.figure?.kind !== 'regular-prism') throw Error('Expected a native regular prism');
  const cycle = snapshot.figure.bottom;
  const binding = { kind: 'regular.parallel-chords', cycle, first: [cycle[0], cycle[1]], second: [cycle[2], cycle[n - 1]] } as const;
  return { snapshot, cycle, binding, inputs: [{ kind: 'regular-polygon', cycle }] as Claim[] };
}
function directions(rotated = false) {
  const points = {
    A: fixed(0, 0, 0),
    B: fixed(2, 0, 0),
    C: fixed(0, 1, 0),
    D: fixed(4, 1, 0),
    E: fixed(0, 0, 1),
    F: fixed(-2, 0, 1),
    Z: fixed(0, 0, 0),
  };
  const snapshot = freezeSnapshot({
    points: Object.fromEntries(
      Object.entries(points).map(([id, p]) => {
        if (p.definition.kind !== 'fixed') throw Error('Expected fixed fixture');
        const v = p.definition.position;
        return [id, rotated ? { ...p, definition: { kind: 'fixed', position: vScale(v3(v.z, v.x, v.y), q('sqrt(2)')) } } : p];
      }),
    ),
    planes: {},
    sources: {},
    reservedNames: [],
  });
  const binding = { kind: 'parallel.transitive', first: ['A', 'B'], via: ['C', 'D'], second: ['E', 'F'] } as const;
  const inputs: Claim[] = [
    { kind: 'directed-scale', first: ['B', 'A'], second: ['C', 'D'], scale: q('-1/2') },
    { kind: 'parallel-directions', first: ['F', 'E'], second: ['D', 'C'] },
  ];
  return { snapshot, binding, inputs };
}
function check(f: ReturnType<typeof directions> | ReturnType<typeof polygon>, rule: RuleSpec) {
  f.inputs.forEach((claim) => expect(holds(f.snapshot, claim)).toBe(true));
  const result = rule.check(f.snapshot, f.binding, f.inputs);
  expect(result).toEqual({ outputs: [{ kind: 'parallel-directions', first: f.binding.first, second: f.binding.second }], introduces: [] });
  expect(applicationCost(rule, result!, { method: 'synthetic', chapter: rule.chapter, allowBeyondSyllabus: false })).toBe(1);
  for (let i = 0; i < f.inputs.length; i++)
    expect(
      rule.check(
        f.snapshot,
        f.binding,
        f.inputs.filter((_, j) => i !== j),
      ),
    ).toBeNull();
  expect(rule.check(f.snapshot, f.binding, [...f.inputs, f.inputs[0]])).toBeNull();
  return result!;
}

describe('finite parallel direction theorems', () => {
  it.each([4, 6, 8, 12])('proves selected native regular %i-gon chords with only regularity', (n) => {
    const f = polygon(n, n === 8 ? 'sqrt(2)' : '2');
    check(f, regularParallelChords);
    const cycle = [...f.cycle.slice(1), f.cycle[0]].reverse();
    const binding = { ...f.binding, cycle, first: [...f.binding.first].reverse() as [string, string] };
    expect(regularParallelChords.check(f.snapshot, binding, f.inputs)?.outputs).toEqual([
      { kind: 'parallel-directions', first: binding.first, second: binding.second },
    ]);
    if (n === 4)
      expect(
        regularParallelChords.check(f.snapshot, f.binding, [{ kind: 'square', cycle: f.cycle as [string, string, string, string] }]),
      ).not.toBeNull();
  });
  it('rejects triangular false parallels, nonparallel chords, permutations and collapsed carriers', () => {
    const triangle = polygon(3),
      f = polygon(6);
    expect(regularParallelChords.check(triangle.snapshot, triangle.binding, triangle.inputs)).toBeNull();
    const [a, b, c, d, e, z] = f.cycle;
    for (const binding of [
      { ...f.binding, second: [b, c] },
      { ...f.binding, second: [b, a] },
      { ...f.binding, first: [a, a] },
      { ...f.binding, first: [a, 'missing'] },
      { ...f.binding, cycle: [a, c, b, d, e, z] },
      { ...f.binding, cycle: [a, b, c, d, e] },
    ] as RuleBinding[])
      expect(regularParallelChords.check(f.snapshot, binding, f.inputs)).toBeNull();
  });
  it('replays a native regular-base producer and both parallel legs without duplicate cooutputs', () => {
    const f = polygon(6),
      definition = { kind: 'definition.regular-base', source: 'figure', cycle: f.cycle } as const;
    const native = definitionRegularBase.check(f.snapshot, definition, [])!;
    const producer = application(f.snapshot, definition, [], native.outputs);
    const regularIndex = native.outputs.findIndex((claim) => claim.kind === 'regular-polygon');
    expect(regularIndex).toBeGreaterThanOrEqual(0);
    const [a, b, c, d, e, z] = f.cycle;
    const leftBinding = { ...f.binding, second: [z, c] as const };
    const rightBinding = { ...f.binding, first: [z, c] as const, second: [d, e] as const };
    const legs = [leftBinding, rightBinding].map((binding) =>
      application(
        f.snapshot,
        binding,
        [ref(producer, regularIndex)],
        regularParallelChords.check(f.snapshot, binding, [native.outputs[regularIndex]])!.outputs,
      ),
    );
    const binding = { kind: 'parallel.transitive', first: [a, b], via: [z, c], second: [d, e] } as const;
    const root = application(
      f.snapshot,
      binding,
      legs.map((app) => ref(app)),
      parallelTransitive.check(
        f.snapshot,
        binding,
        legs.map((app) => app.outputs[0]),
      )!.outputs,
    );
    const graph = candidate([producer, ...legs, root]);
    const checked = replay(
      f.snapshot,
      graph.candidate,
      graph.store,
      [definitionRegularBase, ...PARALLEL_PROPERTY_RULES],
      {},
      FIGURE_AUTHORITY,
      { context: { method: 'synthetic', chapter: 'parallelism', allowBeyondSyllabus: false } },
    );
    expect(checked.ok, checked.ok ? '' : checked.error).toBe(true);
    expect(root.outputs).toHaveLength(1);
  });
  it('retains signed, reversed and scaled evidence in exact leg order', () => {
    for (const rotated of [false, true]) {
      const f = directions(rotated);
      check(f, parallelTransitive);
      expect(parallelTransitive.check(f.snapshot, f.binding, [...f.inputs].reverse())).toBeNull();
      const binding = { ...f.binding, via: f.binding.second, second: f.binding.via };
      const inputs: Claim[] = [
        { kind: 'equal-directed-segments', first: ['A', 'B'], second: ['F', 'E'] },
        { kind: 'directed-scale', first: ['C', 'D'], second: ['E', 'F'], scale: q('-2') },
      ];
      expect(parallelTransitive.check(f.snapshot, binding, inputs)?.outputs).toHaveLength(1);
    }
  });
  it('rejects absent directions, zero scales, false relations and conclusions repeating a leg', () => {
    const f = directions();
    for (const via of [
      ['A', 'B'],
      ['F', 'E'],
      ['A', 'Z'],
      ['A', 'C'],
    ] as const)
      expect(parallelTransitive.check(f.snapshot, { ...f.binding, via }, f.inputs)).toBeNull();
    expect(parallelTransitive.check(f.snapshot, { ...f.binding, second: ['B', 'A'] }, [f.inputs[0], f.inputs[0]])).toBeNull();
    expect(
      parallelTransitive.check(f.snapshot, f.binding, [
        { kind: 'directed-scale', first: f.binding.first, second: f.binding.via, scale: q('0') },
        f.inputs[1],
      ]),
    ).toBeNull();
    expect(
      parallelTransitive.check(f.snapshot, f.binding, [
        { kind: 'directed-scale', first: f.binding.first, second: f.binding.via, scale: q('2') },
        f.inputs[1],
      ]),
    ).toBeNull();
  });
  it('charges finite hints and fact-driven direction joins and requires actual evidence', () => {
    for (const [f, rule] of [
      [polygon(6), regularParallelChords],
      [directions(), parallelTransitive],
    ] as const) {
      const facts = f.inputs.map((claim) => ({ claim, key: factKey(claim) }));
      let inferredWork = 0;
      const inferred = [
        ...rule.propose({
          snapshot: f.snapshot,
          facts,
          spend: () => {
            inferredWork++;
            return true;
          },
        }),
      ];
      if (rule === parallelTransitive) {
        expect(inferred).toEqual([{ binding: f.binding, premises: f.inputs.map(factKey) }]);
        expect(inferredWork).toBeGreaterThan(0);
      } else expect(inferred).toEqual([]);
      let charged = 0;
      const proposed = [
        ...rule.propose({
          snapshot: f.snapshot,
          facts,
          requestedParallelBindings: [f.binding],
          spend: () => {
            charged++;
            return true;
          },
        }),
      ];
      expect(proposed).toEqual([{ binding: f.binding, premises: f.inputs.map(factKey) }]);
      expect(charged).toBeGreaterThanOrEqual(2);
      expect([...rule.propose({ snapshot: f.snapshot, facts, requestedParallelBindings: [f.binding], spend: () => false })]).toEqual([]);
      expect([...rule.propose({ snapshot: f.snapshot, facts: [], requestedParallelBindings: [f.binding], spend: () => true })]).toEqual([]);
    }
  });
});
