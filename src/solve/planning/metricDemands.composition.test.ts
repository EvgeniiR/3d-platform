import { expect, it } from 'vitest';
import { templateScene } from '../../test/scenes';
import { stableKey } from '../claim/identity';
import { createFigureSnapshot } from '../rules/figureSources';
import { MetricSpine } from './metricDemands';

it('executes nested metric compositions once, adopts completed caches, and rolls back failures while spending shared work', () => {
  const s = new MetricSpine(createFigureSnapshot(templateScene('cube', { a: '3' }), [], {}, {})!),
    budget = { left: 5 };
  s.techniqueBudget = budget;
  let calls = 0;
  const point = s.commitValue((t) => {
    calls++;
    t.techniqueBudget!.left--;
    const id = t.addAux({ kind: 'midpoint', a: 'A', b: 'B' });
    if (
      !t.commit((u) => {
        calls++;
        return u.construct(id) && u.ensureLength('A', id);
      })
    )
      return null;
    return id;
  });
  expect(point).not.toBeNull();
  expect(calls).toBe(2);
  expect(budget.left).toBe(4);
  const cached = s.demands.length;
  expect(s.ensureLength('A', point!)).toBe(true);
  expect(s.demands.length).toBe(cached);
  const initial = stableKey([s.snapshot, s.demands]);
  expect(
    s.commitValue((t) => {
      t.techniqueBudget!.left--;
      const p = t.addAux({ kind: 'midpoint', a: 'C', b: 'D' });
      t.construct(p);
      t.ensureLength('C', p);
      return null;
    }),
  ).toBeNull();
  expect(stableKey([s.snapshot, s.demands])).toBe(initial);
  expect(budget.left).toBe(3);
  const rules = new Set(['construction.midpoint']),
    limited = new MetricSpine(s.base, false, true, rules),
    before = stableKey([limited.snapshot, limited.demands]);
  expect(
    limited.commitValue(
      (t) => {
        const id = t.addAux({ kind: 'midpoint', a: 'A', b: 'B' });
        t.construct(id);
        t.ensureLength('A', id);
        return id;
      },
      { supported: true },
    ),
  ).toBeNull();
  expect(stableKey([limited.snapshot, limited.demands])).toBe(before);
  expect(limited.commit((t) => t.commit(() => false))).toBe(false);
  expect(stableKey([limited.snapshot, limited.demands])).toBe(before);
  s.techniqueDepth = 2;
  s.claiming(['A', 'B'], ['B', 'C'], () => {
    expect(
      s.commitValue((t) => {
        expect(t.openOrthogonals).toBe(1);
        t.techniqueDepth = 9;
        return true;
      }),
    ).toBe(true);
    expect(s.openOrthogonals).toBe(1);
    expect(s.techniqueDepth).toBe(2);
  });
  expect(s.openOrthogonals).toBe(0);
});
