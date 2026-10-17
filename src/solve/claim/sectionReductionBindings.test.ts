import { describe, expect, it } from 'vitest';
import { application, candidate, fixtureAuthority, graphRule, R, world } from './core.testSupport';
import { freezeSnapshot } from './identity';
import { PILOT_PROOF_CONTEXT } from './policy';
import { replay } from './replay';
import type { RuleBinding } from './types';

const bindings: readonly RuleBinding[] = [
  { kind: 'incidence.noncollinear-plane', triangle: ['A', 'B', 'D'], plane: 'base' },
  { kind: 'projection.division', point: 'A', a: 'B', b: 'C', foot: 'D', firstFoot: 'A', secondFoot: 'B', plane: 'base' },
  { kind: 'section.area-perpendicular-diagonals', cycle: ['A', 'B', 'C', 'D'] },
];

describe('section reduction binding traversal', () => {
  const original = world();
  const snapshot = freezeSnapshot({
    ...original,
    points: { ...original.points, H: { origin: 'auxiliary', definition: { kind: 'midpoint', a: 'A', b: 'B' } } },
    planes: {
      ...original.planes,
      hidden: { triple: ['A', 'B', 'H'] },
      parallel: { definition: { form: 'parallel-plane', point: 'H', reference: ['A', 'B', 'C'] } },
    },
  });
  const check = (binding: RuleBinding) => {
    // These injected rules deliberately ignore geometry to isolate binding witness bookkeeping.
    const app = application(snapshot, binding, [], [R]),
      graph = candidate([app]);
    return replay(snapshot, graph.candidate, graph.store, [graphRule(binding, [], [R])], {}, fixtureAuthority, {
      context: PILOT_PROOF_CONTEXT,
    });
  };

  it('keeps every ordered point and the full semantic plane dependencies', () => {
    for (const binding of bindings) {
      expect(check(binding).ok).toBe(true);
      for (const [key, value] of Object.entries(binding)) {
        if (key === 'kind') continue;
        const replacements =
          key === 'plane'
            ? ['hidden', 'parallel']
            : Array.isArray(value)
              ? value.map((_, i) => value.map((point, j) => (i === j ? 'H' : point)))
              : ['H'];
        for (const replacement of replacements)
          expect(check({ ...binding, [key]: replacement } as RuleBinding)).toMatchObject({
            ok: false,
            error: 'Point absent from premise ancestry',
          });
      }
      if ('plane' in binding)
        expect(check({ ...binding, plane: 'missing' })).toMatchObject({ ok: false, error: 'Unknown plane definition' });
    }
  });

  it('retains orientation and distinct endpoint roles in application identity', () => {
    const [incidence, projection, quadrature] = bindings;
    if (
      incidence.kind !== 'incidence.noncollinear-plane' ||
      projection.kind !== 'projection.division' ||
      quadrature.kind !== 'section.area-perpendicular-diagonals'
    )
      throw new Error('Unexpected fixture bindings');
    const changed: readonly RuleBinding[] = [
      { ...incidence, triangle: ['D', 'B', 'A'] },
      { ...projection, a: projection.b, b: projection.a, firstFoot: projection.secondFoot, secondFoot: projection.firstFoot },
      { ...quadrature, cycle: ['A', 'C', 'B', 'D'] },
    ];
    for (let i = 0; i < bindings.length; i++)
      expect(application(snapshot, bindings[i], [], [R]).id).not.toBe(application(snapshot, changed[i], [], [R]).id);
  });
});
