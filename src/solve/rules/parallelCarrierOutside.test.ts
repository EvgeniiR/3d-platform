import { expect, it } from 'vitest';
import { factKey } from '../claim/identity';
import { reviewedTraceInput } from '../traceOptimization.testSupport';
import { createFigureSnapshot } from './figureSources';
import { positionParallelCarrierOutside, positionParallelLinePlane } from './positions';
import type { Claim, RuleBinding, RuleSpec } from '../claim/types';

function fixture(t = '1/2') {
  const { input } = reviewedTraceInput('supplement1-cube-hexagon', (task) => {
    const point = task.extras!.find((point) => point.name === 'M')!;
    point.def = { kind: 'on-line', a: 'C1', b: 'D1', t };
  });
  const snapshot = createFigureSnapshot(
    input.scene!,
    input.scene!.points.map((point) => point.id),
    { base: { triple: ['A', 'B', 'C'] } },
    {},
  );
  if (!snapshot) throw Error('Invalid source');
  return snapshot;
}

it('requires point membership and strict line-plane parallelism throughout the carrier', () => {
  for (const t of ['-2', '0', '1/7', '1/2', '1', '3/2']) {
    const snapshot = fixture(t);
    for (const carrier of [
      ['C1', 'D1'],
      ['D1', 'C1'],
    ] as const) {
      const binding: RuleBinding = { kind: 'position.parallel-carrier-outside', point: 'M', line: carrier, plane: 'base' };
      const facts: Claim[] = [
        { kind: 'on-line', point: 'M', line: carrier },
        { kind: 'line-plane-parallel', line: carrier, plane: 'base' },
      ];
      expect(positionParallelCarrierOutside.check(snapshot, binding, facts)?.outputs).toEqual([
        { kind: 'not-in-plane', point: 'M', plane: 'base' },
      ]);
      for (const index of [0, 1])
        expect(
          positionParallelCarrierOutside.check(
            snapshot,
            binding,
            facts.filter((_, i) => i !== index),
          ),
        ).toBeNull();
      expect(
        positionParallelCarrierOutside.check(snapshot, { ...binding, point: 'A' }, [
          { kind: 'on-line', point: 'A', line: carrier },
          facts[1],
        ]),
      ).toBeNull();
      expect(
        positionParallelCarrierOutside.check(snapshot, binding, [facts[0], { kind: 'direction-in-plane', line: carrier, plane: 'base' }]),
      ).toBeNull();
    }
  }
});

it('uses the same exact premises in focused strict-parallel and carrier-exclusion proposals', () => {
  const snapshot = fixture();
  const groups: readonly [RuleSpec, RuleBinding, Claim[]][] = [
    [
      positionParallelLinePlane,
      { kind: 'position.parallel-line-plane', line: ['C1', 'D1'], plane: 'base', witness: 'C1' },
      [
        { kind: 'direction-in-plane', line: ['C1', 'D1'], plane: 'base' },
        { kind: 'on-line', point: 'C1', line: ['C1', 'D1'] },
        { kind: 'not-in-plane', point: 'C1', plane: 'base' },
      ],
    ],
    [
      positionParallelCarrierOutside,
      { kind: 'position.parallel-carrier-outside', point: 'M', line: ['C1', 'D1'], plane: 'base' },
      [
        { kind: 'on-line', point: 'M', line: ['C1', 'D1'] },
        { kind: 'line-plane-parallel', line: ['C1', 'D1'], plane: 'base' },
      ],
    ],
  ];
  for (const [rule, binding, claims] of groups) {
    const propose = (facts: readonly Claim[]) => [
      ...rule.boundDiscovery!.propose(
        { snapshot, facts: facts.map((claim) => ({ key: factKey(claim), claim })), spend: () => true },
        binding,
      ),
    ];
    expect(propose(claims)).toEqual([{ binding, premises: claims.map(factKey) }]);
    for (let missing = 0; missing < claims.length; missing++) {
      const remaining = claims.filter((_, index) => index !== missing);
      expect(propose(remaining)).toEqual([]);
      expect(rule.check(snapshot, binding, remaining)).toBeNull();
    }
  }
});
