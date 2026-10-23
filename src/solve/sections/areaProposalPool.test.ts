import { expect, it } from 'vitest';
import { immutable, stableKey } from '../claim/identity';
import { createAreaProposalPool } from './areaProposalPool';
import type { SectionPlanRecipe } from './types';

/** Syntax-only fixtures intentionally assert no proof truth or source-capture completion. */
function proposal(id: number): SectionPlanRecipe {
  return immutable({
    id: `syntax-${id}`,
    question: { kind: 'section', plane: 'cut' },
    cycle: ['A', 'B', 'C'],
    auxiliaries: {},
    planes: { cut: { triple: ['A', 'B', 'C'] } },
    goalCorners: [],
    ruleIds: ['source.admit'],
    traceEvents: [],
    demands: [
      { binding: { kind: 'source.admit', source: 'shared-prefix' }, facts: [] },
      { binding: { kind: 'source.admit', source: `alternative-${id}` }, facts: [] },
    ],
  });
}

it('retains more than256 complete compositions through shared syntax components and materializes exact originals', () => {
  const pool = createAreaProposalPool();
  for (let i = 0; i < 600; i++) pool.stage(proposal(i)).commit();
  const factors = pool.snapshot();
  expect(factors.compositions).toHaveLength(600);
  expect(factors.worlds).toHaveLength(1);
  expect(factors.headers).toHaveLength(1);
  expect(factors.blocks).toHaveLength(601);
  expect(factors.prefixes).toHaveLength(601);
  expect(factors.encodedBytes).toBeLessThan(16 * 1024 * 1024);
  expect(stableKey(pool.materialize(factors.compositions[599].handle))).toBe(stableKey(proposal(599)));
  expect(pool.stage(proposal(599)).duplicate).toBe(true);
});

it('keeps every plane declaration in world identity and refuses foreign or serialized handles', () => {
  const pool = createAreaProposalPool(),
    first = pool.stage(proposal(0)).commit()!;
  const other = immutable({
    ...proposal(0),
    id: 'extra-plane',
    planes: { ...proposal(0).planes, extra: { triple: ['A', 'C', 'D'] as const } },
  });
  const second = pool.stage(other).commit()!;
  expect(first.world).not.toBe(second.world);
  expect(pool.snapshot().worlds).toHaveLength(2);
  expect(() => pool.materialize(JSON.parse(JSON.stringify(first.handle)))).toThrow('Foreign');
  const foreign = createAreaProposalPool().stage(proposal(0)).commit()!;
  expect(() => pool.materialize(foreign.handle)).toThrow('Foreign');
  pool.cancel();
  expect(pool.snapshot().compositions).toHaveLength(0);
  expect(() => pool.materialize(first.handle)).toThrow('Foreign');
});

it('stages without publishing a partial record and prevents stale append commits', () => {
  const pool = createAreaProposalPool(),
    first = pool.stage(proposal(0)),
    second = pool.stage(proposal(1));
  expect(pool.snapshot().compositions).toHaveLength(0);
  first.commit();
  expect(() => second.commit()).toThrow('Stale');
  expect(pool.snapshot().compositions).toHaveLength(1);
});
