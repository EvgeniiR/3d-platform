import { describe, expect, it } from 'vitest';
import { application, candidate, fixtureAuthority, graphRule, R, world } from './core.testSupport';
import { freezeSnapshot } from './identity';
import { PILOT_PROOF_CONTEXT } from './policy';
import { replay } from './replay';
import type { RuleBinding } from './types';

const bindings: readonly RuleBinding[] = [
  { kind: 'definition.native-rectangle', cycle: ['A', 'B', 'C', 'D'] },
  { kind: 'octahedron.central-axes', equator: ['A', 'B', 'C', 'D'], poles: ['A', 'D'], centre: 'B', plane: 'base' },
  { kind: 'incidence.convex-triangle', triangle: ['A', 'B', 'C'] },
  { kind: 'section.area-homothety', apex: 'D', first: ['A', 'B', 'C'], second: ['B', 'C', 'D'] },
  {
    kind: 'section.area-parallel-bases',
    cycle: ['A', 'B', 'C', 'D'],
    bases: [
      ['A', 'B'],
      ['C', 'D'],
    ],
    vertex: 'C',
    foot: 'A',
  },
  {
    kind: 'position.concurrent',
    segments: [
      ['A', 'B'],
      ['C', 'D'],
      ['A', 'D'],
    ],
    point: 'B',
  },
  { kind: 'volume.selected-tetrahedron', tetra: ['A', 'B', 'C', 'D'] },
  { kind: 'volume.tetrahedron-cut', tetra: ['A', 'B', 'C', 'D'], cut: ['A', 'B', 'C'] },
  { kind: 'volume.partition-ratio', tetra: ['A', 'B', 'C', 'D'], cut: ['A', 'B', 'C'], numerator: 'small', denominator: 'remainder' },
  { kind: 'volume.part-scale', target: ['A', 'B', 'C', 'D'], whole: ['D', 'C', 'B', 'A'] },
  { kind: 'volume.ratio-identity', vertices: ['A', 'B', 'C', 'D'] },
];
const original = world();
const snapshot = freezeSnapshot({
  ...original,
  points: { ...original.points, H: { origin: 'auxiliary', definition: { kind: 'midpoint', a: 'A', b: 'B' } } },
  planes: {
    ...original.planes,
    hidden: { triple: ['A', 'B', 'H'] },
    hiddenParallel: { definition: { form: 'parallel-plane', point: 'A', reference: ['A', 'B', 'H'] } },
  },
});
function check(binding: RuleBinding) {
  // These injected schemas isolate traversal from the future leaves' mathematical checks.
  const app = application(snapshot, binding, [], [R]),
    graph = candidate([app]);
  return replay(snapshot, graph.candidate, graph.store, [graphRule(binding, [], [R])], {}, fixtureAuthority, {
    context: PILOT_PROOF_CONTEXT,
  });
}
function replaceOne(value: unknown): unknown[] {
  if (!Array.isArray(value)) return ['H'];
  return value.flatMap((entry, i) => replaceOne(entry).map((replacement) => value.map((item, j) => (j === i ? replacement : item))));
}

describe('queued binding dependencies', () => {
  it('visits every nested point slot and all semantic plane dependencies', () => {
    for (const binding of bindings) {
      expect(check(binding).ok, binding.kind).toBe(true);
      for (const [field, value] of Object.entries(binding)) {
        if (field === 'kind' || (binding.kind === 'volume.partition-ratio' && ['numerator', 'denominator'].includes(field))) continue;
        for (const replacement of field === 'plane' ? ['hidden', 'hiddenParallel'] : replaceOne(value))
          expect(check({ ...binding, [field]: replacement } as RuleBinding), `${binding.kind}.${field}`).toMatchObject({
            ok: false,
            error: 'Point absent from premise ancestry',
          });
      }
      if ('plane' in binding)
        expect(check({ ...binding, plane: 'missing' })).toMatchObject({ ok: false, error: 'Unknown plane definition' });
    }
  });

  it('preserves raw binding orders and ordered categorical roles in application identity', () => {
    for (const binding of bindings) {
      const entries = Object.entries(binding).filter(([, value]) => Array.isArray(value));
      for (const [field, value] of entries) {
        const changed = { ...binding, [field]: [...value].reverse() } as RuleBinding;
        expect(application(snapshot, changed, [], [R]).id).not.toBe(application(snapshot, binding, [], [R]).id);
      }
      if (binding.kind === 'volume.partition-ratio') {
        const changed = { ...binding, numerator: binding.denominator, denominator: binding.numerator };
        expect(application(snapshot, changed, [], [R]).id).not.toBe(application(snapshot, binding, [], [R]).id);
        expect(check(binding).ok).toBe(true); // PartRole tags are not point IDs.
      }
    }
  });
});
