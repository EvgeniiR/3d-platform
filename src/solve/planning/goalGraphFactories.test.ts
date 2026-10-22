import { createHash } from 'node:crypto';
import { expect, it, vi } from 'vitest';
import { compare, stableKey } from '../claim/identity';
import { polygonFansCursor } from '../claim/polygonFans';
import { polygonChordPartitionsCursor } from '../claim/polygonPartitions';
import { compileSectionAreaGoalGraph, createSectionAreaGoalGraphProgram } from '../sections/areaGoalGraph';
import { drainGoalFactory } from './goalGraphCursor';
import { factoryTraceCases, factoryTrace } from './goalGraphFactoryFixtures.testSupport';
import * as compiler from './goalGraph';
import type { CompiledGoalGraph, GoalGraphRequest } from './goalGraph';

// Independent capture at90c72722 before any loop extraction. Every allowance0..N+1
// retains both the literal values and the interleaved successful/failed spend calls.
const expected = [
  {
    id: 'fans-square',
    spends: 12,
    rows: 4,
    sha256: '6916090f863acae00f07d5b0be5101f99c5127e0675d78ea4eb95ff7695496ee',
  },
  {
    id: 'fans-triangle',
    spends: 6,
    rows: 3,
    sha256: '833180fdb5164437cb9318382669d774d8c3f5b6061f777dbda49d3a9b61296b',
  },
  {
    id: 'fans-invalid',
    spends: 0,
    rows: 0,
    sha256: 'a778d924b359f267e261ec770ccf518e360cd79e4cc8c33ccb42bcfbb1fd2276',
  },
  {
    id: 'chords-square',
    spends: 3,
    rows: 2,
    sha256: '596a063d3822c599950e27b13ade951d3131fc6871a4c6c433621a57da7e24fe',
  },
  {
    id: 'chords-pentagon',
    spends: 6,
    rows: 5,
    sha256: '1af2fc1f75e8f73e2c5cbcd3e32aa9df11ccbaf86708211ab9a9c71cb2e86961',
  },
  {
    id: 'metric.pythagoras',
    spends: 8,
    rows: 3,
    sha256: 'eebe56e5bf4974a54ebdceacce6a914685b1298822089b8b67c4663634f85eac',
  },
  {
    id: 'metric.pythagoras-leg',
    spends: 11,
    rows: 6,
    sha256: 'ce107497182e68a99e78b4546be56259a2998f2c5d0b91278a00719e62f116a3',
  },
  {
    id: 'area.right-triangle',
    spends: 3,
    rows: 3,
    sha256: 'c6f0e5896134a41d0ab890ae00325efd210f7141197844d31a9eb79c4e680371',
  },
  {
    id: 'area.base-altitude',
    spends: 15,
    rows: 1,
    sha256: '46fa577336d6d0a161477a433ca98143c3a04988c5e956dfafbf179acc4916ad',
  },
  {
    id: 'area.equilateral',
    spends: 1,
    rows: 1,
    sha256: 'a499bd32d2c12e96b86f9d2dc8c5c2bbd8af4940e5c6c0ff041cbadfa104426b',
  },
  {
    id: 'area.heron',
    spends: 1,
    rows: 1,
    sha256: '9c7f3d0524f9fab5911cc4570c2a755c701067d3c562e0015b8873f9a4a1dd1b',
  },
  {
    id: 'incidence.line-in-plane',
    spends: 1,
    rows: 1,
    sha256: '6f4fab9a0d715f3facdd1d2a5b0719f98caaab71065194423b42f53f4300bd59',
  },
  {
    id: 'topology-diagonal-0-section-area-sq',
    spends: 1,
    rows: 1,
    sha256: 'e902db97dceb04464a7975d1b1bff7dcf1fe1b630e8f70e4b9a62a1dc3b610a9',
  },
  {
    id: 'topology-diagonal-1-polygon-area-sq',
    spends: 23,
    rows: 14,
    sha256: 'f030629b1199eaef85f45b7780bf8c88767ab90dab776171056dfcdb3ef49120',
  },
  {
    id: 'topology-diagonal-2-shape',
    spends: 44,
    rows: 32,
    sha256: '509c1d07a32b2c586017cdae03662b9aa559d015545ec5a2f2713f64e2db5b2d',
  },
  {
    id: 'topology-diagonal-3-shape',
    spends: 9,
    rows: 9,
    sha256: '14d89fee1ef5eb0f89fb1f2d31f7ee1ff72fd64e62b4cbadaadf705ae28fe8a6',
  },
  {
    id: 'topology-diagonal-4-orthogonal-directions',
    spends: 14,
    rows: 2,
    sha256: '1d3a9ee77082c8e42092e01d2c97114a1358fbdb55c9d1ce6527d423f89d922f',
  },
  {
    id: 'topology-diagonal-5-in-plane',
    spends: 1,
    rows: 1,
    sha256: '1099bdf64e860d36953a0d3a713debc9efd9841fb606f6b2ae72ab24903280e6',
  },
  {
    id: 'topology-diagonal-6-polygon-partition',
    spends: 3,
    rows: 1,
    sha256: 'c3e817ccf3aebeeefa93b0a9cb08f6a91ba9e875c1b8b237425f28286a12a2b8',
  },
  {
    id: 'topology-triangle-0-section-area-sq',
    spends: 1,
    rows: 1,
    sha256: '46e87beab5610fde1c687c24a28cb27d612c46f7d20ee93d914cf7086479cfb8',
  },
  {
    id: 'topology-triangle-1-polygon-area-sq',
    spends: 7,
    rows: 3,
    sha256: '39296f17ac7d39c4c62b8e85c86e04ca6a6d2d73dd332671203d91381748f1de',
  },
  {
    id: 'topology-triangle-2-shape',
    spends: 44,
    rows: 32,
    sha256: '8e3a35c5ad1c266cb991a8e75a4004618adb1cf776bf108cb120ba0deff5b441',
  },
  {
    id: 'topology-triangle-3-shape',
    spends: 9,
    rows: 9,
    sha256: 'acd1649e066f28ada29b468932beee93346fbe44a2ee3223b72034db2631ba7b',
  },
  {
    id: 'topology-triangle-4-orthogonal-directions',
    spends: 14,
    rows: 2,
    sha256: '1d3a9ee77082c8e42092e01d2c97114a1358fbdb55c9d1ce6527d423f89d922f',
  },
  {
    id: 'topology-triangle-5-in-plane',
    spends: 1,
    rows: 1,
    sha256: '9b653e4c12055bbf5bb7364c931a0d9655539fe408f28b88f0c89946aff14583',
  },
];

it('preserves every original ordered legacy obligation and false-spend prefix', () => {
  let captured: GoalGraphRequest | undefined;
  const spy = vi.spyOn(compiler, 'compileGoalGraph').mockImplementation((request) => {
    captured = request;
    return undefined as unknown as CompiledGoalGraph;
  });
  try {
    const cases = factoryTraceCases((request, goal, spend) => {
      compileSectionAreaGoalGraph(request);
      return captured!.expand!({ snapshot: request.snapshot, goal, points: Object.keys(request.snapshot.points).sort(compare), spend });
    });
    const actual = cases.map((item) => {
      const full = factoryTrace(item, 10000);
      const splits = Array.from({ length: full.calls + 2 }, (_, allowance) => ({ allowance, ...factoryTrace(item, allowance) }));
      return {
        id: item.id,
        spends: full.calls,
        rows: full.trace.filter((event) => (event as { kind: string }).kind === 'value').length,
        sha256: createHash('sha256').update(stableKey(splits)).digest('hex'),
      };
    });
    expect(actual).toEqual(expected);
    const stopped = cases.filter((item) => item.id.startsWith('topology-diagonal')).map((item) => [item.id, factoryTrace(item, 0).calls]);
    expect(stopped).toContainEqual(['topology-diagonal-1-polygon-area-sq', 3]);
    expect(stopped).toContainEqual(['topology-diagonal-2-shape', 1]);
    expect(stopped).toContainEqual(['topology-diagonal-3-shape', 2]);
  } finally {
    spy.mockRestore();
  }
});

it('exposes each helper inspection before constructing the next fan link and rejected chord choice', () => {
  const reads: string[] = [];
  const cycle = new Proxy(['A', 'B', 'C', 'D'], {
    get(target, property, receiver) {
      if (typeof property === 'string' && /^\d+$/.test(property)) reads.push(property);
      return Reflect.get(target, property, receiver);
    },
  });
  const fan = polygonFansCursor(cycle);
  expect(fan.step().kind).toBe('inspected');
  reads.length = 0;
  expect(fan.step().kind).toBe('inspected');
  expect(reads).toEqual([]);
  expect(fan.step().kind).toBe('inspected');
  expect(reads).toHaveLength(3);
  expect(fan.step()).toEqual({
    kind: 'value',
    value: [
      ['A', 'B', 'C'],
      ['A', 'C', 'D'],
    ],
  });
  reads.length = 0;
  expect(fan.step().kind).toBe('inspected');
  expect(reads).toEqual([]);
  const chord = polygonChordPartitionsCursor(['A', 'B', 'C', 'D']);
  expect(Array.from({ length: 6 }, () => chord.step().kind)).toEqual(['inspected', 'value', 'inspected', 'inspected', 'value', 'done']);
});

it('assembles one static topology and each original enabled backward callback once in legacy order', () => {
  const programs: ReturnType<typeof createSectionAreaGoalGraphProgram>[] = [];
  const cases = factoryTraceCases((request, goal, spend) => {
    const cycle = [...request.cycle];
    const program = createSectionAreaGoalGraphProgram({ ...request, cycle });
    const roots = stableKey(program.roots);
    cycle.reverse();
    expect(stableKey(program.roots)).toBe(roots);
    programs.push(program);
    return drainGoalFactory(
      program.factories[0].open(
        { snapshot: request.snapshot, goal, points: Object.keys(request.snapshot.points).sort(compare) },
        program.factories[0].configuration,
      ),
      spend,
    );
  });
  for (const item of cases.filter((item) => item.id.startsWith('topology-'))) {
    const result = factoryTrace(item, 10000);
    const baseline = expected.find((row) => row.id === item.id)!;
    expect(result.calls).toBe(baseline.spends);
    expect(result.trace.filter((event) => (event as { kind: string }).kind === 'value')).toHaveLength(baseline.rows);
  }
  for (const program of programs) {
    const original = program.registry
      .filter((rule) => program.domain.ruleIds.includes(rule.id) && rule.backward)
      .sort((a, b) => compare(a.id, b.id));
    expect(program.factories).toHaveLength(8);
    expect(program.factories[0].source).toEqual({ kind: 'topology' });
    expect(program.factories.slice(1).map((factory) => factory.source)).toEqual(
      original.map((rule) => ({ kind: 'backward', rule: rule.id, callback: rule.backward })),
    );
    expect(program.factories.slice(1).map((factory) => factory.kinds)).toEqual(original.map((rule) => rule.backwardKinds));
    expect(program.factories[0].open).toBe(programs[0].factories[0].open);
    expect(Object.isFrozen(program.factories[0].configuration)).toBe(true);
  }
});
